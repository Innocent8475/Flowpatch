import { isBlank, parseDate, parseNumber } from '../values'
import { columnIndex, outputSet, type Operation } from './shared'

const NEEDS_VALUE = ['eq', 'neq', 'contains', 'ncontains', 'starts', 'ends', 'gt', 'lt', 'between']

export const filter: Operation = {
  id: 'filter', name: 'Filter rows', category: 'Filtering', description: 'Keep only rows that meet a condition.',
  fields: [
    { key: 'input', label: 'Dataset', type: 'input', required: true },
    { key: 'column', label: 'Column', type: 'column', of: 'input', required: true },
    { key: 'condition', label: 'Condition', type: 'select', default: 'eq', options: [
      { value: 'eq', label: 'Equals' }, { value: 'neq', label: 'Does not equal' },
      { value: 'contains', label: 'Contains' }, { value: 'ncontains', label: 'Does not contain' },
      { value: 'starts', label: 'Starts with' }, { value: 'ends', label: 'Ends with' },
      { value: 'gt', label: 'Greater than / after' }, { value: 'lt', label: 'Less than / before' },
      { value: 'between', label: 'Between (numbers or dates)' },
      { value: 'empty', label: 'Is empty' }, { value: 'nempty', label: 'Is not empty' },
    ] },
    { key: 'value', label: 'Value', type: 'text', when: { key: 'condition', in: NEEDS_VALUE } },
    { key: 'value2', label: 'And', type: 'text', when: { key: 'condition', in: ['between'] } },
  ],
  execute(ctx) {
    const t = ctx.table('input')
    const col = columnIndex(t, ctx.config.column)
    const cond = String(ctx.config.condition ?? 'eq')
    const value = String(ctx.config.value ?? '')
    const target = value.trim().toLowerCase()
    const { dayFirst } = ctx.options

    // Order values as dates first, then numbers.
    const ordinal = (v: string): { kind: 'date' | 'number'; n: number } | null => {
      const d = parseDate(v, dayFirst)
      if (d) return { kind: 'date', n: Date.parse(d.iso) }
      const n = parseNumber(v)
      return n === null ? null : { kind: 'number', n }
    }
    const low = ordinal(value), high = ordinal(String(ctx.config.value2 ?? ''))
    if ((cond === 'gt' || cond === 'lt' || cond === 'between') && !low)
      throw new Error('Enter a number or date to compare against.')
    if (cond === 'between' && (!high || high.kind !== low!.kind))
      throw new Error('Both limits must be numbers, or both dates.')

    const test = (v: string): boolean => {
      const s = v.trim().toLowerCase()
      switch (cond) {
        case 'empty': return isBlank(v)
        case 'nempty': return !isBlank(v)
        case 'eq': return s === target
        case 'neq': return s !== target
        case 'contains': return s.includes(target)
        case 'ncontains': return !s.includes(target)
        case 'starts': return s.startsWith(target)
        case 'ends': return s.endsWith(target)
        default: {
          const x = ordinal(v)
          if (!x || x.kind !== low!.kind) return false
          if (cond === 'gt') return x.n > low!.n
          if (cond === 'lt') return x.n < low!.n
          return x.n >= low!.n && x.n <= high!.n
        }
      }
    }
    const output = { columns: t.columns, rows: t.rows.filter(r => test(r[col]!)) }
    return { output, sets: [outputSet(output)] }
  },
}
