import type { Table } from '../types'
import { isBlank, parseDate, parseNumber, titleCase } from '../values'
import { columnIndex, columnIndexes, mapCells, outputSet, transformed, type Field, type Operation } from './shared'

const input: Field = { key: 'input', label: 'Dataset', type: 'input', required: true }
const columns: Field = { key: 'columns', label: 'Columns', type: 'columns', of: 'input', help: 'None selected means all columns.' }
const column: Field = { key: 'column', label: 'Column', type: 'column', of: 'input', required: true }
const requiredColumns: Field = { ...columns, required: true, help: undefined }

function cellOperation(
  id: string, name: string, description: string, extra: Field[],
  make: (config: Record<string, unknown>, dayFirst: boolean) => (v: string) => string,
): Operation {
  return {
    id, name, description, category: 'Transformation',
    fields: [input, columns, ...extra],
    execute(ctx) {
      const t = ctx.table('input')
      return transformed(t, mapCells(t, columnIndexes(t, ctx.config.columns), make(ctx.config, ctx.options.dayFirst)))
    },
  }
}

export const trim = cellOperation('trim', 'Trim whitespace', 'Remove leading, trailing and repeated spaces.', [],
  () => v => v.trim().replace(/[ \t]{2,}/g, ' '))

export const changeCase = cellOperation('case', 'Change capitalisation', 'Lower, upper or title case.',
  [{ key: 'mode', label: 'Style', type: 'select', default: 'title', options: [
    { value: 'title', label: 'Title Case' }, { value: 'lower', label: 'lower case' }, { value: 'upper', label: 'UPPER CASE' },
  ] }],
  c => v => c.mode === 'lower' ? v.toLowerCase() : c.mode === 'upper' ? v.toUpperCase() : titleCase(v))

export const replace = cellOperation('replace', 'Replace values', 'Find and replace text (no regular expressions).',
  [
    { key: 'find', label: 'Find', type: 'text', required: true },
    { key: 'replaceWith', label: 'Replace with', type: 'text', default: '' },
    { key: 'whole', label: 'Whole cell only', type: 'boolean', default: false },
  ],
  c => {
    const find = String(c.find ?? ''), next = String(c.replaceWith ?? '')
    if (!find) throw new Error('Enter the text to find.')
    return v => c.whole ? (v === find ? next : v) : v.split(find).join(next)
  })

export const normalizeDates = cellOperation('dates', 'Normalise dates', 'Rewrite recognised dates in one format.',
  [{ key: 'format', label: 'Output format', type: 'select', default: 'iso', options: [
    { value: 'iso', label: '2026-04-03' }, { value: 'dmy', label: '03/04/2026' }, { value: 'mdy', label: '04/03/2026' },
  ] }],
  (c, dayFirst) => v => {
    const d = parseDate(v, dayFirst)
    if (!d) return v
    const [y, m, day] = d.iso.split('-')
    return c.format === 'dmy' ? `${day}/${m}/${y}` : c.format === 'mdy' ? `${m}/${day}/${y}` : d.iso
  })

export const normalizeNumbers = cellOperation('numbers', 'Normalise numbers', 'Strip separators and currency marks.',
  [{ key: 'decimals', label: 'Decimal places', type: 'select', default: 'keep', options: [
    { value: 'keep', label: 'Keep as is' }, { value: '0', label: '0' }, { value: '2', label: '2' },
  ] }],
  c => v => {
    if (/^\s*0\d/.test(v)) return v // identifiers keep their leading zeros
    const n = parseNumber(v)
    if (n === null) return v
    return c.decimals === '0' || c.decimals === '2' ? n.toFixed(Number(c.decimals)) : String(n)
  })

export const removeEmpty: Operation = {
  id: 'removeEmpty', name: 'Remove empty rows', category: 'Transformation',
  description: 'Drop rows where the chosen columns are all blank.',
  fields: [input, columns],
  execute(ctx) {
    const t = ctx.table('input')
    const cols = columnIndexes(t, ctx.config.columns)
    const output = { columns: t.columns, rows: t.rows.filter(r => cols.some(c => !isBlank(r[c]))) }
    return { output, sets: [outputSet(output)] }
  },
}

