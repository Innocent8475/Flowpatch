import type { CsvOptions, ExportSheet } from '../engine/export'
import type { ParsedFile, ParseOptions } from '../engine/parse'
import type { ColumnType, DatasetProfile } from '../engine/profile'
import type { EngineOptions, EngineStep, InputRef, RunOutput, Table } from '../engine/types'
import type { Task } from '../workers/engine.worker'

export class Cancelled extends Error {
  constructor() { super('Cancelled') }
}

export interface Job<T> {
  promise: Promise<T>
  cancel(): void
}

/** One worker per job: cancelling terminates it, and its memory is released when it ends. */
function job<T>(task: Task, onProgress?: (fraction: number, label: string) => void): Job<T> {
  const worker = new Worker(new URL('../workers/engine.worker.ts', import.meta.url), { type: 'module' })
  let abort: (e: Error) => void = () => {}
  const promise = new Promise<T>((resolve, reject) => {
    abort = reject
    worker.onmessage = ({ data }) => {
      if (!data.done) return onProgress?.(data.progress, data.label)
      worker.terminate()
      if (data.error) reject(new Error(data.error))
      else resolve(data.result as T)
    }
    worker.onerror = e => {
      worker.terminate()
      reject(new Error(e.message || 'The processing worker stopped. The file may be too large for this device.'))
    }
    try {
      worker.postMessage(task)
    } catch (e) {
      worker.terminate()
      reject(e)
    }
  })
  return { promise, cancel: () => { worker.terminate(); abort(new Cancelled()) } }
}

export const engine = {
  parse: (name: string, buffer: ArrayBuffer, options: ParseOptions) =>
    job<ParsedFile>({ type: 'parse', name, buffer, options }),
  profile: (table: Table, dayFirst: boolean, overrides: Record<string, ColumnType>) =>
    job<DatasetProfile>({ type: 'profile', table, dayFirst, overrides }),
  run: (steps: EngineStep[], inputs: InputRef[], options: EngineOptions, onProgress: (f: number, l: string) => void) =>
    job<RunOutput>({ type: 'run', steps, inputs, options }, onProgress),
  export: (format: 'csv' | 'xlsx', sheets: ExportSheet[], csv?: CsvOptions) =>
    job<string | ArrayBuffer>({ type: 'export', format, sheets, csv }),
}
