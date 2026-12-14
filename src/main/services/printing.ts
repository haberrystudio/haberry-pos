import { BrowserWindow } from 'electron'
import { getSetting } from './settings'
import { resolvePageMode, type PageMode } from './page-mode'
import { dotsForPaper, printableMm, rasterBands, FEED_AND_CUT, INIT } from './escpos'
import { sendRaw } from './raw-print'

/** Electron page sizes are in microns. */
const mm = (v: number): number => Math.round(v * 1000)

export interface PrinterInfo {
  name: string
  displayName: string
  isDefault: boolean
}

export async function listPrinters(): Promise<PrinterInfo[]> {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return []
  const printers = await win.webContents.getPrintersAsync()
  // Electron's PrinterInfo shape varies by version; the default flag lives in
  // options on some platforms, so it is read defensively.
  return printers.map((p) => ({
    name: p.name,
    displayName: p.displayName || p.name,
    isDefault: Boolean((p as unknown as { isDefault?: boolean }).isDefault)
  }))
}

export interface PrintOptions {
  /** 'receipt' or 'label' — which saved printer to use. */
  target?: 'receipt' | 'label'
  widthMm: number
  /** Fixed paper height. Omit for a receipt: the roll is cut to the content. */
  heightMm?: number
  copies?: number
  /** Overrides the saved mode, so a diagnostic can try each one in turn. */
  pageMode?: PageMode
}

/**
 * Prints HTML straight to the configured printer, with no dialog.
 *
 * The page is rendered in a hidden window rather than the app's own window, so
 * printing never disturbs what the cashier is looking at, and the receipt is
 * laid out at true paper width instead of inheriting the screen's.
 */
/** How long to wait for the spooler before giving up. */
const PRINT_TIMEOUT_MS = 20_000

/**
 * Prints by rasterising the receipt and speaking ESC/POS to the printer.
 *
 * The head starts burning at its own first printable dot, so a raster needs no
 * left offset and cannot clip an edge: the calibration the driver route needs
 * simply does not apply here. The picture sent is the one the preview showed,
 * which is a stronger guarantee than laying the receipt out twice.
 */
async function printRaster(
  win: BrowserWindow,
  deviceName: string,
  opts: PrintOptions
): Promise<void> {
  const dots = dotsForPaper(opts.widthMm)
  const mm = printableMm(dots)
  const cssWidth = Math.round((mm / 25.4) * 96)
  /** One screenful at a time: a window cannot be made taller than the screen. */
  const VIEWPORT = 800

  const totalCss = (await win.webContents.executeJavaScript(`
    (() => {
      const s = document.createElement('style')
      s.textContent =
        'html,body{width:${mm}mm;margin:0;padding:0;background:#fff;overflow:hidden}' +
        // A scrollbar is part of the picture once captured, and steals the width
        // it occupies from the right of every line.
        '::-webkit-scrollbar{width:0;height:0;display:none}' +
        '.receipt{width:${mm}mm !important;margin:0 !important}'
      document.head.appendChild(s)
      const el = document.body.firstElementChild || document.body
      return Math.ceil(el.getBoundingClientRect().height)
    })()
  `)) as number

  win.setContentSize(cssWidth, Math.min(Math.max(totalCss, 20), VIEWPORT))
  // A beat for the relayout to paint before the frame is grabbed.
  await new Promise((r) => setTimeout(r, 150))

  const scale = dots / cssWidth
  const totalRows = Math.round(totalCss * scale)
  const bands: Buffer[] = []
  let emitted = 0

  for (let offset = 0; offset < totalCss && emitted < totalRows; offset += VIEWPORT) {
    // Scrolling to the very bottom stops short, so the last screenful overlaps
    // the one before it. Asking where it actually landed says how much of this
    // capture is new and how much to skip.
    const landed = (await win.webContents.executeJavaScript(
      `(() => { document.documentElement.style.overflow = 'visible'
                window.scrollTo(0, ${offset})
                document.documentElement.style.overflow = 'hidden'
                return Math.round(window.scrollY) })()`
    )) as number
    await new Promise((r) => setTimeout(r, 90))

    // Captured at whatever the display's scale is, then resized to the head's
    // dot grid. Supersampling that way keeps small type legible at 203 dpi.
    const image = (await win.webContents.capturePage()).resize({ width: dots })
    const bitmap = image.toBitmap()
    const captured = Math.floor(bitmap.length / 4 / dots)
    if (captured < 1) throw new Error('The receipt could not be prepared for this printer.')

    const skip = Math.min(Math.max(Math.round((offset - landed) * scale), 0), captured)
    const want = Math.min(captured - skip, totalRows - emitted)
    if (want < 1) break

    bands.push(rasterBands(bitmap, dots, captured, dots, skip, want))
    emitted += want
  }

  if (emitted < 1) throw new Error('The receipt came out empty. Try another page setting.')

  console.log(`[print] escpos · ${dots}×${emitted} dots → ${deviceName || 'usb'}`)
  await sendRaw(deviceName, Buffer.concat([INIT, ...bands, FEED_AND_CUT]))
}

