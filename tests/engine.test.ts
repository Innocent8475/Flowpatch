import { describe, expect, it } from 'vitest'
import { guardCell, toCsv, toXlsx } from '../src/engine/export'
import { parseFile } from '../src/engine/parse'
import { profileTable } from '../src/engine/profile'
import { defaultConfig } from '../src/engine/registry'
import { buildFinal, runComparison } from '../src/engine/review'
import { runWorkflow } from '../src/engine/run'
import type { EngineStep, InputRef, StepConfig, Table } from '../src/engine/types'
import { parseDate, parseNumber } from '../src/engine/values'

const opts = { dayFirst: true }
const table = (columns: string[], ...rows: string[][]): Table => ({ columns, rows })
const step = (operation: string, config: StepConfig, id = operation): EngineStep => ({
  id, operation, name: operation, enabled: true, config: { ...defaultConfig(operation, true), ...config },
})
const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer

const left: InputRef = { id: 'a', name: 'a', table: table(
  ['id', 'name', 'amount'],
  ['1', 'Ada Obi', '1,000'], ['2', 'Bola Ade', '250'], ['3', 'Chidi Eze', '90'], ['', 'No Key', '5'],
) }
const right: InputRef = { id: 'b', name: 'b', table: table(
  ['id', 'name', 'amount'],
  ['1', 'ada  obi', '1000'], ['2', 'Bola Ade', '275'], ['4', 'Dayo Cole', '10'],
) }
const cmp = step('compare', { left: 'a', right: 'b', keys: [{ left: 'id', right: 'id' }] })
const setOf = (r: ReturnType<typeof runWorkflow>, key: string) => r.steps.at(-1)!.sets.find(s => s.key === key)!

describe('values', () => {
  it('parses numbers and dates', () => {
    expect(parseNumber('₦ 1,234.50')).toBe(1234.5)
    expect(parseNumber('(45)')).toBe(-45)
    expect(parseNumber('12a')).toBeNull()
    expect(parseDate('03/04/2026', true)?.iso).toBe('2026-04-03')
    expect(parseDate('03/04/2026', false)?.iso).toBe('2026-03-04')
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('April 3, 2026')?.iso).toBe('2026-04-03')
  })
})

describe('parsing', () => {
  it('reads CSV, naming duplicate and blank headers', async () => {
    const p = await parseFile('x.csv', enc('a;a;\n1;"two;2";3\n\n'), { headerRow: 1 })
    expect(p.table.columns).toEqual(['a', 'a_2', 'column_3'])
    expect(p.table.rows).toEqual([['1', 'two;2', '3']])
  })
  it('round-trips XLSX as text', async () => {
    const buffer = await toXlsx([{ name: 'S', table: table(['code', 'f'], ['007', '=1+1']) }])
    const p = await parseFile('x.xlsx', buffer, { headerRow: 1 })
    expect(p.table.rows).toEqual([['007', '=1+1']])
    expect(p.sheets).toEqual(['S'])
  })
  it('rejects other formats', async () => {
    await expect(parseFile('x.pdf', enc(''), { headerRow: 1 })).rejects.toThrow('Unsupported')
  })
})

describe('profile', () => {
  it('detects types and issues', () => {
    const p = profileTable(table(['email', 'phone'], ['a@x.com', '08012345678'], ['bad', '08098765432'], ['', '08011111111']), true)
    expect(p.columns[0]).toMatchObject({ type: 'email', empty: 1, invalid: 1 })
    expect(p.columns[1]!.type).toBe('text')
  })
})

describe('compare', () => {
  const run = runWorkflow([cmp], [left, right], opts)
  it('categorises records', () => {
    expect(run.steps[0]!.stats).toMatchObject({ matched: 2, changed: 1, unmatched: 3 })
    expect(setOf(run, 'changed').marks).toEqual([[2]])
    expect(setOf(run, 'only_right').table.rows[0]![0]).toBe('4')
  })
  it('changes nothing without review', () => {
    expect(buildFinal(run, {}).rows).toEqual(left.table.rows)
  })
  it('applies accepted decisions only', () => {
    const out = buildFinal(run, {
      'compare:changed': { 0: 'accept' }, 'compare:only_right': { 0: 'accept' }, 'compare:only_left': { 0: 'exclude' },
    })
    expect(out.rows.map(r => r[2])).toEqual(['1,000', '275', '5', '10'])
  })
  it('proposes approximate matches for review', () => {
    const r = runWorkflow(
      [step('compare', { left: 'a', right: 'b', keys: [{ left: 'name', right: 'name' }], fuzzy: true, threshold: 60 })],
      [{ id: 'a', name: 'a', table: table(['name'], ['Jonathan Smith']) }, { id: 'b', name: 'b', table: table(['name'], ['Jonathon Smith']) }], opts)
    expect(setOf(r, 'review').table.rows).toHaveLength(1)
    expect(setOf(r, 'only_left').table.rows).toHaveLength(0)
  })
  it('reports a missing column clearly', () => {
    expect(() => runWorkflow([step('compare', { left: 'a', right: 'b', keys: [{ left: 'nope', right: 'id' }] })], [left, right], opts))
      .toThrow('Column "nope"')
  })
})

