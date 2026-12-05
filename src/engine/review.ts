import { defaultConfig } from './registry'
import type { Decisions, EngineStep, InputRef, RunOutput, StepResult, Table } from './types'

/**
 * Builds the final dataset from the last step plus manual review.
 * Nothing destructive happens without a decision, except what the step was explicitly set to remove.
 */
export function buildFinal(run: Pick<RunOutput, 'steps' | 'output' | 'finalizer'>, decisions: Decisions): Table {
  const last: StepResult | undefined = run.steps[run.steps.length - 1]
  const f = run.finalizer
  if (!last) return run.output
  const prefix = last.stepId + ':'
  const of = (setKey: string) => decisions[prefix + setKey] ?? {}
  const set = (key: string) => last.sets.find(s => s.key === key)

  if (f.type === 'dedupe') {
    const removed = new Set(f.remove)
    const dups = set('duplicates')
    for (const [row, d] of Object.entries(of('duplicates'))) {
      const i = dups?.leftIdx?.[Number(row)]
      if (i === undefined) continue
      if (d === 'remove' || d === 'exclude') removed.add(i)
      if (d === 'keep') removed.delete(i)
    }
    const unique = set('unique')
    for (const [row, d] of Object.entries(of('unique'))) {
      const i = unique?.leftIdx?.[Number(row)]
      if (d === 'exclude' && i !== undefined) removed.add(i)
    }
    return { columns: f.input.columns, rows: f.input.rows.filter((_, i) => !removed.has(i)) }
  }

  if (f.type === 'compare') {
    // Starts from the left (original) data. Updates and additions apply only when accepted.
    const rows: (string[] | null)[] = f.left.rows.slice()
    for (const key of ['changed', 'review', 'only_left', 'matched']) {
      const s = set(key)
      if (!s) continue
      for (const [row, d] of Object.entries(of(key))) {
        const n = Number(row), i = s.leftIdx?.[n]
        if (i === undefined) continue
        if (d === 'exclude') rows[i] = null
        else if (d === 'accept' && (key === 'changed' || key === 'review')) rows[i] = s.table.rows[n]!
      }
    }
    const added: string[][] = []
    const right = set('only_right')
    for (const [row, d] of Object.entries(of('only_right'))) {
      const source = right?.table.rows[Number(row)]
      if (d === 'accept' && source) added.push(f.columnMap.map(([, r]) => (r >= 0 ? source[r]! : '')))
    }
    return { columns: f.left.columns, rows: [...rows.filter((r): r is string[] => r !== null), ...added] }
  }

  // Passthrough: only explicit exclusions remove rows.
  const excluded = new Set<number>()
  for (const s of last.sets) {
    if (!s.leftIdx || s.kind === 'changed') continue
    for (const [row, d] of Object.entries(of(s.key))) {
      const i = s.leftIdx[Number(row)]
      if (d === 'exclude' && i !== undefined) excluded.add(i)
    }
  }
  return excluded.size
    ? { columns: run.output.columns, rows: run.output.rows.filter((_, i) => !excluded.has(i)) }
    : run.output
}

/** Workflow request that matches the final datasets of two runs on the chosen columns. */
export function runComparison(older: Table, newer: Table, keys: string[]): { steps: EngineStep[]; inputs: InputRef[] } {
  return {
    steps: [{
      id: 'runs', operation: 'compare', name: 'Run comparison', enabled: true,
      config: { ...defaultConfig('compare', true), left: 'older', right: 'newer', method: 'exact', keys: keys.map(k => ({ left: k, right: k })) },
    }],
    inputs: [{ id: 'older', name: 'Older run', table: older }, { id: 'newer', name: 'Newer run', table: newer }],
  }
}
