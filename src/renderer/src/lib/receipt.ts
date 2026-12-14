import type { CSSProperties } from 'react'

/**
 * What the shop has chosen to put on its paper slips, and how the paper is
 * laid out.
 *
 * Held in one module rather than threaded through every screen because the
 * preview and the print job must agree exactly — two copies of this that drift
 * apart is precisely the bug that made printed receipts look nothing like what
 * was approved on screen.
 */
export interface ReceiptOptions {
  showName: boolean
  showAddress: boolean
  showPhone: boolean
  showPolicy: boolean
  policy1: string
  policy2: string
  /** Roll width. 80 mm on a 3-inch printer, 58 mm on a 2-inch one. */
  paperMm: number
  /**
   * The printable window, measured rather than assumed.
   *
   * A thermal printer's page and the strip it can actually burn are not the
   * same rectangle, and where that strip sits varies by model: centring the
   * slip fixed one printer's left edge and pushed another's right edge off the
   * paper. So the shop prints the ruler on the test slip, reads the first and
   * last numbers that survived, and enters them. No guessing about hardware
   * nobody here can see.
   */
  printWidthMm: number
  leftMm: number
}

export const DEFAULT_RECEIPT: ReceiptOptions = {
  showName: true,
  showAddress: true,
  showPhone: true,
  showPolicy: true,
  policy1: 'Exchange within 7 days with this receipt',
  policy2: 'Sale items and used sets are not returnable',
  paperMm: 80,
  // Conservative until calibrated: comfortably inside the printable strip of
  // every 80 mm printer we have seen, at the cost of a few millimetres.
  printWidthMm: 68,
  leftMm: 5
}

const bool = (v: string | undefined, fallback: boolean): boolean =>
  v === undefined ? fallback : v === 'true'

const num = (v: string | undefined, fallback: number): number => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/** Reads the options out of the raw settings map. */
export function readReceiptOptions(s: Record<string, string>): ReceiptOptions {
  return {
    showName: bool(s.rc_show_name, DEFAULT_RECEIPT.showName),
    showAddress: bool(s.rc_show_address, DEFAULT_RECEIPT.showAddress),
    showPhone: bool(s.rc_show_phone, DEFAULT_RECEIPT.showPhone),
    showPolicy: bool(s.rc_show_policy, DEFAULT_RECEIPT.showPolicy),
    policy1: s.rc_policy1 ?? DEFAULT_RECEIPT.policy1,
    policy2: s.rc_policy2 ?? DEFAULT_RECEIPT.policy2,
    paperMm: num(s.rc_paper_mm, DEFAULT_RECEIPT.paperMm),
    printWidthMm: num(s.rc_print_width_mm, DEFAULT_RECEIPT.printWidthMm),
    // rc_side_mm is the older single-margin setting. A shop that had tuned it
    // keeps that offset rather than being silently moved.
    leftMm: Math.max(
      0,
      Number(s.rc_left_mm ?? s.rc_side_mm ?? DEFAULT_RECEIPT.leftMm) || 0
    )
  }
}

/** The settings keys, so the screen that edits them cannot mistype one. */
export function receiptSettingKeys(o: ReceiptOptions): Record<string, string> {
  return {
    rc_show_name: String(o.showName),
    rc_show_address: String(o.showAddress),
    rc_show_phone: String(o.showPhone),
    rc_show_policy: String(o.showPolicy),
    rc_policy1: o.policy1,
    rc_policy2: o.policy2,
    rc_paper_mm: String(o.paperMm),
    rc_print_width_mm: String(o.printWidthMm),
    rc_left_mm: String(o.leftMm)
  }
}

let current: ReceiptOptions = DEFAULT_RECEIPT

export function receiptOptions(): ReceiptOptions {
  return current
}

export function setReceiptOptions(o: ReceiptOptions): void {
  current = o
}

/**
 * The width and offset every printable slip is laid out at. Applied inline so
 * it survives serialisation into the print window, where the app's own
 * stylesheet does not exist.
 */
export function paperStyle(o: ReceiptOptions = current): CSSProperties {
  // Clamped so a mistyped number cannot push the slip off the roll entirely.
  const left = Math.min(o.leftMm, Math.max(o.paperMm - 20, 0))
  return {
    width: `${Math.min(Math.max(o.printWidthMm, 20), o.paperMm - left)}mm`,
    marginLeft: `${left}mm`,
    marginRight: 0
  }
}
