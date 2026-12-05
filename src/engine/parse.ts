import Papa from 'papaparse'
import type { Table } from './types'

export interface ParseOptions {
  delimiter?: string
  encoding?: string
  quoteChar?: string
  escapeChar?: string
  /** 1-based row holding the column names; 0 means there is no header. */
  headerRow: number
  sheet?: string
  /** Excel only, e.g. "A1:F200". The header row counts from the start of the range. */
  range?: string
}

export interface ParsedFile {
  table: Table
  sheets?: string[]
  sheet?: string
  delimiter?: string
  warnings: string[]
}

/** Turns a raw grid into a table: picks the header, names blank/repeated columns, pads rows. */
export function gridToTable(grid: string[][], headerRow: number): Table {
  const header = headerRow > 0 ? grid[headerRow - 1] ?? [] : []
  const body = grid.slice(Math.max(headerRow, 0)).filter(r => r.some(c => c !== ''))
  let width = header.length
  for (const r of body) if (r.length > width) width = r.length

  const used = new Set<string>()
  const columns = Array.from({ length: width }, (_, i) => {
    const base = (header[i] ?? '').trim() || `column_${i + 1}`
    let name = base
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`
    used.add(name)
    return name
  })
  const rows = body.map(r => Array.from({ length: width }, (_, i) => r[i] ?? ''))
  return { columns, rows }
}

export function parseCsv(buffer: ArrayBuffer, options: ParseOptions): ParsedFile {
  const text = new TextDecoder(options.encoding || 'utf-8').decode(buffer).replace(/^﻿/, '')
  const result = Papa.parse<string[]>(text, {
    delimiter: options.delimiter || '',
    quoteChar: options.quoteChar || '"',
    escapeChar: options.escapeChar || options.quoteChar || '"',
    skipEmptyLines: false,
  })
  const warnings = result.errors
    .filter(e => e.code !== 'UndetectableDelimiter')
    .slice(0, 3)
    .map(e => `Row ${(e.row ?? 0) + 1}: ${e.message}`)
  if (text.includes('�')) warnings.push('Some characters could not be decoded. Try another encoding.')
  return { table: gridToTable(result.data, options.headerRow), delimiter: result.meta.delimiter, warnings }
}

function columnNumber(letters: string): number {
  return [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)
}

export function cropGrid(grid: string[][], range?: string): string[][] {
  if (!range?.trim()) return grid
  const m = range.trim().match(/^([A-Za-z]{1,3})([1-9]\d*):([A-Za-z]{1,3})([1-9]\d*)$/)
  if (!m) throw new Error('Write the range like A1:F200.')
  const [c1, c2] = [columnNumber(m[1]!), columnNumber(m[3]!)].sort((a, b) => a - b) as [number, number]
  const [r1, r2] = [Number(m[2]), Number(m[4])].sort((a, b) => a - b) as [number, number]
  return grid.slice(r1 - 1, r2).map(row => Array.from({ length: c2 - c1 + 1 }, (_, i) => row[c1 - 1 + i] ?? ''))
}

/** Legacy .xls, read with SheetJS. Cached values only; formulas are never evaluated. */
export async function parseXls(buffer: ArrayBuffer, options: ParseOptions): Promise<ParsedFile> {
  const XLSX = await import('@e965/xlsx')
  const book = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true, cellFormula: false, cellHTML: false })
  const sheets = book.SheetNames
  const name = options.sheet && sheets.includes(options.sheet) ? options.sheet : sheets[0]
  const ws = name ? book.Sheets[name] : undefined
  if (!ws) throw new Error('The workbook has no readable sheet.')
  // Start at A1 so cell ranges mean the same as in the spreadsheet app.
  const end = XLSX.utils.decode_range(ws['!ref'] ?? 'A1').e
  const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true, blankrows: true, range: { s: { r: 0, c: 0 }, e: end } })
  const grid = raw.map(row => row.map(cellText))
  return { table: gridToTable(cropGrid(grid, options.range), options.headerRow), sheets, sheet: name, warnings: [] }
}

/** Reads cached values only. Formulas are never evaluated. */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) {
    const s = value.toISOString()
    return s.endsWith('T00:00:00.000Z') ? s.slice(0, 10) : s.slice(0, 19).replace('T', ' ')
  }
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>
    if (Array.isArray(o.richText)) return o.richText.map(p => (p as { text: string }).text).join('')
    if ('result' in o) return cellText(o.result)
    if ('text' in o) return cellText(o.text)
    if ('error' in o) return String(o.error)
    return ''
  }
  if (typeof value === 'number') return String(Number(value.toPrecision(15)))
  return String(value)
}

export async function parseXlsx(buffer: ArrayBuffer, options: ParseOptions): Promise<ParsedFile> {
  const { default: ExcelJS } = await import('exceljs') // lazy: only needed for Excel
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(buffer)
  const sheets = book.worksheets.map(w => w.name)
  const ws = options.sheet ? book.getWorksheet(options.sheet) : book.worksheets[0]
  if (!ws) throw new Error('The workbook has no readable sheet.')

  const grid: string[][] = []
  let formulaWithoutValue = 0
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const out: string[] = []
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      const v = cell.value as unknown
      if (v && typeof v === 'object' && 'formula' in v && !('result' in v)) formulaWithoutValue++
      out[c - 1] = cellText(v)
    })
    grid[n - 1] = Array.from(out, x => x ?? '')
  })
  const warnings = formulaWithoutValue
    ? [`${formulaWithoutValue} formula cell(s) had no saved value and were imported as blank.`]
    : []
  return {
    table: gridToTable(cropGrid(Array.from(grid, r => r ?? []), options.range), options.headerRow),
    sheets, sheet: ws.name, warnings,
  }
}

export const formatOf = (name: string): 'csv' | 'xlsx' | 'xls' | null => {
  const ext = name.toLowerCase().split('.').pop()
  if (ext === 'csv' || ext === 'tsv') return 'csv'
  return ext === 'xlsx' || ext === 'xls' ? ext : null
}

export async function parseFile(name: string, buffer: ArrayBuffer, options: ParseOptions): Promise<ParsedFile> {
  const format = formatOf(name)
  if (!format) throw new Error('Unsupported format. Use CSV, TSV, XLSX or XLS.')
  const parsed = format === 'csv' ? parseCsv(buffer, options)
    : format === 'xls' ? await parseXls(buffer, options) : await parseXlsx(buffer, options)
  if (!parsed.table.columns.length) throw new Error('No data found in this file.')
  return parsed
}
