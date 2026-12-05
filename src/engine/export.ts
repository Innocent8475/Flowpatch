import type { Table } from './types'
import { parseNumber } from './values'

export interface ExportSheet { name: string; table: Table }

/** Stops spreadsheet apps from executing imported text as a formula. */
export function guardCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) && parseNumber(v) === null && !/^\+[\d\s()-]+$/.test(v) ? `'${v}` : v
}

export interface CsvOptions {
  delimiter?: string
  /** Byte order mark, so Excel detects UTF-8. */
  bom?: boolean
  /** Neutralise text that a spreadsheet would run as a formula. On unless turned off. */
  guard?: boolean
}

export async function toCsv(table: Table, options: CsvOptions = {}): Promise<string> {
  const { default: Papa } = await import('papaparse')
  const cell = options.guard === false ? (v: string) => v : guardCell
  const text = Papa.unparse([table.columns, ...table.rows].map(r => r.map(cell)), { delimiter: options.delimiter || ',' })
  return options.bom ? `\uFEFF${text}` : text
}

export function sheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet'
  let out = base
  for (let n = 2; used.has(out.toLowerCase()); n++) out = `${base.slice(0, 28)} ${n}`
  used.add(out.toLowerCase())
  return out
}

/** Cells are written as strings, so nothing is ever stored as a formula. */
export async function toXlsx(sheets: ExportSheet[]): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  const used = new Set<string>()
  for (const s of sheets) {
    const ws = book.addWorksheet(sheetName(s.name, used))
    ws.addRow(s.table.columns).font = { bold: true }
    for (const row of s.table.rows) ws.addRow(row)
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    s.table.columns.forEach((c, i) => {
      let width = c.length
      for (let r = 0; r < Math.min(200, s.table.rows.length); r++) width = Math.max(width, s.table.rows[r]![i]!.length)
      ws.getColumn(i + 1).width = Math.min(48, width + 3)
    })
  }
  return (await book.xlsx.writeBuffer()) as ArrayBuffer
}
