import { useState, type JSX, type ReactNode } from 'react'
import { Printer, X } from 'lucide-react'
import { receiptOptions } from '../lib/receipt'

/**
 * Shows what is about to come out of the printer, at the real paper width,
 * before any paper moves. The copy on screen and the copy sent to the printer
 * are rendered from the same data, so what is approved is what prints.
 */
export function PrintPreview({
  title,
  widthMm,
  children,
  onPrint,
  onClose
}: {
  title: string
  /** Omit for a receipt: the shop's configured roll width is used, so the
      preview is the same width as the paper the job goes out on. */
  widthMm?: number
  children: ReactNode
  onPrint: () => Promise<void>
  onClose: () => void
}): JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const paperMm = widthMm ?? receiptOptions().paperMm

  return (
    <div className="scrim on-top" role="dialog" aria-modal="true">
      <div className="modal stack" style={{ width: 'auto', maxWidth: '100%' }}>
        <div className="card-head" style={{ marginBottom: 0 }}>
          <Printer size={18} />
          <h2>{title}</h2>
          <span className="grow" />
          <span className="sub">{paperMm} mm paper</span>
        </div>

        <div className="paper-frame">
          <div className="paper" style={{ width: `${paperMm}mm` }}>{children}</div>
        </div>

        {error ? <div className="error-bar" role="alert">{error}</div> : null}

        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            <X size={18} /> Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              try {
                setBusy(true)
                setError('')
                // Bounded wait. If the layer below ever stops answering, the
                // dialog still recovers instead of trapping the cashier.
                await Promise.race([
                  onPrint(),
                  new Promise((_, rej) =>
                    setTimeout(() => rej(new Error('Printing is taking too long — check the printer and try again.')), 25000)
                  )
                ])
                onClose()
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <Printer size={20} strokeWidth={2.5} /> {busy ? 'Printing…' : 'Print'}
          </button>
        </div>
      </div>
    </div>
  )
}