export async function printHtml(html: string, opts: PrintOptions): Promise<void> {
  const deviceName =
    (opts.target === 'label' ? getSetting('label_printer') : getSetting('receipt_printer')) ?? ''

  const mode = resolvePageMode(opts, deviceName, getSetting)

  // ESC/POS on a Mac goes straight to the USB endpoint, because macOS has no
  // driver for these printers and no raw queue to install one into. There is
  // nothing for the spooler to list, so asking it is the wrong question.
  const viaSpooler = mode !== 'escpos' || process.platform === 'win32'

  // Fail fast and say why. Electron's print callback simply never fires when
  // there is nothing to print to, which left the button spinning for ever.
  if (viaSpooler) {
    const printers = await listPrinters()
    if (printers.length === 0) {
      throw new Error('No printer is connected to this computer. Connect one and try again.')
    }
    if (deviceName && !printers.some((p) => p.name === deviceName)) {
      throw new Error(
        `The saved printer "${deviceName}" is not available. Pick another one under Settings → Printer.`
      )
    }
  }

  const win = new BrowserWindow({
    show: false,
    // JavaScript stays on: the paper length is measured inside this window
    // before printing, and executeJavaScript never resolves without it — which
    // left the Print button spinning for ever. The document is our own
    // generated HTML from a data: URL and contains no scripts.
    webPreferences: { offscreen: false, javascript: true, sandbox: true }
  })

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

    if (mode === 'escpos') {
      await printRaster(win, deviceName, opts)
      return
    }

    // A roll has no page height — it feeds until the cut. Asking for a fixed
    // 200 mm page made the printer spit out 200 mm for a four-line receipt, so
    // the real content height is measured and used instead.
    let heightMm = opts.heightMm
    if (heightMm === undefined) {
      const px = (await win.webContents.executeJavaScript(
        'Math.ceil(document.documentElement.getBoundingClientRect().height)'
      )) as number
      // CSS pixels are 96 to the inch. A few millimetres are added for the cut.
      heightMm = Math.max(Math.ceil((px * 25.4) / 96) + 6, 25)
      console.log(`[print] content ${px}px → ${heightMm}mm of paper`)
    }

    await new Promise<void>((resolve, reject) => {
      // The callback is not guaranteed to fire — a printer that is switched
      // off, out of paper or gone from the network can leave it pending — so
      // the wait is bounded and the user gets an answer either way.
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        reject(
          new Error(
            'The printer did not respond. Check it is switched on, has paper, and is connected.'
          )
        )
      }, PRINT_TIMEOUT_MS)

      const finish = (err?: Error): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (err) reject(err)
        else resolve()
      }

      try {
        // Some thermal drivers only accept the paper sizes they were installed
        // with. Asked for anything else they feed a few millimetres, cut, and
        // print nothing — the job goes through, the paper is blank.
        const fixedLen = Number(getSetting('print_fixed_len_mm') ?? 200) || 200
        const pageFor: Record<Exclude<PageMode, 'escpos'>, Electron.WebContentsPrintOptions> = {
          measured: {
            margins: { marginType: 'none' },
            pageSize: { width: mm(opts.widthMm), height: mm(heightMm) }
          },
          fixed: {
            margins: { marginType: 'none' },
            pageSize: { width: mm(opts.widthMm), height: mm(fixedLen) }
          },
          // No page size at all: whatever the driver is set to is what we get.
          printer: { margins: { marginType: 'printableArea' } }
        }
        console.log(
          `[print] ${mode} · ${
            mode === 'printer' ? "driver's own paper" : `${opts.widthMm}×${mode === 'fixed' ? fixedLen : heightMm}mm`
          } → ${deviceName || 'system default printer'}`
        )

        win.webContents.print(
          {
            silent: true,
            printBackground: true,
            // An empty deviceName lets the OS use its default printer, which is
            // the sane fallback before anyone has been into Settings.
            ...(deviceName ? { deviceName } : {}),
            copies: opts.copies ?? 1,
            ...pageFor[mode as Exclude<PageMode, 'escpos'>]
          },
          (success, failureReason) => {
            finish(success ? undefined : new Error(failureReason || 'The printer refused the job.'))
          }
        )
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)))
      }
    })
  } finally {
    // Give the spooler a moment to take the job before the window goes away.
    // This runs on failure too, so a hidden window is never left behind.
    setTimeout(() => {
      if (!win.isDestroyed()) win.destroy()
    }, 3000)
  }
}
