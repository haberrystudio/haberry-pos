import { useEffect, useRef, type JSX } from 'react'
import bwipjs from 'bwip-js/browser'

export type Symbology = 'code128' | 'qrcode'

/**
 * Renders a barcode locally. Nothing is fetched — this is an offline shop app,
 * and a code that fails to draw is a product that cannot be sold.
 */
export function CodeImage({
  value,
  symbology,
  widthMm,
  heightMm
}: {
  value: string
  symbology: Symbology
  widthMm: number
  heightMm: number
}): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !value) return
    try {
      bwipjs.toCanvas(canvas, {
        bcid: symbology,
        text: value,
        // Scale is in bwip-js units; 3 gives crisp bars at thermal density.
        scale: 3,
        height: symbology === 'qrcode' ? undefined : Math.max(heightMm * 0.45, 6),
        // The digits are drawn under the bars by the barcode itself.
        includetext: symbology === 'code128',
        textxalign: 'center',
        textsize: 8,
        paddingwidth: 0,
        paddingheight: 0
      })
    } catch (err) {
      console.error('[barcode] failed to render', value, err)
    }
  }, [value, symbology, heightMm])

  return (
    <canvas
      ref={ref}
      style={{
        maxWidth: `${widthMm - 4}mm`,
        maxHeight: `${symbology === 'qrcode' ? heightMm - 8 : heightMm * 0.55}mm`,
        objectFit: 'contain'
      }}
    />
  )
}