export const renameColumn: Operation = {
  id: 'rename', name: 'Rename column', category: 'Transformation', description: 'Give a column a new name.',
  fields: [input, column, { key: 'to', label: 'New name', type: 'text', required: true }],
  execute(ctx) {
    const t = ctx.table('input')
    const i = columnIndex(t, ctx.config.column)
    const to = String(ctx.config.to ?? '').trim()
    if (!to) throw new Error('Enter the new column name.')
    if (t.columns.some((c, n) => c === to && n !== i)) throw new Error(`A column named "${to}" already exists.`)
    const output = { columns: t.columns.map((c, n) => n === i ? to : c), rows: t.rows }
    return { output, sets: [outputSet(output)] }
  },
}

const pick = (t: Table, idx: number[]): Table =>
  ({ columns: idx.map(i => t.columns[i]!), rows: t.rows.map(r => idx.map(i => r[i]!)) })

export const removeColumns: Operation = {
  id: 'removeColumns', name: 'Remove columns', category: 'Transformation', description: 'Drop the chosen columns.',
  fields: [input, requiredColumns],
  execute(ctx) {
    const t = ctx.table('input')
    const names = (ctx.config.columns as string[] | undefined) ?? []
    if (!names.length) throw new Error('Choose the columns to remove.')
    const drop = new Set(names.map(n => columnIndex(t, n)))
    const output = pick(t, t.columns.map((_, i) => i).filter(i => !drop.has(i)))
    return { output, sets: [outputSet(output)] }
  },
}

export const selectColumns: Operation = {
  id: 'select', name: 'Select and reorder columns', category: 'Combining',
  description: 'Keep columns in the order you tick them.',
  fields: [input, { ...requiredColumns, help: 'Tick in the order you want them.' }],
  execute(ctx) {
    const t = ctx.table('input')
    const names = (ctx.config.columns as string[] | undefined) ?? []
    if (!names.length) throw new Error('Choose at least one column.')
    const output = pick(t, names.map(n => columnIndex(t, n)))
    return { output, sets: [outputSet(output)] }
  },
}

function unusedName(columns: string[], base: string): string {
  let name = base
  for (let n = 2; columns.includes(name); n++) name = `${base}_${n}`
  return name
}

export const splitColumn: Operation = {
  id: 'split', name: 'Split column', category: 'Transformation', description: 'Split one column into several.',
  fields: [input, column,
    { key: 'separator', label: 'Separator', type: 'text', default: ' ', required: true },
    { key: 'names', label: 'New column names', type: 'text', default: 'part_1, part_2', required: true, help: 'Comma separated. Extra text stays in the last one.' },
  ],
  execute(ctx) {
    const t = ctx.table('input')
    const i = columnIndex(t, ctx.config.column)
    const sep = String(ctx.config.separator ?? '')
    if (!sep) throw new Error('Enter a separator.')
    const names = String(ctx.config.names ?? '').split(',').map(s => s.trim()).filter(Boolean)
    if (names.length < 2) throw new Error('Enter at least two new column names.')
    const added: string[] = []
    for (const n of names) added.push(unusedName([...t.columns, ...added], n))
    const output = {
      columns: [...t.columns, ...added],
      rows: t.rows.map(r => {
        const parts = r[i]!.split(sep)
        return [...r, ...added.map((_, n) => n === added.length - 1 ? parts.slice(n).join(sep) : parts[n] ?? '')]
      }),
    }
    return { output, sets: [outputSet(output)] }
  },
}

export const combineColumns: Operation = {
  id: 'combine', name: 'Combine columns', category: 'Transformation', description: 'Join several columns into a new one.',
  fields: [input, { ...requiredColumns, help: 'Joined in the order you tick them.' },
    { key: 'separator', label: 'Separator', type: 'text', default: ' ' },
    { key: 'to', label: 'New column name', type: 'text', default: 'combined', required: true },
  ],
  execute(ctx) {
    const t = ctx.table('input')
    const names = (ctx.config.columns as string[] | undefined) ?? []
    if (names.length < 2) throw new Error('Choose at least two columns.')
    const idx = names.map(n => columnIndex(t, n))
    const to = unusedName(t.columns, String(ctx.config.to || 'combined').trim())
    const sep = String(ctx.config.separator ?? ' ')
    const output = {
      columns: [...t.columns, to],
      rows: t.rows.map(r => [...r, idx.map(i => r[i]!).filter(v => v !== '').join(sep)]),
    }
    return { output, sets: [outputSet(output)] }
  },
}
