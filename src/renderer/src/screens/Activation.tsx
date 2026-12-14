import { useEffect, useState, type JSX } from 'react'
import { Check, Copy, KeyRound, Store, TriangleAlert } from 'lucide-react'
import { api, type LicenseStatus } from '../lib/api'

/**
 * Shown when the trial has run out. Everything the shop needs to get a key is
 * on this one screen — including the machine ID, because the first thing they
 * will be asked for is the number they cannot find.
 */
export function Activation({
  status,
  onActivated,
  onClose
}: {
  status?: LicenseStatus | null
  onActivated: (s: LicenseStatus) => void
  /** Given while the trial is still running, so this can be dismissed. */
  onClose?: () => void
}): JSX.Element {
  const licensed = status?.state === 'licensed'
  const trialing = status?.state === 'trial'
  const [machineId, setMachineId] = useState('')
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    api.machineId().then(setMachineId).catch(() => setMachineId('—'))
  }, [])

  async function activate(): Promise<void> {
    try {
      setError('')
      const status = await api.activateLicense(key)
      onActivated(status)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // As a dialog it takes the shared modal shell, so it gets the same sticky
  // action bar and height limits as every other dialog in the app.
  const card = (
        <div className={onClose ? 'modal stack' : 'card stack'} style={{ width: 640, gap: 'var(--s-4)', maxWidth: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)' }}>
            <span className="kpi-icon tone-amber" style={{ width: 44, height: 44 }}>
              <KeyRound size={22} />
            </span>
            <div>
              <h1 style={{ margin: 0, fontSize: 20 }}>
                {licensed ? 'Licence' : 'Activate Haberry POS'}
              </h1>
              <div className="sub">
                {licensed
                  ? `Licensed to ${status?.shop}${status?.expires ? ` until ${status.expires}` : ' — no expiry'}`
                  : trialing
                    ? `Trial — ${status?.daysLeft} ${status?.daysLeft === 1 ? 'day' : 'days'} left. Enter a product key to activate for good.`
                    : 'Your trial period has ended.'}
              </div>
            </div>
          </div>

          <div className="card" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
            <div className="kpi-label">Your Computer ID</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)', marginTop: 6 }}>
              <span className="mono" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '0.06em' }}>
                {machineId}
              </span>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: 40 }}
                onClick={() => {
                  navigator.clipboard.writeText(machineId).catch(() => undefined)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                }}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="sub" style={{ marginTop: 8 }}>
              Send this to your supplier and they will send back a product key.
            </div>
          </div>

          <div className="field">
            <label htmlFor="key">Product Key</label>
            <textarea
              id="key"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="HBR1...."
              rows={4}
              style={{
                width: '100%',
                padding: 'var(--s-3)',
                font: 'inherit',
                fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                fontSize: 13,
                lineHeight: 1.5,
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-control)',
                resize: 'vertical'
              }}
            />
            <span className="hint">Paste the whole key, including the HBR1 at the start.</span>
          </div>

          {error ? (
            <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div>
          ) : null}

          <div className="actions">
            {onClose ? (
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                {licensed ? 'Close' : 'Later'}
              </button>
            ) : null}
            <button type="button" className="btn btn-confirm" disabled={key.trim().length === 0} onClick={activate}>
              <Check size={20} strokeWidth={2.5} /> Activate
            </button>
          </div>

          <div className="sub" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Store size={14} />
            {licensed
              ? 'Entering a new key replaces the current licence.'
              : 'Your shop data is safe and untouched — nothing is lost either way.'}
          </div>
        </div>
  )

  // Blocking (trial over) fills the window; otherwise the caller wraps it.
  return onClose ? (
    card
  ) : (
    <div className="screen" style={{ background: 'var(--bg)' }}>
      <div className="page-body" style={{ display: 'grid', placeItems: 'center' }}>{card}</div>
    </div>
  )
}
