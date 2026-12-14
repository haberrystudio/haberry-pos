/**
 * How the page is described to the driver.
 *
 *   measured - a custom page of exactly the receipt's height. No paper wasted,
 *              and what every well-behaved driver should accept.
 *   printer  - no page size at all; the driver uses its own.
 *   fixed    - a custom page of a set length, for drivers that want a real size
 *              but will not take an unusual one.
 *   escpos   - no driver at all. The receipt is rasterised and sent to the
 *              printer in its own language, which is the only thing that works
 *              on a printer whose driver refuses every page we offer.
 *
 * Three modes exist because thermal drivers disagree about custom page sizes,
 * and a shop with two printers on one counter can need a different answer for
 * each. Kept apart from the printing service, with the settings lookup passed
 * in, so the rule can be tested without an Electron window.
 */
export type PageMode = 'measured' | 'printer' | 'fixed' | 'escpos'

export function resolvePageMode(
  opts: { target?: 'receipt' | 'label'; pageMode?: PageMode },
  deviceName: string,
  getSetting: (key: string) => string | null
): PageMode {
  // A diagnostic printing one slip per mode says which it wants.
  if (opts.pageMode) return opts.pageMode

  // A label has a physical size the shop measured with a ruler. A sticker
  // printed on the driver's own page is a ruined sticker, so labels are never
  // subject to a printer's workaround.
  if (opts.target === 'label') return 'measured'

  // Per printer, with no global fallback. One shared setting meant that working
  // around an awkward printer silently changed how every other one printed.
  const saved = deviceName ? getSetting(`print_page_mode:${deviceName}`) : null
  return saved === 'printer' || saved === 'fixed' || saved === 'escpos' ? saved : 'measured'
}
