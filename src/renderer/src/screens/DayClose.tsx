import { useEffect, useState, type JSX } from 'react'
import { Banknote, Check, Eye, TriangleAlert, Wallet } from 'lucide-react'
import { api, type BusinessDay, type CloseLine, type SessionUser } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'

const NOTES = [5000, 1000, 500, 100, 50, 20, 10]
const COINS = [5, 2, 1]

export function DayClose({ user, onDone }: { user: SessionUser; onDone: () => void }): JSX.Element {
  const [day, setDay] = useState<BusinessDay | null>(null)
  const [sheet, setSheet] = useState<CloseLine[]>([])
  const [counted, setCounted] = useState<Record<number, string>>({})
  const [reasons, setReasons] = useState<Record<number, string>>({})
  const [denoms, setDenoms] = useState<Record<number, number>>({})
  const [denomFor, setDenomFor] = useState<number | null>(null)
  const [blind, setBlind] = useState(true)
  const [revealed, setRevealed] = useState<Record<number, boolean>>({})
  const [error, setError] = useState('')
  const [closed, setClosed] = useState(false)

  useEffect(() => {
    api.settings().then((s) => setBlind(s.blind_close !== 'false'))
    api.currentDay(user.id).then((d) => {
      setDay(d)
      api.daySheet(d.id).then(setSheet)
    })
  }, [user.id])

  const denomTotal = Object.entries(denoms).reduce((s, [note, n]) => s + Number(note) * 100 * n, 0)

  function applyDenoms(): void {
    if (denomFor === null) return
    setCounted((c) => ({ ...c, [denomFor]: (denomTotal / 100).toString() }))
    setRevealed((r) => ({ ...r, [denomFor]: true }))
    setDenomFor(null)
  }

  async function close(): Promise<void> {
    if (!day) return
    try {
      setError('')
      await api.closeDay(
        day.id,
        sheet.map((l) => ({
          account_id: l.account_id,
          counted: counted[l.account_id] !== undefined ? parseMoney(counted[l.account_id]) : l.expected,
          reason: reasons[l.account_id] ?? null,
          denominations:
            denomFor === null && l.kind === 'cash'
              ? Object.entries(denoms)
                  .filter(([, n]) => n > 0)
                  .map(([v, n]) => ({ note_value: Number(v), count: n }))
              : undefined
        })),
        user.id
      )
      setClosed(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="card stack">
        <span className="title">Close the Day — {day?.day ?? ''}</span>
        <span className="hint">
          What you count becomes tomorrow's opening balance. Any difference needs a reason.
        </span>

        {sheet.map((l) => {
          const has = counted[l.account_id] !== undefined && counted[l.account_id] !== ''
          const show = !blind || has || revealed[l.account_id]
          const value = has ? parseMoney(counted[l.account_id]) : null
          const variance = value === null ? 0 : value - l.expected
          return (
            <div key={l.account_id} className="stack" style={{ gap: 'var(--s-2)', paddingTop: 'var(--s-3)', borderTop: '1px solid var(--border)' }}>
              <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                <span className="tile-icon" style={{ width: 44, height: 44 }}>
                  {l.kind === 'cash' ? <Banknote size={22} /> : <Wallet size={22} />}
                </span>
                <span style={{ flex: 1, fontWeight: 600 }}>{l.name}</span>
                <span className="label" style={{ width: 190, textAlign: 'right' }}>
                  Opening {formatMoney(l.opening)} · In {formatMoney(l.total_in)} · Out {formatMoney(l.total_out)}
                </span>
              </div>
              <div className="row" style={{ borderBottom: 'none' }}>
                {l.kind === 'cash' ? (
                  <button type="button" className="btn btn-ghost" style={{ minHeight: 44 }} onClick={() => setDenomFor(l.account_id)}>
                    Count Notes
                  </button>
                ) : (
                  <span className="label" style={{ width: 120 }}>Read from app</span>
                )}
                <span style={{ flex: 1 }} />
                <span className="label">Counted</span>
                <input
                  className="price-input"
                  style={{ width: 150, height: 52, fontSize: 20 }}
                  value={counted[l.account_id] ?? ''}
                  placeholder="0"
                  inputMode="decimal"
                  onChange={(e) => setCounted((c) => ({ ...c, [l.account_id]: e.target.value }))}
                  aria-label={`${l.name} ginti`}
                />
                {show ? (
                  <span className="label" style={{ width: 150, textAlign: 'right' }}>
                    Expected {formatMoney(l.expected)}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ minHeight: 44, width: 150 }}
                    onClick={() => setRevealed((r) => ({ ...r, [l.account_id]: true }))}
                  >
                    <Eye size={18} /> Show
                  </button>
                )}
                <span
                  className="money-md"
                  style={{ width: 130, textAlign: 'right', color: variance === 0 ? 'var(--green-600)' : 'var(--red-600)' }}
                >
                  {value === null ? '—' : variance === 0 ? 'Matches' : formatMoney(variance)}
                </span>
              </div>
              {value !== null && variance !== 0 ? (
                <input
                  style={{ minHeight: 48, padding: '0 var(--s-3)', font: 'inherit', border: '1px solid var(--red-600)', borderRadius: 'var(--r-control)' }}
                  value={reasons[l.account_id] ?? ''}
                  placeholder="Why the difference?"
                  onChange={(e) => setReasons((r) => ({ ...r, [l.account_id]: e.target.value }))}
                  aria-label={`${l.name} farq ki wajah`}
                />
              ) : null}
            </div>
          )
        })}
      </div>

      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      <div className="actions">
        <button type="button" className="btn btn-ghost" onClick={onDone}>Later</button>
        <button type="button" className="btn btn-confirm" onClick={close} disabled={!day}>
          <Check size={22} strokeWidth={2.5} /> Close the Day
        </button>
      </div>

      {denomFor !== null ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 460 }}>
            <span className="title">Count Notes</span>
            {[...NOTES, ...COINS].map((n) => (
              <div className="row" key={n} style={{ padding: 'var(--s-2) 0' }}>
                <span className="money-md" style={{ width: 90 }}>{n}</span>
                <span className="label" style={{ flex: 1 }}>×</span>
                <input
                  className="price-input"
                  style={{ width: 90 }}
                  value={denoms[n] ?? ''}
                  placeholder="0"
                  inputMode="numeric"
                  onChange={(e) => setDenoms((d) => ({ ...d, [n]: Number(e.target.value.replace(/\D/g, '')) || 0 }))}
                  aria-label={`${n} rupay ke note`}
                />
                <span className="money-md" style={{ width: 120, textAlign: 'right' }}>
                  {formatMoney(n * 100 * (denoms[n] ?? 0))}
                </span>
              </div>
            ))}
            <div className="total-row">
              <span className="title">TOTAL</span>
              <span className="money-lg">{formatMoney(denomTotal)}</span>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setDenomFor(null)}>Cancel</button>
              <button type="button" className="btn btn-confirm" onClick={applyDenoms}>
                <Check size={22} strokeWidth={2.5} /> OK
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {closed ? (
        <div className="scrim">
          <div className="modal stack" style={{ width: 380, alignItems: 'center', textAlign: 'center' }}>
            <span className="tile-icon" style={{ background: 'var(--green-50)', color: 'var(--green-600)', width: 64, height: 64 }}>
              <Check size={34} strokeWidth={2.5} />
            </span>
            <span className="title">Day Closed</span>
            <span className="label">Tomorrow opens at these counted figures.</span>
            <button type="button" className="btn btn-confirm" style={{ width: '100%' }} onClick={onDone}>Home</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