describe('dedupe and chaining', () => {
  const src: InputRef = { id: 's', name: 's', table: table(['email'], [' A@x.com '], ['a@x.com'], [''], [''], ['b@x.com']) }
  it('removes duplicates but lets review keep them', () => {
    const run = runWorkflow([step('dedupe', { input: 's', columns: ['email'], behavior: 'remove' })], [src], opts)
    expect(run.output.rows).toHaveLength(4)
    expect(buildFinal(run, { 'dedupe:duplicates': { 1: 'keep' } }).rows).toHaveLength(5)
    expect(buildFinal(run, { 'dedupe:unique': { 0: 'exclude' } }).rows).toHaveLength(3)
  })
  it('passes output to the next step', () => {
    const run = runWorkflow([
      step('trim', { input: 's' }),
      step('filter', { input: 'previous', column: 'email', condition: 'nempty' }),
    ], [src], opts)
    expect(run.output.rows).toEqual([['A@x.com'], ['a@x.com'], ['b@x.com']])
    expect(src.table.rows[0]).toEqual([' A@x.com ']) // source untouched
  })
})

describe('export', () => {
  it('neutralises formula-like text', async () => {
    expect(guardCell('=HYPERLINK("x")')).toBe('\'=HYPERLINK("x")')
    expect(guardCell('-42.5')).toBe('-42.5')
    expect(guardCell('+234 801 234 5678')).toBe('+234 801 234 5678')
    expect(await toCsv(table(['a'], ['@cmd']))).toContain("'@cmd")
  })
})

describe('added in 0.2', () => {
  const src: InputRef = { id: 's', name: 's', table: table(['code', 'qty', 'min'], ['C-0001', '5', '2'], ['bad', '1', '3']) }
  const invalid = (config: StepConfig) => setOf(runWorkflow([step('validate', { input: 's', ...config })], [src], opts), 'invalid').table.rows.length

  it('applies custom validation rules', () => {
    expect(invalid({ columns: ['code'], rule: 'pattern', pattern: 'C-\\d{4}' })).toBe(1)
    expect(invalid({ columns: ['qty'], rule: 'range', min: '2' })).toBe(1)
    expect(invalid({ columns: ['code'], rule: 'length', max: '3' })).toBe(1)
    expect(invalid({ columns: ['qty'], rule: 'compare', operator: 'gte', other: 'min' })).toBe(1)
    expect(() => invalid({ columns: ['code'], rule: 'pattern', pattern: '(' })).toThrow('valid regular expression')
  })

  it('reads legacy XLS and honours a cell range', async () => {
    const XLSX = await import('@e965/xlsx')
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['title'], [], ['', 'id', 'name'], ['', '007', 'Ada'], ['', '008', 'Bo']]), 'Data')
    const buffer = XLSX.write(book, { type: 'array', bookType: 'biff8' }) as ArrayBuffer
    const parsed = await parseFile('old.xls', buffer, { headerRow: 1, range: 'B3:C4' })
    expect(parsed.table).toEqual(table(['id', 'name'], ['007', 'Ada']))
    await expect(parseFile('old.xls', buffer, { headerRow: 1, range: 'nope' })).rejects.toThrow('range')
  })

  it('compares two runs', () => {
    const request = runComparison(table(['id', 'v'], ['1', 'a'], ['2', 'b']), table(['id', 'v'], ['1', 'z'], ['3', 'c']), ['id'])
    const result = runWorkflow(request.steps, request.inputs, opts)
    expect(result.steps[0]!.stats).toMatchObject({ changed: 1, unmatched: 2 })
  })

  it('writes CSV with the chosen options', async () => {
    expect(await toCsv(table(['a', 'b'], ['=1+1', 'x']), { delimiter: ';', bom: true })).toBe("﻿a;b\r\n'=1+1;x")
    expect(await toCsv(table(['a'], ['=1+1']), { guard: false })).toContain('\n=1+1')
  })
})
