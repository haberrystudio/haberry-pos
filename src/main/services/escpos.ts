/**
 * Turns a rendered receipt into ESC/POS, the language thermal printers speak
 * natively.
 *
 * Why this exists: some drivers refuse the custom page size the app asks for
 * and feed a blank strip instead. Spoken to directly the same printer prints
 * perfectly, because there is no driver left to have an opinion about paper.
 *
 * The receipt is sent as a picture rather than as ESC/POS text commands, so
 * what the shopkeeper approved in the preview is literally what burns onto the
 * paper. Laying the same receipt out twice, once in HTML and once in printer
 * commands, is how the two drift apart.
 */

/** Printable dots across the head. 576 on an 80 mm printer at 203 dpi. */
export const DOTS_80MM = 576
export const DOTS_58MM = 384

/**
 * Rows per raster command. The command can carry more, but cheap clones have
 * small input buffers and drop the tail of a long band.
 */
const BAND_ROWS = 128

/** Below this, a pixel is dark enough to burn. */
const THRESHOLD = 160

const ESC = 0x1b
const GS = 0x1d

/** Wakes the printer and clears any state left by the last job. */
export const INIT = Buffer.from([ESC, 0x40])

/** Feeds clear of the head, then cuts. This is the automatic cut. */
export const FEED_AND_CUT = Buffer.from([0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00])

/**
 * Packs a bitmap into ESC/POS raster commands.
 *
 * `pixels` is BGRA, as Electron's NativeImage.toBitmap() returns it. Anything
 * narrower or wider than the head is padded or cropped rather than resampled:
 * scaling small type is what makes a thermal receipt look furry.
 */
export function rasterize(
  pixels: Buffer,
  width: number,
  height: number,
  dots: number = DOTS_80MM
): Buffer {
  return Buffer.concat([INIT, rasterBands(pixels, width, height, dots), FEED_AND_CUT])
}

/**
 * The raster commands alone, with no init or cut.
 *
 * A long receipt is captured a screenful at a time, because a window cannot be
 * made taller than the screen and a capture only ever holds what is visible.
 * Each screenful is appended as its own set of bands, which is exactly how the
 * printer wants to receive it anyway.
 */
export function rasterBands(
  pixels: Buffer,
  width: number,
  height: number,
  dots: number = DOTS_80MM,
  fromRow = 0,
  rowCount: number = height - fromRow
): Buffer {
  const widthBytes = dots >> 3
  const parts: Buffer[] = []
  const end = Math.min(fromRow + rowCount, height)

  for (let top = fromRow; top < end; top += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, end - top)
    const data = Buffer.alloc(widthBytes * rows)

    for (let y = 0; y < rows; y++) {
      const rowStart = (top + y) * width * 4
      const outStart = y * widthBytes
      for (let x = 0; x < dots && x < width; x++) {
        const i = rowStart + x * 4
        // Rec. 601 luma. The receipt is black on white, so a hard threshold
        // keeps the text crisp where dithering would grey it out.
        const luma = pixels[i + 2] * 0.299 + pixels[i + 1] * 0.587 + pixels[i] * 0.114
        if (luma < THRESHOLD) data[outStart + (x >> 3)] |= 0x80 >> (x & 7)
      }
    }

    parts.push(
      Buffer.from([
        GS, 0x76, 0x30, 0x00,
        widthBytes & 0xff, widthBytes >> 8,
        rows & 0xff, rows >> 8
      ]),
      data
    )
  }

  return Buffer.concat(parts)
}

/** Dots across the head for a given roll width. */
export function dotsForPaper(paperMm: number): number {
  return paperMm <= 60 ? DOTS_58MM : DOTS_80MM
}

/** The millimetres those dots cover, which is what the page is laid out at. */
export function printableMm(dots: number): number {
  return dots === DOTS_58MM ? 48 : 72
}
