import type { ResultSet } from '../types'
import { isBlank, isEmail, parseDate, parseNumber } from '../values'
import { columnIndex, columnIndexes, type Operation } from './shared'

export const validate: Operation = {
  id: 'validate', name: 'Validate values', category: 'Validation',
  description: 'Flag rows that break a rule, with an explanation.',
  fields: [
    { key: 'input', label: 'Dataset', type: 'input', required: true },
    { key: 'columns', label: 'Columns', type: 'columns', of: 'input', required: true },
    { key: 'rule', label: 'Rule', type: 'select', default: 'required', options: [
      { value: 'required', label: 'Required field' }, { value: 'email', label: 'Valid email' },
      { value: 'date', label: 'Valid date' }, { value: 'number', label: 'Valid number' },
      { value: 'allowed', label: 'One of allowed values' },
      { value: 'pattern', label: 'Custom: matches a pattern' },
      { value: 'length', label: 'Custom: text length' },
      { value: 'range', label: 'Custom: number range' },
      { value: 'compare', label: 'Custom: compare with a column' },
    ] },
    { key: 'pattern', label: 'Pattern (regular expression)', type: 'text', help: 'Must match the whole value, e.g. C-\\d{4}', when: { key: 'rule', in: ['pattern'] } },
    { key: 'min', label: 'Minimum', type: 'text', when: { key: 'rule', in: ['length', 'range'] } },
    { key: 'max', label: 'Maximum', type: 'text', when: { key: 'rule', in: ['length', 'range'] } },
    { key: 'operator', label: 'Must be', type: 'select', default: 'gte', when: { key: 'rule', in: ['compare'] }, options: [
      { value: 'eq', label: 'Equal to' }, { value: 'neq', label: 'Different from' },
      { value: 'gte', label: 'At least' }, { value: 'lte', label: 'At most' },
    ] },
    { key: 'other', label: 'Other column', type: 'column', of: 'input', when: { key: 'rule', in: ['compare'] } },
    { key: 'allowed', label: 'Allowed values', type: 'text', help: 'Comma separated.', when: { key: 'rule', in: ['allowed'] } },
  ],
  execute(ctx) {
    const t = ctx.table('input')
    if (!(ctx.config.columns as string[] | undefined)?.length) throw new Error('Choose the columns to validate.')
    const cols = columnIndexes(t, ctx.config.columns)
    const rule = String(ctx.config.rule ?? 'required')
    const allowed = new Set(String(ctx.config.allowed ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean))
    if (rule === 'allowed' && !allowed.size) throw new Error('List the allowed values.')

    const bound = (key: string): number | null => {
      const text = String(ctx.config[key] ?? '').trim()
      if (!text) return null
      const n = parseNumber(text)
      if (n === null) throw new Error(`"${text}" is not a number.`)
      return n
    }
    const min = bound('min'), max = bound('max')
    if ((rule === 'length' || rule === 'range') && min === null && max === null) throw new Error('Enter a minimum, a maximum, or both.')
    let pattern: RegExp | null = null
    if (rule === 'pattern') {
      const source = String(ctx.config.pattern ?? '')
      if (!source) throw new Error('Enter a pattern.')
      try { pattern = new RegExp(`^(?:${source})$`, 'u') } catch { throw new Error('That pattern is not a valid regular expression.') }
    }
    const other = rule === 'compare' ? columnIndex(t, ctx.config.other) : -1
    const operator = String(ctx.config.operator ?? 'gte')
    const outside = (n: number) => (min !== null && n < min) || (max !== null && n > max)

    const compares = (a: string, b: string): boolean => {
      const x = parseNumber(a) ?? Date.parse(parseDate(a, ctx.options.dayFirst)?.iso ?? '')
      const y = parseNumber(b) ?? Date.parse(parseDate(b, ctx.options.dayFirst)?.iso ?? '')
      const ordered = Number.isFinite(x) && Number.isFinite(y)
      if (operator === 'eq') return ordered ? x === y : a.trim() === b.trim()
      if (operator === 'neq') return ordered ? x !== y : a.trim() !== b.trim()
      return ordered && (operator === 'gte' ? x >= y : x <= y)
    }

    const problem = (v: string, row: string[]): string | null => {
      if (isBlank(v)) return rule === 'required' ? 'is missing' : null
      if (pattern && !pattern.test(v)) return 'does not match the pattern'
      if (rule === 'length' && outside(v.length)) return 'has the wrong length'
      if (rule === 'range') {
        const n = parseNumber(v)
        if (n === null) return 'is not a number'
        if (outside(n)) return 'is out of range'
      }
      if (rule === 'compare' && !compares(v, row[other]!)) return `fails the comparison with ${t.columns[other]}`
      if (rule === 'email' && !isEmail(v)) return 'is not a valid email'
      if (rule === 'date' && !parseDate(v, ctx.options.dayFirst)) return 'is not a valid date'
      if (rule === 'number' && parseNumber(v) === null) return 'is not a number'
      if (rule === 'allowed' && !allowed.has(v.trim().toLowerCase())) return 'is not an allowed value'
      return null
    }

    const bad: number[] = [], good: number[] = [], marks: number[][] = [], notes: string[] = []
    t.rows.forEach((row, i) => {
      if (i % 5000 === 0) ctx.progress(i / t.rows.length)
      const m: number[] = [], why: string[] = []
      for (const c of cols) {
        const p = problem(row[c]!, row)
        if (p) { m.push(c); why.push(`${t.columns[c]} ${p}`) }
      }
      if (m.length) { bad.push(i); marks.push(m); notes.push(why.join('; ')) }
      else good.push(i)
    })
    const subset = (idx: number[]) => ({ columns: t.columns, rows: idx.map(i => t.rows[i]!) })
    const sets: ResultSet[] = [
      { key: 'invalid', label: 'Invalid records', kind: 'invalid', table: subset(bad), marks, notes, leftIdx: bad },
      { key: 'valid', label: 'Valid records', kind: 'valid', table: subset(good), leftIdx: good },
    ]
    return { output: t, sets, stats: { invalid: bad.length } }
  },
}
