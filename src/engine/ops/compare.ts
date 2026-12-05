import type { ResultSet, Table } from '../types'
import { bigrams, isBlank, normalizeText, parseDate, parseNumber, similarity } from '../values'
import { columnIndex, type Operation } from './shared'

export interface KeyPair { left: string; right: string }

const MAX_FUZZY_PAIRS = 4_000_000

export const compare: Operation = {
  id: 'compare',
  name: 'Compare datasets',
  category: 'Comparison',
  description: 'Match records by key, then find missing and changed ones.',
  fields: [
    { key: 'left', label: 'Left dataset (original)', type: 'input', required: true },
    { key: 'right', label: 'Right dataset (updated)', type: 'input', required: true },
    { key: 'keys', label: 'Matching columns', type: 'keyPairs', required: true, help: 'Rows match when every pair is equal.' },
    { key: 'compare', label: 'Comparison columns', type: 'columns', of: 'left', help: 'Compared with the same-named column on the right. None selected compares all shared columns.' },
    {
      key: 'method', label: 'Matching behaviour', type: 'select', default: 'normalized',
      options: [
        { value: 'exact', label: 'Exact' },
        { value: 'insensitive', label: 'Case insensitive' },
        { value: 'normalized', label: 'Normalised (case and spaces)' },
      ],
    },
    { key: 'tolerance', label: 'Numeric tolerance', type: 'number', default: 0, help: 'Numbers within this difference count as equal.' },
    { key: 'fuzzy', label: 'Propose approximate matches', type: 'boolean', default: false, help: 'For unmatched rows only. A proposal is not guaranteed to be correct; you accept or reject each one.' },
    { key: 'threshold', label: 'Minimum similarity (%)', type: 'number', default: 80, when: { key: 'fuzzy', in: [true] } },
  ],

  execute(ctx) {
    const left = ctx.table('left'), right = ctx.table('right')
    const pairs = (ctx.config.keys as KeyPair[] | undefined)?.filter(p => p.left && p.right) ?? []
    if (!pairs.length) throw new Error('Choose at least one pair of matching columns.')
    const lk = pairs.map(p => columnIndex(left, p.left))
    const rk = pairs.map(p => columnIndex(right, p.right))
    const method = String(ctx.config.method ?? 'normalized')
    const tolerance = Math.abs(Number(ctx.config.tolerance) || 0)
    const { dayFirst } = ctx.options

    const norm = (v: string) =>
      method === 'exact' ? v : method === 'insensitive' ? v.toLowerCase() : normalizeText(v)
    const keyOf = (row: string[], cols: number[]): string | null =>
      cols.some(c => isBlank(row[c])) ? null : JSON.stringify(cols.map(c => norm(row[c]!)))

    const equal = (a: string, b: string): boolean => {
      if (norm(a) === norm(b)) return true
      if (method === 'exact' && !tolerance) return false
      const x = parseNumber(a), y = parseNumber(b)
      // Leading zeros mark identifiers, which must not be compared numerically.
      if (x !== null && y !== null && !/^0\d/.test(a.trim()) && !/^0\d/.test(b.trim()))
        return Math.abs(x - y) <= tolerance + 1e-9
      const d = parseDate(a, dayFirst), e = parseDate(b, dayFirst)
      return !!d && !!e && d.iso === e.iso
    }

    // Columns to compare, as [leftIndex, rightIndex].
    const chosen = (ctx.config.compare as string[] | undefined) ?? []
    const keyNames = new Set(pairs.map(p => p.left))
    const columnMap: [number, number][] = []
    const warnings: string[] = []
    for (const name of chosen.length ? chosen : left.columns.filter(c => !keyNames.has(c))) {
      const l = columnIndex(left, name)
      let r = right.columns.indexOf(name)
      if (r < 0) r = right.columns.findIndex(c => normalizeText(c) === normalizeText(name))
      if (r < 0) { if (chosen.length) warnings.push(`"${name}" does not exist in the right dataset and was skipped.`) }
      else columnMap.push([l, r])
    }

    const index = new Map<string, number[]>()
    right.rows.forEach((row, i) => {
      const k = keyOf(row, rk)
      if (k === null) return
      const list = index.get(k)
      if (list) list.push(i)
      else index.set(k, [i])
    })
    const repeated = [...index.values()].filter(v => v.length > 1).length
    if (repeated) warnings.push(`${repeated} key(s) repeat in the right dataset. Repeated rows are matched in file order.`)

    const used = new Uint8Array(right.rows.length)
    const taken = new Map<string, number>()
    const rightToLeft = new Array<number>(right.rows.length).fill(-1)
    const matched = { rows: [] as string[][], l: [] as number[], r: [] as number[] }
    const changed = { rows: [] as string[][], before: [] as string[][], marks: [] as number[][], notes: [] as string[], l: [] as number[], r: [] as number[] }
    const onlyLeft: number[] = []

    left.rows.forEach((row, i) => {
      if (i % 5000 === 0) ctx.progress((i / left.rows.length) * 0.7)
      const k = keyOf(row, lk)
      let j: number | undefined
      if (k !== null) {
        const n = taken.get(k) ?? 0
        j = index.get(k)?.[n]
        if (j !== undefined) taken.set(k, n + 1)
      }
      if (j === undefined) { onlyLeft.push(i); return }
      used[j] = 1
      rightToLeft[j] = i
      const other = right.rows[j]!
      const marks = columnMap.filter(([l, r]) => !equal(row[l]!, other[r]!)).map(([l]) => l)
      if (!marks.length) {
        matched.rows.push(row); matched.l.push(i); matched.r.push(j)
        return
      }
      const updated = row.slice()
      for (const [l, r] of columnMap) if (marks.includes(l)) updated[l] = other[r]!
      changed.rows.push(updated); changed.before.push(row); changed.marks.push(marks)
      changed.notes.push(`Changed: ${marks.map(c => left.columns[c]).join(', ')}`)
      changed.l.push(i); changed.r.push(j)
    })

    const onlyRight: number[] = []
    for (let j = 0; j < right.rows.length; j++) if (!used[j]) onlyRight.push(j)

    // Approximate proposals between the leftovers.
    const review = { rows: [] as string[][], before: [] as string[][], marks: [] as number[][], notes: [] as string[], l: [] as number[], r: [] as number[] }
    if (ctx.config.fuzzy) {
      if (onlyLeft.length * onlyRight.length > MAX_FUZZY_PAIRS) {
        warnings.push('Too many unmatched rows for approximate matching. Clean the keys first.')
      } else {
        const threshold = Math.min(100, Math.max(1, Number(ctx.config.threshold) || 80)) / 100
        const grams = onlyRight.map(j => bigrams(rk.map(c => right.rows[j]![c]).join(' ')))
        const candidates: { l: number; r: number; score: number }[] = []
        onlyLeft.forEach((i, n) => {
          if (n % 100 === 0) ctx.progress(0.7 + (n / onlyLeft.length) * 0.3)
          const mine = bigrams(lk.map(c => left.rows[i]![c]).join(' '))
          grams.forEach((g, m) => {
            const score = similarity(mine, g)
            if (score >= threshold) candidates.push({ l: i, r: onlyRight[m]!, score })
          })
        })
        candidates.sort((a, b) => b.score - a.score)
        const usedL = new Set<number>(), usedR = new Set<number>()
        for (const c of candidates) {
          if (usedL.has(c.l) || usedR.has(c.r)) continue
          usedL.add(c.l); usedR.add(c.r)
          const row = left.rows[c.l]!, other = right.rows[c.r]!
          const proposed = row.slice()
          const marks: number[] = []
          for (const [l, r] of [...lk.map((x, n) => [x, rk[n]!] as [number, number]), ...columnMap]) {
            if (!equal(row[l]!, other[r]!)) { proposed[l] = other[r]!; marks.push(l) }
          }
          review.rows.push(proposed); review.before.push(row); review.marks.push(marks)
          review.notes.push(`Possible match, ${Math.round(c.score * 100)}% similar. Not guaranteed.`)
          review.l.push(c.l); review.r.push(c.r)
        }
      }
    }

    const inReviewL = new Set(review.l), inReviewR = new Set(review.r)
    const restLeft = onlyLeft.filter(i => !inReviewL.has(i))
    const restRight = onlyRight.filter(j => !inReviewR.has(j))
    const blankNote = (row: string[], cols: number[]) =>
      cols.some(c => isBlank(row[c])) ? 'Matching value is blank' : 'No matching record'
    const subset = (t: Table, idx: number[]): Table => ({ columns: t.columns, rows: idx.map(i => t.rows[i]!) })

    const sets: ResultSet[] = [
      { key: 'changed', label: 'Changed', kind: 'changed', table: { columns: left.columns, rows: changed.rows }, before: changed.before, marks: changed.marks, notes: changed.notes, leftIdx: changed.l, rightIdx: changed.r },
      { key: 'only_left', label: 'Only in left', kind: 'only_left', table: subset(left, restLeft), notes: restLeft.map(i => blankNote(left.rows[i]!, lk)), leftIdx: restLeft },
      { key: 'only_right', label: 'Only in right', kind: 'only_right', table: subset(right, restRight), notes: restRight.map(j => blankNote(right.rows[j]!, rk)), rightIdx: restRight },
      { key: 'matched', label: 'Matched', kind: 'matched', table: { columns: left.columns, rows: matched.rows }, leftIdx: matched.l, rightIdx: matched.r },
    ]
    if (ctx.config.fuzzy)
      sets.splice(1, 0, { key: 'review', label: 'Needs review', kind: 'review', table: { columns: left.columns, rows: review.rows }, before: review.before, marks: review.marks, notes: review.notes, leftIdx: review.l, rightIdx: review.r })

    // Maps right columns onto left columns, used when a right-only row joins the final dataset.
    const rightColumnFor = left.columns.map((name, l) => {
      const pair = lk.indexOf(l)
      if (pair >= 0) return rk[pair]!
      const mapped = columnMap.find(([x]) => x === l)
      return mapped ? mapped[1] : right.columns.indexOf(name)
    })

    return {
      output: left,
      sets,
      stats: {
        matched: matched.rows.length + changed.rows.length,
        changed: changed.rows.length,
        unmatched: restLeft.length + restRight.length,
        review: review.rows.length,
      },
      warnings,
      finalizer: { type: 'compare', left, right, columnMap: rightColumnFor.map((r, l) => [l, r] as [number, number]), rightToLeft },
    }
  },
}
