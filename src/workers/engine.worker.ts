import { toCsv, toXlsx, type CsvOptions, type ExportSheet } from '../engine/export'
import { parseFile, type ParseOptions } from '../engine/parse'
import { profileTable, type ColumnType } from '../engine/profile'
import { runWorkflow } from '../engine/run'
import type { EngineOptions, EngineStep, InputRef, Table } from '../engine/types'

export type Task =
  | { type: 'parse'; name: string; buffer: ArrayBuffer; options: ParseOptions }
  | { type: 'profile'; table: Table; dayFirst: boolean; overrides: Record<string, ColumnType> }
  | { type: 'run'; steps: EngineStep[]; inputs: InputRef[]; options: EngineOptions }
  | { type: 'export'; format: 'csv' | 'xlsx'; sheets: ExportSheet[]; csv?: CsvOptions }

self.onmessage = async (event: MessageEvent<Task>) => {
  const task = event.data
  let last = 0
  const progress = (fraction: number, label = '') => {
    if (Date.now() - last < 80) return
    last = Date.now()
    self.postMessage({ progress: fraction, label })
  }
  try {
    let result: unknown
    if (task.type === 'parse') result = await parseFile(task.name, task.buffer, task.options)
    else if (task.type === 'profile') result = profileTable(task.table, task.dayFirst, task.overrides, progress)
    else if (task.type === 'run') result = runWorkflow(task.steps, task.inputs, task.options, progress)
    else result = task.format === 'csv' ? await toCsv(task.sheets[0]!.table, task.csv) : await toXlsx(task.sheets)
    self.postMessage({ done: true, result })
  } catch (e) {
    self.postMessage({ done: true, error: (e as Error).message || 'Processing failed.' })
  }
}
