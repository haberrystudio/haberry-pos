import { api } from './api'
import { receiptOptions } from './receipt'

/**
 * The stylesheet that travels with a printed page. The app's own CSS lives in
 * the renderer; the print window is a separate document and sees none of it.
 */
export const PRINT_CSS = `
  @page { margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  /* No webfont here on purpose. The print window is a bare document with no
     font files, so asking for Inter would silently fall back to a system face
     — and the preview, which does have Inter, would look different from the
     paper. A system stack resolves the same in both. */
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #000; background: #fff; }
/* --- 80 mm thermal receipt -------------------------------------------------
     Dashed rules rather than solid fills: a thermal head burns solid black
     slowly, smears on cheap paper and wears out faster. */
  /* Width and side margins are set inline from the shop's settings, so they
     survive into the print window. These are the fallback: centre the slip on
     the roll rather than starting at x = 0, where a thermal head cannot reach
     and the left of every line is lost. */
  .receipt {
    width: 72mm;
    margin-left: auto;
    margin-right: auto;
    padding: 2mm 0 6mm;
    color: #000;
    background: #fff;
    font-family: Inter, system-ui, -apple-system, sans-serif;
    font-size: 9.5pt;
    line-height: 1.32;
    -webkit-font-smoothing: none;
  }
  .receipt .rc-shop {
    text-align: center;
    font-size: 15pt;
    font-weight: 800;
    letter-spacing: -0.01em;
    line-height: 1.15;
    margin-bottom: 1mm;
  }
  .receipt .rc-center { text-align: center; }
  .receipt .rc-sm { font-size: 8pt; line-height: 1.3; }
  .receipt .rc-strong { font-weight: 700; }
  .receipt .rc-rule { border-top: 1px dashed #000; margin: 1.6mm 0; }
  
  .receipt .rc-kv {
    display: flex;
    justify-content: space-between;
    gap: 3mm;
    font-size: 9pt;
    font-variant-numeric: tabular-nums;
  }
  .receipt .rc-kv > span:first-child { color: #000; }
  
  .receipt .rc-head-row {
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding-bottom: 0.8mm;
  }
  .receipt .rc-item {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: 3mm;
    margin-bottom: 1.2mm;
  }
  .receipt .rc-name { font-weight: 600; word-break: break-word; }
  .receipt .rc-num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .receipt .rc-sub-line {
    grid-column: 1 / -1;
    font-size: 8pt;
    font-variant-numeric: tabular-nums;
  }
  /* A settled instalment is ruled through, the way it would be on a paper
     khata — the row stays visible so the customer can see the whole plan. */
  .receipt .rc-struck .rc-name,
  .receipt .rc-struck .rc-num { text-decoration: line-through; }
  .receipt .rc-struck { opacity: 0.72; }
  .receipt .rc-struck .rc-sub-line { font-weight: 700; letter-spacing: 0.06em; }
  
  .receipt .rc-total {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 14pt;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    margin: 1.4mm 0;
    padding: 1mm 0;
    border-top: 2px solid #000;
    border-bottom: 2px solid #000;
  }
  .receipt .rc-foot { margin-top: 1.5mm; }
  .receipt canvas, .receipt img { display: block; margin: 0 auto; }
  /* A roll feeds one sticker per page; a sheet is a grid, so only whole pages
     break. Putting page-break on every sticker would eject a sheet per label. */
  .label-sticker { display: flex; flex-direction: column; align-items: center; justify-content: center;
                   gap: 0.5mm; padding: 1mm; overflow: hidden; text-align: center; break-inside: avoid; }
  .print-area > .label-sticker { page-break-after: always; }
  .print-area > .label-sticker:last-child { page-break-after: auto; }
  .label-sticker .ls-shop { font-size: 6pt; font-weight: 600; }
  .label-sticker .ls-name { font-size: 7pt; font-weight: 600; line-height: 1.1; max-height: 2.4em; overflow: hidden; }
  .label-sticker .ls-price { font-size: 10pt; font-weight: 700; font-variant-numeric: tabular-nums; }
  .label-sticker img { max-width: 100%; }
`

/**
 * Serialises a live DOM node for printing. Canvases have to become images
 * first — a <canvas> carries no pixels through outerHTML, so a barcode would
 * arrive at the printer blank.
 */
function serialize(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement
  const sources = root.querySelectorAll('canvas')
  const targets = clone.querySelectorAll('canvas')
  targets.forEach((canvas, i) => {
    const img = document.createElement('img')
    img.src = (sources[i] as HTMLCanvasElement).toDataURL('image/png')
    const style = (canvas as HTMLCanvasElement).getAttribute('style')
    if (style) img.setAttribute('style', style)
    canvas.replaceWith(img)
  })
  // outerHTML, not innerHTML: the wrapper carries the `receipt` / `label`
  // class every style rule hangs off. Dropping it printed unstyled,
  // left-aligned text that looked nothing like the preview.
  return clone.outerHTML
}

export interface PrintTarget {
  target: 'receipt' | 'label'
  /** Omit for a receipt: the shop's configured roll width is used. */
  widthMm?: number
  heightMm?: number
  copies?: number
  /** Forces a page mode for one job, so a diagnostic can try each in turn. */
  pageMode?: 'measured' | 'printer' | 'fixed' | 'escpos'
}

/** Prints the given element straight to the saved printer. No dialog. */
export async function printElement(selector: string, opts: PrintTarget): Promise<void> {
  const node = document.querySelector(selector) as HTMLElement | null
  if (!node) throw new Error('There is nothing to print.')
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${PRINT_CSS}</style></head><body>${serialize(node)}</body></html>`
  await api.printHtml(html, { ...opts, widthMm: opts.widthMm ?? receiptOptions().paperMm })
}
