import { isBlank, normalizeText } from '../values'
import { columnIndex, outputSet, type Operation } from './shared'

export const append: Operation = {
  id: 'append', name: 'Append datasets', category: 'Combining',
  description: 'Stack two datasets, lining up columns by name.',
  fields: [
    { key: 'input', label: 'First dataset', type: 'input', required: true },
    { key: 'other', label: 'Second dataset', type: 'input', required: true },
    { key: 'unique', label: 'Drop identical rows (union)', type: 'boolean', default: false },
  ],
  execute(ctx) {
    const a = ctx.table('input'), b = ctx.table('other')
    const columns = [...a.columns]
    const map = b.columns.map(name => {
      let i = columns.findIndex(c => normalizeText(c) === normalizeText(name))
      if (i < 0) i = columns.push(name) - 1
      return i
    })
    const pad = (row: string[]) => columns.map((_, i) => row[i] ?? '')
    let rows = a.rows.map(pad)
    for (const r of b.rows) {
      const out = columns.map(() => '')
      r.forEach((v, i) => { out[map[i]!] = v })
      rows.push(out)
    }
    if (ctx.config.unique) {
      const seen = new Set<string>()
      rows = rows.filter(r => {
        const k = JSON.stringify(r)
        return seen.has(k) ? false : (seen.add(k), true)
      })
    }
    const output = { columns, rows }
    return { output, sets: [outputSet(output)] }
  },
}

const MAX_JOIN_ROWS = 1_000_000

export const join: Operation = {
  id: 'join', name: 'Join datasets', category: 'Combining',
  description: 'Bring columns from a second dataset using a shared key.',
  fields: [
    { key: 'input', label: 'Main dataset', type: 'input', required: true },
    { key: 'other', label: 'Lookup dataset', type: 'input', required: true },
    { key: 'leftKey', label: 'Key in main', type: 'column', of: 'input', required: true },
    { key: 'rightKey', label: 'Key in lookup', type: 'column', of: 'other', required: true },
    { key: 'type', label: 'Join type', type: 'select', default: 'left', options: [
      { value: 'left', label: 'Keep all main rows' }, { value: 'inner', label: 'Matched rows only' },
    ] },
  ],
  execute(ctx) {
    const a = ctx.table('input'), b = ctx.table('other')
    const ak = columnIndex(a, ctx.config.leftKey), bk = columnIndex(b, ctx.config.rightKey)
    const index = new Map<string, string[][]>()
    for (const row of b.rows) {
      if (isBlank(row[bk])) continue
      const k = normalizeText(row[bk]!)
      const list = index.get(k)
      if (list) list.push(row)
      else index.set(k, [row])
    }
    const extra = b.columns.map((_, i) => i).filter(i => i !== bk)
    const columns = [...a.columns]
    for (const i of extra) {
      let name = b.columns[i]!
      while (columns.includes(name)) name += '_lookup'
      columns.push(name)
    }
    const rows: string[][] = []
    let matched = 0, unmatched = 0
    for (const row of a.rows) {
      const hits = isBlank(row[ak]) ? undefined : index.get(normalizeText(row[ak]!))
      if (hits) {
        matched++
        for (const h of hits) rows.push([...row, ...extra.map(i => h[i]!)])
      } else {
        unmatched++
        if (ctx.config.type !== 'inner') rows.push([...row, ...extra.map(() => '')])
      }
      if (rows.length > MAX_JOIN_ROWS) throw new Error('The join produces more than 1,000,000 rows. Check that the key is the right one.')
    }
    const output = { columns, rows }
    return { output, sets: [outputSet(output)], stats: { matched, unmatched } }
  },
}
