import { append, join } from './ops/combine'
import { compare } from './ops/compare'
import { dedupe } from './ops/dedupe'
import { filter } from './ops/filter'
import type { Operation } from './ops/shared'
import {
  changeCase, combineColumns, normalizeDates, normalizeNumbers, removeColumns, removeEmpty,
  renameColumn, replace, selectColumns, splitColumn, trim,
} from './ops/transform'
import { validate } from './ops/validate'
import type { StepConfig } from './types'

/** Add an operation here and the builder, runner and results pick it up. */
export const operations: Operation[] = [
  compare, dedupe,
  trim, changeCase, replace, normalizeDates, normalizeNumbers, removeEmpty,
  renameColumn, removeColumns, splitColumn, combineColumns,
  filter, join, append, selectColumns, validate,
]

export const getOperation = (id: string): Operation => {
  const op = operations.find(o => o.id === id)
  if (!op) throw new Error(`Unknown operation: ${id}`)
  return op
}

export function defaultConfig(id: string, firstStep: boolean): StepConfig {
  const config: StepConfig = {}
  for (const f of getOperation(id).fields) {
    if (f.default !== undefined) config[f.key] = f.default
    else if (f.type === 'columns') config[f.key] = []
    else if (f.type === 'keyPairs') config[f.key] = [{ left: '', right: '' }]
    else if (f.type === 'input') config[f.key] = !firstStep && (f.key === 'input' || f.key === 'left') ? 'previous' : ''
  }
  return config
}
