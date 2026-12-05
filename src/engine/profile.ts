import type { ColumnType, Table } from './types'

export type { ColumnType }
import { hasCurrencyMark, isBlank, isBoolean, isEmail, parseDate, parseNumber } from './values'

export interface ColumnProfile {
  name: string
  type: ColumnType
  detectedType: ColumnType
  total: number
  filled: number
  empty: number
  unique: number
  /** Rows whose value already appeared earlier. */
  duplicates: number
  invalid: number
  min?: string
  max?: string
  common: { value: string; count: number }[]
  invalidSamples: string[]
  warnings: string[]
}

export interface DatasetProfile {
  rows: number
  columns: ColumnProfile[]
  duplicateRows: number
}

function classify(v: string, dayFirst: boolean): ColumnType {
  const s = v.trim()
  if (isEmail(s)) return 'email'
  if (isBoolean(s)) return 'boolean'
  if (parseDate(s, dayFirst)) return 'date'
  const n = parseNumber(s)
  if (n !== null) {
    if (hasCurrencyMark(s)) return 'currency'
    // Leading zeros mean an identifier (phone, account code), not a quantity.
    if (/^0\d+$/.test(s)) return 'text'
    return /\.\d/.test(s) ? 'decimal' : 'integer'
  }
  return 'text'
}

export function matchesType(v: string, type: ColumnType, dayFirst: boolean): boolean {
  switch (type) {
    case 'email': return isEmail(v)
    case 'boolean': return isBoolean(v) || /^[01]$/.test(v.trim())
    case 'date': return parseDate(v, dayFirst) !== null
    case 'integer': { const n = parseNumber(v); return n !== null && Number.isInteger(n) }
    case 'decimal':
    case 'currency': return parseNumber(v) !== null
    default: return true
  }
}

function detect(name: string, values: string[], dayFirst: boolean): ColumnType {
  if (!values.length) return 'unknown'
  const counts = new Map<ColumnType, number>()
  for (const v of values) {
    const t = classify(v, dayFirst)
    counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  const share = (...types: ColumnType[]) =>
    types.reduce((a, t) => a + (counts.get(t) ?? 0), 0) / values.length
  // A column named "email" stays an email column even when many values are broken.
  if (/e-?mail/i.test(name) && share('email') >= 0.5) return 'email'
  if (share('email') >= 0.8) return 'email'
  if (share('boolean') >= 0.95) return 'boolean'
  if (share('date') >= 0.8) return 'date'
  if (share('currency', 'integer', 'decimal') >= 0.8) {
    if (share('currency') > 0.3) return 'currency'
    return share('decimal') > 0 ? 'decimal' : 'integer'
  }
  return 'text'
}

export function profileColumn(
  table: Table, index: number, dayFirst: boolean, override?: ColumnType,
): ColumnProfile {
  const name = table.columns[index]!
  const filled: string[] = []
  for (const row of table.rows) {
    const v = row[index] ?? ''
    if (!isBlank(v)) filled.push(v)
  }
  const freq = new Map<string, number>()
  for (const v of filled) freq.set(v, (freq.get(v) ?? 0) + 1)

  const detectedType = detect(name, filled, dayFirst)
  const type = override ?? detectedType
  const invalidSamples: string[] = []
  let invalid = 0, whitespace = 0, min: number | string | undefined, max: number | string | undefined
  const styles = new Set<string>()
  const casing = new Map<string, Set<string>>()

  for (const v of filled) {
    if (v !== v.trim() || /\s{2,}/.test(v)) whitespace++
    if (!matchesType(v, type, dayFirst)) {
      invalid++
      if (invalidSamples.length < 5) invalidSamples.push(v)
      continue
    }
    let key: number | string | null = null
    if (type === 'integer' || type === 'decimal' || type === 'currency') key = parseNumber(v)
    else if (type === 'date') {
      const d = parseDate(v, dayFirst)
      if (d) { key = d.iso; styles.add(d.style) }
    }
    if (key !== null) {
      if (min === undefined || key < min) min = key
      if (max === undefined || key > max) max = key
    }
    if (type === 'text') {
      const lower = v.trim().toLowerCase()
      const set = casing.get(lower) ?? new Set<string>()
      set.add(v.trim())
      casing.set(lower, set)
    }
  }

  const empty = table.rows.length - filled.length
  const duplicates = filled.length - freq.size
  const warnings: string[] = []
  if (empty) warnings.push(`${empty} missing value${empty === 1 ? '' : 's'}`)
  if (invalid) warnings.push(type === 'email' ? `${invalid} invalid email(s)` : `${invalid} value(s) not matching ${type}`)
  if (styles.size > 1) warnings.push('Inconsistent date formats')
  if (whitespace) warnings.push(`${whitespace} value(s) with extra whitespace`)
  const mixedCase = [...casing.values()].filter(s => s.size > 1).length
  if (mixedCase) warnings.push(`${mixedCase} value(s) with inconsistent capitalisation`)
  // Duplicates only matter in columns that look like identifiers.
  if (duplicates && /(^|_|\s)(id|email|reference|ref|sku|invoice)($|_|\s)/i.test(name))
    warnings.push(`${duplicates} duplicate value(s)`)

  return {
    name, type, detectedType,
    total: table.rows.length, filled: filled.length, empty,
    unique: freq.size, duplicates, invalid,
    min: min === undefined ? undefined : String(min),
    max: max === undefined ? undefined : String(max),
    common: [...freq].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([value, count]) => ({ value, count })),
    invalidSamples, warnings,
  }
}

export function profileTable(
  table: Table, dayFirst: boolean, overrides: Record<string, ColumnType> = {},
  onProgress?: (p: number) => void,
): DatasetProfile {
  const columns = table.columns.map((name, i) => {
    onProgress?.(i / table.columns.length)
    return profileColumn(table, i, dayFirst, overrides[name])
  })
  const seen = new Set<string>()
  let duplicateRows = 0
  for (const row of table.rows) {
    const k = JSON.stringify(row)
    if (seen.has(k)) duplicateRows++
    else seen.add(k)
  }
  return { rows: table.rows.length, columns, duplicateRows }
}
