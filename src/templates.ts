import { defaultConfig, getOperation } from './engine/registry'
import type { EngineStep, StepConfig } from './engine/types'
import { uid } from './utils'

export interface Template {
  id: string
  name: string
  description: string
  steps: [operation: string, name: string, config?: StepConfig][]
}

export const templates: Template[] = [
  { id: 'compare', name: 'Compare two spreadsheets', description: 'Find missing records and changed values.', steps: [['compare', 'Compare datasets']] },
  { id: 'dupe-customers', name: 'Find duplicate customers', description: 'Trim, then group customers that repeat.', steps: [['trim', 'Trim whitespace'], ['dedupe', 'Find duplicates']] },
  { id: 'reconcile', name: 'Reconcile transactions', description: 'Match by reference and compare amounts.', steps: [['compare', 'Match transactions', { tolerance: 0.01 }]] },
  { id: 'missing', name: 'Find missing records', description: 'See what exists in one file but not the other.', steps: [['compare', 'Find missing records']] },
  { id: 'clean', name: 'Clean customer data', description: 'Whitespace, capitalisation and empty rows.', steps: [['trim', 'Trim whitespace'], ['case', 'Title case names'], ['removeEmpty', 'Remove empty rows']] },
  { id: 'merge', name: 'Merge multiple CSV files', description: 'Stack files. Add a step for each extra file.', steps: [['append', 'Append datasets']] },
  { id: 'emails', name: 'Validate email addresses', description: 'Flag invalid email values.', steps: [['validate', 'Validate emails', { rule: 'email' }]] },
  { id: 'inventory', name: 'Compare inventory records', description: 'Match by SKU and review stock differences.', steps: [['compare', 'Compare inventory']] },
]

export function makeStep(operation: string, index: number, name?: string, config: StepConfig = {}): EngineStep {
  return {
    id: uid(),
    operation,
    name: name ?? getOperation(operation).name,
    enabled: true,
    config: { ...defaultConfig(operation, index === 0), ...config },
  }
}

export const templateSteps = (t: Template): EngineStep[] =>
  t.steps.map(([op, name, config], i) => makeStep(op, i, name, config))
