/**
 * Money is integer paisa in the database and on the wire. It becomes a string
 * only at the moment it is displayed.
 */

/** 120000 -> "Rs 1,200" (or "Rs 1,200.50" when there are paisa). */
export function formatMoney(paisa: number, withSymbol = true): string {
  const negative = paisa < 0
  const abs = Math.abs(paisa)
  const rupees = Math.floor(abs / 100)
  const rest = abs % 100

  // Never abbreviated. "1.2k" has to be decoded; "1,200" is read.
  const grouped = rupees.toLocaleString('en-IN')
  const body = rest === 0 ? grouped : `${grouped}.${String(rest).padStart(2, '0')}`
  return `${negative ? '−' : ''}${withSymbol ? 'Rs ' : ''}${body}`
}

/** "1200" or "1,200.50" -> 120000 paisa. Returns 0 for anything unparseable. */
export function parseMoney(input: string): number {
  const cleaned = input.replace(/[^0-9.]/g, '')
  if (!cleaned) return 0
  const value = Number.parseFloat(cleaned)
  return Number.isFinite(value) ? Math.round(value * 100) : 0
}
