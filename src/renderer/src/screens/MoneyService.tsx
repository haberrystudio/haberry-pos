import { useEffect, useMemo, useState, type JSX } from 'react'
import { ArrowDownLeft, ArrowUpRight, Check, Smartphone, Send, Receipt, TriangleAlert } from 'lucide-react'
import { api, type AccountRow, type SessionUser } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'

type Kind = 'cashout' | 'sendmoney' | 'billpay' | 'load'
type Settlement = 'wallet' | 'cash' | 'deducted'

const KINDS: { key: Kind; label: string; icon: typeof ArrowDownLeft }[] = [
  { key: 'cashout', label: 'Cash Out', icon: ArrowDownLeft },
  { key: 'sendmoney', label: 'Send Money', icon: Send },
  { key: 'load', label: 'Load', icon: Smartphone },
  { key: 'billpay', label: 'Bill', icon: Receipt }
]

/**
 * What the cashier must take and what they must give, in two lines. No
 * arithmetic at the counter — the screen states it plainly.
 */
function instructions(kind: Kind, principal: number, fee: number, s: Settlement): { take: string; give: string } {
  if (kind === 'load') {
    return { take: `${formatMoney(principal + fee)} cash`, give: `${formatMoney(principal)} ka load` }
  }
  if (kind === 'cashout') {
    if (s === 'wallet') return { take: `${formatMoney(principal + fee)} transfer`, give: `${formatMoney(principal)} cash` }
    if (s === 'cash')
      return { take: `${formatMoney(principal)} transfer + ${formatMoney(fee)} cash`, give: `${formatMoney(principal)} cash` }
    return { take: `${formatMoney(principal)} transfer`, give: `${formatMoney(principal - fee)} cash` }
  }
  if (s === 'cash') return { take: `${formatMoney(principal + fee)} cash`, give: `${formatMoney(principal)} bhejein` }
  return { take: `${formatMoney(principal)} cash`, give: `${formatMoney(principal - fee)} bhejein` }
}

