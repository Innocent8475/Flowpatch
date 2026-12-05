import type { ResultSet, Table } from '../types'
import { bigrams, isBlank, normalizeText, similarity } from '../values'
import { columnIndexes, type Operation } from './shared'

const MAX_SIMILAR_ROWS = 4000

export const dedupe: Operation = {
  id: 'dedupe',
  name: 'Find duplicates',
  category: 'Duplicates',
  description: 'Group records that repeat on the columns you choose.',
  fields: [
    { key: 'input', label: 'Dataset', type: 'input', required: true },
    { key: 'columns', label: 'Match using', type: 'columns', of: 'input', help: 'None selected means the whole row.' },
    {
      key: 'method', label: 'Matching method', type: 'select', default: 'normalized',
      options: [
        { value: 'exact', label: 'Exact' },
        { value: 'insensitive', label: 'Case insensitive' },
        { value: 'normalized', label: 'Normalised text' },
        { value: 'similar', label: 'Similar (approximate)' },
      ],
    },
    { key: 'threshold', label: 'Minimum similarity (%)', type: 'number', default: 85, when: { key: 'method', in: ['similar'] }, help: 'Similar records are not guaranteed to be duplicates.' },
    {
      key: 'behavior', label: 'Result behaviour', type: 'select', default: 'mark',
      options: [
        { value: 'mark', label: 'Mark for review' },
        { value: 'remove', label: 'Remove duplicates (you can still keep rows)' },
      ],
    },
    {
      key: 'keep', label: 'Keep', type: 'select', default: 'first',
      options: [{ value: 'first', label: 'First occurrence' }, { value: 'last', label: 'Last occurrence' }],
    },
  ],

  execute(ctx) {
    const input = ctx.table('input')
    const cols = columnIndexes(input, ctx.config.columns)
    const method = String(ctx.config.method ?? 'normalized')
    const norm = (v: string) =>
      method === 'exact' ? v : method === 'insensitive' ? v.toLowerCase() : normalizeText(v)

    const groups: number[][] = []
    if (method === 'similar') {
      if (input.rows.length > MAX_SIMILAR_ROWS)
        throw new Error(`Similar matching is limited to ${MAX_SIMILAR_ROWS.toLocaleString('en')} rows. Use normalised matching or filter first.`)
      const threshold = Math.min(100, Math.max(1, Number(ctx.config.threshold) || 85)) / 100
      const leaders: { grams: Map<string, number>; text: string; group: number[] }[] = []
      input.rows.forEach((row, i) => {
        if (i % 200 === 0) ctx.progress(i / input.rows.length)
        if (cols.every(c => isBlank(row[c]))) { groups.push([i]); return }
        const text = normalizeText(cols.map(c => row[c]).join(' '))
        const grams = bigrams(text)
        const hit = leaders.find(l => l.text === text || similarity(l.grams, grams) >= threshold)
        if (hit) hit.group.push(i)
        else {
          const group = [i]
          leaders.push({ grams, text, group })
          groups.push(group)
        }
      })
    } else {
      const byKey = new Map<string, number[]>()
      input.rows.forEach((row, i) => {
        if (i % 5000 === 0) ctx.progress(i / input.rows.length)
        // Rows with nothing to compare are never duplicates of each other.
        if (cols.every(c => isBlank(row[c]))) { groups.push([i]); return }
        const key = JSON.stringify(cols.map(c => norm(row[c]!)))
        const g = byKey.get(key)
        if (g) g.push(i)
        else {
          const group = [i]
          byKey.set(key, group)
          groups.push(group)
        }
      })
    }

    const keepLast = ctx.config.keep === 'last'
    const dupRows: string[][] = [], notes: string[] = [], idx: number[] = []
    const remove: number[] = [], unique: number[] = []
    let groupNo = 0
    for (const g of groups) {
      if (g.length === 1) { unique.push(g[0]!); continue }
      groupNo++
      const keeper = keepLast ? g[g.length - 1]! : g[0]!
      for (const i of g) {
        dupRows.push(input.rows[i]!); idx.push(i)
        notes.push(`Group ${groupNo} · row ${i + 1} · ${i === keeper ? 'kept' : method === 'similar' ? 'possible duplicate' : 'duplicate'}`)
        if (i !== keeper) remove.push(i)
      }
    }

    const removing = ctx.config.behavior === 'remove'
    const removed = new Set(removing ? remove : [])
    const output: Table = removing
      ? { columns: input.columns, rows: input.rows.filter((_, i) => !removed.has(i)) }
      : input
    const sets: ResultSet[] = [
      { key: 'duplicates', label: 'Duplicate groups', kind: 'duplicates', table: { columns: input.columns, rows: dupRows }, notes, leftIdx: idx },
      { key: 'unique', label: 'Unique records', kind: 'unique', table: { columns: input.columns, rows: unique.map(i => input.rows[i]!) }, leftIdx: unique },
    ]
    return {
      output,
      sets,
      stats: { duplicates: remove.length },
      finalizer: { type: 'dedupe', input, remove: removing ? remove : [] },
    }
  },
}
