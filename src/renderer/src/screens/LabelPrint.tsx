import { useMemo, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import { Printer, TriangleAlert } from 'lucide-react'
import { CodeImage } from '../components/CodeImage'
import { printElement } from '../lib/print'
import { formatMoney } from '../lib/money'
import type { Product } from '../lib/api'

/** Roll stock for the label printer. One sticker feeds at a time. */
const SIZES = [
  { label: '50 × 25 mm', w: 50, h: 25 },
  { label: '38 × 25 mm', w: 38, h: 25 },
  { label: '40 × 30 mm', w: 40, h: 30 },
  { label: '75 × 50 mm', w: 75, h: 50 }
]

/** Shop name, barcode with its number, price — on roll stock. */
export function LabelPrint({
  product,
  shopName,
  onClose
}: {
  product: Product
  shopName: string
  onClose: () => void
}): JSX.Element {
  const [size, setSize] = useState(SIZES[0])
  const [copies, setCopies] = useState(1)
  const [showName, setShowName] = useState(true)
  const [showPrice, setShowPrice] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const code = useMemo(() => product.barcodes?.split(',')[0] ?? '', [product])

  const sticker = (key: number): JSX.Element => (
    <div className="label-sticker" key={key} style={{ width: `${size.w}mm`, height: `${size.h}mm` }}>
      <span className="ls-shop">{shopName}</span>
      {showName ? <span className="ls-name">{product.name}</span> : null}
      <CodeImage value={code} symbology="code128" widthMm={size.w} heightMm={size.h} />
      {showPrice ? <span className="ls-price">{formatMoney(product.sale_price)}</span> : null}
    </div>
  )

  return (
    <div className="scrim on-top" role="dialog" aria-modal="true">
      <div className="modal stack" style={{ width: 560 }}>
        <span className="title">Print Labels</span>
        <span className="label">
          {product.name} · <span className="mono">{code}</span>
        </span>

        <div className="field">
          <label>Label size</label>
          <div className="chip-row">
            {SIZES.map((s) => (
              <button
                key={s.label}
                type="button"
                className={`chip${size.label === s.label ? ' on' : ''}`}
                onClick={() => setSize(s)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <span className="hint">Roll stock, one sticker at a time.</span>
        </div>

        <div className="money-grid" style={{ gridTemplateColumns: '1fr 2fr' }}>
          <div className="field">
            <label htmlFor="cp">How many</label>
            <input
              id="cp"
              className="money"
              value={copies}
              inputMode="numeric"
              onChange={(e) => setCopies(Math.max(1, Math.min(500, Number(e.target.value.replace(/\D/g, '')) || 1)))}
            />
          </div>
          <div className="field">
            <label>Show on the label</label>
            <div className="chip-row">
              <button type="button" className={`chip${showName ? ' on' : ''}`} onClick={() => setShowName(!showName)}>
                Item name
              </button>
              <button type="button" className={`chip${showPrice ? ' on' : ''}`} onClick={() => setShowPrice(!showPrice)}>
                Price
              </button>
            </div>
          </div>
        </div>

        {/* The preview lives here, at true size, beside the settings that
            change it — not behind another dialog. */}
        <div className="field">
          <label>This is what prints</label>
          <div className="label-preview">{sticker(0)}</div>
        </div>

        {error ? (
          <div className="error-bar" role="alert">
            <TriangleAlert size={20} /> {error}
          </div>
        ) : null}

        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              try {
                setBusy(true)
                setError('')
                await printElement('.print-area', { target: 'label', widthMm: size.w, heightMm: size.h })
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <Printer size={20} strokeWidth={2.5} /> {busy ? 'Printing…' : `Print ${copies}`}
          </button>
        </div>
      </div>

      {/* Hidden copy that goes to the printer — same markup as the preview. */}
      {createPortal(
        <div className="print-area" aria-hidden="true">
          {Array.from({ length: copies }).map((_, i) => sticker(i))}
        </div>,
        document.body
      )}
    </div>
  )
}
