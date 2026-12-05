import type { EngineOptions, Finalizer, ResultSet, Stats, StepConfig, Table } from '../types'

export type FieldType =
  | 'input' | 'column' | 'columns' | 'keyPairs' | 'select' | 'boolean' | 'text' | 'number'

export interface Field {
  key: string
  label: string
  type: FieldType
  /** For column/columns: which input field supplies the column names. */
  of?: string
  options?: { value: string; label: string }[]
  default?: unknown
  required?: boolean
  help?: string
  /** Show only when another field has one of these values. */
  when?: { key: string; in: unknown[] }
}

export interface OperationContext {
  config: StepConfig
  options: EngineOptions
  /** Resolve an input field ('input', 'left', 'right', 'other') to a table. */
  table(key: string): Table
  progress(fraction: number): void
}

export interface OperationResult {
  output: Table
  sets?: ResultSet[]
  stats?: Stats
  warnings?: string[]
  finalizer?: Finalizer
}

export type Category = 'Comparison' | 'Duplicates' | 'Transformation' | 'Filtering' | 'Combining' | 'Validation'

export interface Operation {
  id: string
  name: string
  category: Category
  description: string
  fields: Field[]
  execute(ctx: OperationContext): OperationResult
}

export function columnIndex(table: Table, name: unknown): number {
  const i = table.columns.indexOf(String(name))
  if (i < 0) throw new Error(`Column "${String(name)}" was not found. Available: ${table.columns.join(', ')}`)
  return i
}

/** Empty selection means every column. */
export function columnIndexes(table: Table, names: unknown): number[] {
  const list = Array.isArray(names) ? names : []
  return list.length ? list.map(n => columnIndex(table, n)) : table.columns.map((_, i) => i)
}

export const outputSet = (table: Table): ResultSet => ({ key: 'output', label: 'Output', kind: 'output', table })

/** Result for a simple transformation, highlighting the cells that changed. */
export function transformed(input: Table, output: Table): OperationResult {
  const rows: string[][] = [], before: string[][] = [], marks: number[][] = [], leftIdx: number[] = []
  output.rows.forEach((row, r) => {
    const old = input.rows[r]!
    const m: number[] = []
    for (let c = 0; c < row.length; c++) if (row[c] !== old[c]) m.push(c)
    if (m.length) { rows.push(row); before.push(old); marks.push(m); leftIdx.push(r) }
  })
  const sets: ResultSet[] = [outputSet(output)]
  if (rows.length)
    sets.unshift({ key: 'changed', label: 'Changed rows', kind: 'changed', table: { columns: output.columns, rows }, before, marks, leftIdx })
  return { output, sets, stats: { changed: rows.length } }
}

/** Apply a cell function to the chosen columns without copying untouched rows. */
export function mapCells(input: Table, cols: number[], fn: (v: string) => string): Table {
  return {
    columns: input.columns,
    rows: input.rows.map(row => {
      let copy: string[] | null = null
      for (const c of cols) {
        const next = fn(row[c]!)
        if (next !== row[c]) (copy ??= row.slice())[c] = next
      }
      return copy ?? row
    }),
  }
}
