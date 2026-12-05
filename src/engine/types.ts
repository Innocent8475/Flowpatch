/** Framework-free data types. Nothing in src/engine imports Vue or touches the DOM. */

/** Cells are always strings: imported values are data, never formulas or markup. */
export interface Table {
  columns: string[]
  rows: string[][]
}

export type ColumnType =
  | 'text' | 'integer' | 'decimal' | 'date' | 'boolean' | 'email' | 'currency' | 'unknown'

export type SetKind =
  | 'matched' | 'only_left' | 'only_right' | 'changed' | 'review'
  | 'duplicates' | 'unique' | 'valid' | 'invalid' | 'output'

/** One reviewable category of a step result. All per-row arrays align with `table.rows`. */
export interface ResultSet {
  key: string
  label: string
  kind: SetKind
  table: Table
  /** Previous values for changed / proposed rows, same column layout as `table`. */
  before?: string[][]
  /** Column indexes that differ from `before` (or are invalid). */
  marks?: number[][]
  /** Human-readable explanation per row. */
  notes?: string[]
  /** Index of the originating row in the left / input table. */
  leftIdx?: number[]
  /** Index of the originating row in the right table. */
  rightIdx?: number[]
}

export type Decision = 'accept' | 'reject' | 'exclude' | 'keep' | 'remove' | 'resolved'

/** decisions[setKey][rowIndex] */
export type Decisions = Record<string, Record<number, Decision>>

export type Stats = Partial<{
  matched: number
  unmatched: number
  duplicates: number
  changed: number
  invalid: number
  review: number
}>

/** Information needed to rebuild the final dataset after manual review. */
export type Finalizer =
  | { type: 'passthrough' }
  | { type: 'compare'; left: Table; right: Table; columnMap: [number, number][]; rightToLeft: number[] }
  | { type: 'dedupe'; input: Table; remove: number[] }

export interface StepResult {
  stepId: string
  operation: string
  name: string
  inputRows: number
  outputRows: number
  sets: ResultSet[]
  stats: Stats
  warnings: string[]
}

export type StepConfig = Record<string, unknown>

export interface EngineStep {
  id: string
  operation: string
  name: string
  config: StepConfig
  enabled: boolean
}

export interface EngineOptions {
  /** Read 03/04/2026 as 3 April (true) or March 4 (false). */
  dayFirst: boolean
}

export interface InputRef {
  id: string
  name: string
  table: Table
}

export interface RunOutput {
  steps: StepResult[]
  output: Table
  finalizer: Finalizer
  inputRows: number
  durationMs: number
  warnings: string[]
}
