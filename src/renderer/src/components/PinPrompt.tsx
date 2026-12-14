import { useEffect, useState, type JSX } from 'react'
import { ShieldAlert } from 'lucide-react'
import { NumPad } from './NumPad'
import { api } from '../lib/api'

/**
 * Asked for when a cashier prices a line below its floor. The owner walks over
 * and types their PIN — the cashier never has to log out.
 */
export function PinPrompt({
  reason,
  onOk,
  onCancel
}: {
  reason: string
  onOk: () => void
  onCancel: () => void
}): JSX.Element {
  const [pin, setPin] = useState('')
  const [bad, setBad] = useState(false)

  useEffect(() => {
    if (pin.length !== 4) return
    api.verifyAdminPin(pin).then((ok) => {
      if (ok) onOk()
      else {
        setBad(true)
        setPin('')
      }
    })
  }, [pin, onOk])

  return (
    <div className="scrim on-top" role="dialog" aria-modal="true">
      <div className="modal stack" style={{ alignItems: 'center', width: 400 }}>
        <span className="tile-icon" style={{ background: 'var(--amber-50)', color: 'var(--amber-500)' }}>
          <ShieldAlert size={26} strokeWidth={2} />
        </span>
        <span className="title" style={{ textAlign: 'center' }}>Owner PIN Required</span>
        <span className="label" style={{ textAlign: 'center' }}>{reason}</span>
        <div className="pin-dots">
          {Array.from({ length: 4 }).map((_, i) => (
            <span key={i} className={`pin-dot${i < pin.length ? ' filled' : ''}`} />
          ))}
        </div>
        {bad ? <span style={{ color: 'var(--red-600)', fontWeight: 500 }}>Wrong PIN</span> : null}
        <NumPad
          onDigit={(d) => setPin((p) => (p.length < 4 ? p + d : p))}
          onBackspace={() => setPin((p) => p.slice(0, -1))}
        />
        <button type="button" className="btn btn-ghost" style={{ width: '100%' }} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
