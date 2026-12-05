import type { ParseOptions } from './engine/parse'
import type { ColumnType } from './engine/profile'
import type { Decisions, EngineStep, RunOutput, Stats, Table } from './engine/types'

export type { ColumnType, Decisions, EngineStep, RunOutput, Table }

export interface Workspace {
  id: string
  name: string
  description: string
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface DataSource {
  id: string
  workspaceId: string
  name: string
  originalName: string
  format: 'csv' | 'xlsx' | 'xls'
  size: number
  rowCount: number
  columns: string[]
  sheets?: string[]
  options: ParseOptions
  typeOverrides: Record<string, ColumnType>
  createdAt: string
  updatedAt: string
}

export interface Workflow {
  id: string
  workspaceId: string
  name: string
  description: string
  steps: EngineStep[]
  createdAt: string
  updatedAt: string
}

export type RunStatus = 'completed' | 'warnings' | 'failed' | 'cancelled'

export interface WorkflowRun {
  id: string
  workspaceId: string
  workflowId: string
  workflowName: string
  number: number
  status: RunStatus
  startedAt: string
  completedAt: string
  inputs: { id: string; name: string; rows: number }[]
  inputRows: number
  outputRows: number
  stats: Stats
  warnings: string[]
  error?: string
}

/** Heavy part of a run, loaded only when its results are opened. */
export interface RunResult {
  id: string
  output: RunOutput
  decisions: Decisions
}

export interface ExportRecord {
  id: string
  workspaceId: string
  runId: string
  workflowName: string
  name: string
  format: 'csv' | 'xlsx'
  rowCount: number
  createdAt: string
}

export interface Activity {
  id: string
  workspaceId: string
  text: string
  at: string
}

export interface Settings {
  name: string
  theme: 'light' | 'dark'
  maxFileMB: number
  dayFirst: boolean
  themeMode: 'system' | 'light' | 'dark'
  density: 'comfortable' | 'compact'
  reduceMotion: boolean
  weekStart: 0 | 1
  previewRows: number
  exportFormat: 'xlsx' | 'csv'
  csvDelimiter: string
  csvBom: boolean
  guardFormulas: boolean
  exportNotes: boolean
  openResults: boolean
  confirmDelete: boolean
}
