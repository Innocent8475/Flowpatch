/** Parsing and normalising of individual cell values. */

export const isBlank = (v: string | undefined): boolean => v === undefined || v.trim() === ''

export const normalizeText = (v: string): string => v.trim().replace(/\s+/g, ' ').toLowerCase()

const CURRENCY = /^(?:[$€£₦¥₹]|NGN|USD|EUR|GBP)\s*|\s*(?:NGN|USD|EUR|GBP)$/i

export function hasCurrencyMark(v: string): boolean {
  return CURRENCY.test(v.trim().replace(/^[-(]/, ''))
}

/** Accepts "1,234.50", "₦ 2,000", "(45)", "-3". Returns null when not a number. */
export function parseNumber(v: string): number | null {
  let s = v.trim()
  if (!s) return null
  let sign = 1
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1).trim() }
  if (s.startsWith('-')) { sign = -sign; s = s.slice(1).trim() }
  s = s.replace(CURRENCY, '').trim()
  if (s.startsWith('-')) { sign = -sign; s = s.slice(1) }
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(s) && !/^\d+(\.\d+)?e[+-]?\d+$/i.test(s)) return null
  if (!s) return null
  const n = Number(s.replace(/,/g, ''))
  return Number.isFinite(n) ? sign * n : null
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += y < 70 ? 2000 : 1900
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export type DateStyle = 'iso' | 'numeric' | 'named'

/** Returns the date as yyyy-mm-dd (time is ignored), or null. */
export function parseDate(v: string, dayFirst = true): { iso: string; style: DateStyle } | null {
  const s = v.trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]\d{1,2}:\d{2}.*)?$/)
  if (m) {
    const r = iso(+m[1]!, +m[2]!, +m[3]!)
    return r ? { iso: r, style: 'iso' } : null
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?: \d{1,2}:\d{2}.*)?$/)
  if (m) {
    const a = +m[1]!, b = +m[2]!
    let [d, mo] = dayFirst ? [a, b] : [b, a]
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]
    const r = iso(+m[3]!, mo, d)
    return r ? { iso: r, style: 'numeric' } : null
  }
  m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})[ ,-]+(\d{4}|\d{2})$/) // 3 April 2026
  let day: number, name: string, year: number
  if (m) { day = +m[1]!; name = m[2]!; year = +m[3]! }
  else {
    m = s.match(/^([A-Za-z]{3,9})[ .]+(\d{1,2}),?\s+(\d{4})$/) // April 3, 2026
    if (!m) return null
    name = m[1]!; day = +m[2]!; year = +m[3]!
  }
  const month = MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1
  const r = month ? iso(year, month, day) : null
  return r ? { iso: r, style: 'named' } : null
}

export const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())

export const isBoolean = (v: string): boolean => /^(true|false|yes|no)$/i.test(v.trim())

export const titleCase = (v: string): string =>
  v.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase())

/** Dice coefficient over character bigrams, 0..1. */
export function bigrams(s: string): Map<string, number> {
  const t = normalizeText(s)
  const out = new Map<string, number>()
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2)
    out.set(g, (out.get(g) ?? 0) + 1)
  }
  return out
}

export function similarity(a: Map<string, number>, b: Map<string, number>): number {
  let shared = 0, total = 0
  for (const n of a.values()) total += n
  for (const [g, n] of b) { total += n; shared += Math.min(n, a.get(g) ?? 0) }
  return total ? (2 * shared) / total : 0
}
