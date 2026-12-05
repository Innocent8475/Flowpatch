import { getOperation } from './registry'
import type { EngineOptions, EngineStep, Finalizer, InputRef, RunOutput, StepResult, Table } from './types'

/** Executes enabled steps in order. 'previous' refers to the prior step's output. */
export function runWorkflow(
  steps: EngineStep[], inputs: InputRef[], options: EngineOptions,
  onProgress?: (fraction: number, label: string) => void,
): RunOutput {
  const started = Date.now()
  const active = steps.filter(s => s.enabled)
  if (!active.length) throw new Error('Add at least one enabled step.')
  const byId = new Map(inputs.map(i => [i.id, i]))
  const used = new Set<string>()
  const results: StepResult[] = []
  const warnings: string[] = []
  let previous: Table | null = null
  let finalizer: Finalizer = { type: 'passthrough' }

  active.forEach((step, n) => {
    const op = getOperation(step.operation)
    let inputRows = 0
    try {
      const resolved = new Map<string, Table>()
      for (const field of op.fields.filter(f => f.type === 'input')) {
        const ref = String(step.config[field.key] ?? '')
        let table: Table
        if (ref === 'previous') {
          if (!previous) throw new Error(`"${field.label}" uses the previous step, but this is the first step.`)
          table = previous
        } else {
          const source = byId.get(ref)
          if (!source) throw new Error(`Select a source for "${field.label}".`)
          table = source.table
          used.add(ref)
        }
        resolved.set(field.key, table)
        inputRows += table.rows.length
      }
      const out = op.execute({
        config: step.config,
        options,
        table: key => resolved.get(key)!,
        progress: p => onProgress?.((n + p) / active.length, step.name),
      })
      previous = out.output
      finalizer = out.finalizer ?? { type: 'passthrough' }
      for (const w of out.warnings ?? []) warnings.push(`${step.name}: ${w}`)
      results.push({
        stepId: step.id, operation: op.id, name: step.name,
        inputRows, outputRows: out.output.rows.length,
        sets: out.sets ?? [], stats: out.stats ?? {}, warnings: out.warnings ?? [],
      })
    } catch (e) {
      throw new Error(`Step ${n + 1} (${step.name}): ${(e as Error).message}`)
    }
    onProgress?.((n + 1) / active.length, step.name)
  })

  return {
    steps: results,
    output: previous!,
    finalizer,
    inputRows: [...used].reduce((a, id) => a + byId.get(id)!.table.rows.length, 0),
    durationMs: Date.now() - started,
    warnings,
  }
}