export function MoneyService({ user, onDone }: { user: SessionUser; onDone: () => void }): JSX.Element {
  const [kind, setKind] = useState<Kind>('cashout')
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [networks, setNetworks] = useState<{ id: number; name: string }[]>([])
  const [walletId, setWalletId] = useState<number | null>(null)
  const [networkId, setNetworkId] = useState<number | null>(null)
  const [amountText, setAmountText] = useState('')
  const [feeText, setFeeText] = useState('')
  const [feeAuto, setFeeAuto] = useState(0)
  const [settlement, setSettlement] = useState<Settlement>('wallet')
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    api.listAccounts().then((list) => {
      setAccounts(list)
      const w = list.find((a) => a.kind === 'wallet')
      if (w) setWalletId(w.id)
    })
    api.networks().then((n) => {
      setNetworks(n)
      if (n[0]) setNetworkId(n[0].id)
    })
  }, [])

  const principal = parseMoney(amountText)
  const cashAccount = accounts.find((a) => a.is_default_cash === 1) ?? accounts.find((a) => a.kind === 'cash')
  const wallets = accounts.filter((a) => a.kind === 'wallet' || a.kind === 'bank')

  // The rate table does the arithmetic; the cashier can still overrule it.
  useEffect(() => {
    if (principal <= 0) {
      setFeeAuto(0)
      return
    }
    api
      .fee(kind === 'load' ? null : walletId, kind, principal)
      .then((f) => {
        setFeeAuto(f)
        setFeeText((f / 100).toString())
      })
      .catch(() => setFeeAuto(0))
  }, [principal, kind, walletId])

  const fee = parseMoney(feeText)
  const overridden = fee !== feeAuto
  const lines = useMemo(() => instructions(kind, principal, fee, settlement), [kind, principal, fee, settlement])

  async function confirm(): Promise<void> {
    try {
      setError('')
      if (!cashAccount) throw new Error('Cash account nahi mila')
      await api.recordService(
        {
          kind,
          account_id: kind === 'load' ? null : walletId,
          network_id: kind === 'load' ? networkId : null,
          cash_account_id: cashAccount.id,
          principal,
          fee_charged: fee,
          fee_overridden: overridden,
          fee_settlement: kind === 'load' ? 'cash' : settlement,
          reference: reference.trim() || null
        },
        user.id
      )
      setDone(true)
      setAmountText('')
      setFeeText('')
      setReference('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 720, margin: '0 auto' }}>
      <div className="chip-row">
        {KINDS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            className={`btn ${kind === key ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setKind(key)
              setSettlement(key === 'sendmoney' || key === 'billpay' ? 'cash' : 'wallet')
            }}
          >
            <Icon size={20} /> {label}
          </button>
        ))}
      </div>

      <div className="card stack">
        {kind === 'load' ? (
          <div className="field">
            <label>Network</label>
            <div className="chip-row">
              {networks.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={`chip${networkId === n.id ? ' on' : ''}`}
                  onClick={() => setNetworkId(n.id)}
                >
                  {n.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="field">
            <label>From wallet</label>
            <div className="chip-row">
              {wallets.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`chip${walletId === w.id ? ' on' : ''}`}
                  onClick={() => setWalletId(w.id)}
                >
                  {w.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="money-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="field">
            <label htmlFor="amt">Amount</label>
            <input
              id="amt"
              className="money"
              style={{ fontSize: 28, height: 68 }}
              value={amountText}
              placeholder="0"
              inputMode="decimal"
              autoFocus
              onChange={(e) => setAmountText(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="fee">Commission</label>
            <input
              id="fee"
              className="money"
              style={{ fontSize: 28, height: 68, borderColor: overridden ? 'var(--amber-500)' : undefined }}
              value={feeText}
              placeholder="0"
              inputMode="decimal"
              onChange={(e) => setFeeText(e.target.value)}
            />
            <span className="hint">
              {overridden ? `From the rate table ${formatMoney(feeAuto)} banta hai` : 'From the rate table'}
            </span>
          </div>
        </div>

        {kind !== 'load' ? (
          <div className="field">
            <label>Commission taken as</label>
            <div className="chip-row">
              <button type="button" className={`chip${settlement === 'wallet' ? ' on' : ''}`} onClick={() => setSettlement('wallet')}>
                In wallet
              </button>
              <button type="button" className={`chip${settlement === 'cash' ? ' on' : ''}`} onClick={() => setSettlement('cash')}>
                In cash
              </button>
              <button type="button" className={`chip${settlement === 'deducted' ? ' on' : ''}`} onClick={() => setSettlement('deducted')}>
                Deducted
              </button>
            </div>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="ref">Reference / TID</label>
          <input id="ref" className="mono" value={reference} onChange={(e) => setReference(e.target.value)}
                 placeholder="From the agent app — useful later" />
        </div>
      </div>

      {principal > 0 ? (
        <div className="card stack instruction">
          <div className="ins-row">
            <span className="ins-icon in"><ArrowDownLeft size={26} strokeWidth={2.5} /></span>
            <span className="label">TAKE</span>
            <span className="money-lg">{lines.take}</span>
          </div>
          <div className="ins-row">
            <span className="ins-icon out"><ArrowUpRight size={26} strokeWidth={2.5} /></span>
            <span className="label">GIVE</span>
            <span className="money-lg">{lines.give}</span>
          </div>
          <div className="row" style={{ borderTop: '1px solid var(--border)' }}>
            <span className="label" style={{ flex: 1 }}>You earn</span>
            <span className="money-md" style={{ color: 'var(--green-600)' }}>{formatMoney(fee)}</span>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div>
      ) : null}

      <div className="actions">
        <button type="button" className="btn btn-ghost" onClick={onDone}>Close</button>
        <button type="button" className="btn btn-confirm" disabled={principal <= 0} onClick={confirm}>
          <Check size={22} strokeWidth={2.5} /> Done
        </button>
      </div>

      {done ? (
        <div className="scrim" onClick={() => setDone(false)}>
          <div className="modal stack" style={{ width: 360, alignItems: 'center', textAlign: 'center' }}>
            <span className="tile-icon" style={{ background: 'var(--green-50)', color: 'var(--green-600)', width: 64, height: 64 }}>
              <Check size={34} strokeWidth={2.5} />
            </span>
            <span className="title">Done</span>
            <button type="button" className="btn btn-confirm" style={{ width: '100%' }} onClick={() => setDone(false)}>
              Agla
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
