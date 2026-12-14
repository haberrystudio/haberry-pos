import { useEffect, useState, type JSX } from 'react'
import { Banknote, Building2, Check, Plus, Wallet } from 'lucide-react'
import { api, type AccountRow } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'

const KINDS = [
  { key: 'cash', label: 'Cash', icon: Banknote },
  { key: 'wallet', label: 'Wallet', icon: Wallet },
  { key: 'bank', label: 'Bank', icon: Building2 }
] as const

export function Accounts(): JSX.Element {
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'cash' | 'wallet' | 'bank'>('wallet')
  const [amount, setAmount] = useState('')

  const reload = (): void => {
    api.listAccounts().then(setAccounts).catch(() => setAccounts([]))
  }
  useEffect(reload, [])

  async function save(): Promise<void> {
    if (!name.trim()) return
    await api.createAccount({ name: name.trim(), kind, opening_balance: parseMoney(amount) })
    setName('')
    setAmount('')
    setAdding(false)
    reload()
  }

  return (
    <div className="stack-lg">
      <div className="card stack">
        <span className="title">Accounts</span>
        <span className="hint" style={{ color: 'var(--slate-500)', fontSize: 13 }}>
          Cash drawer aur har wallet yahan hai. Mobile load ka balance provider ke paas rehta hai — wo yahan
          nahi aata.
        </span>
        {accounts.map((a) => (
          <div className="row" key={a.id}>
            <span className="tile-icon" style={{ width: 44, height: 44 }}>
              {a.kind === 'cash' ? <Banknote size={22} /> : a.kind === 'bank' ? <Building2 size={22} /> : <Wallet size={22} />}
            </span>
            <span style={{ flex: 1, fontWeight: 600 }}>{a.name}</span>
            {a.is_default_cash === 1 ? <span className="badge-kind">Default cash</span> : null}
            <span className="badge-kind">{a.kind}</span>
            <span className="money-md">{formatMoney(a.current_balance)}</span>
          </div>
        ))}
      </div>

      {adding ? (
        <div className="card stack">
          <span className="title">Naya account</span>
          <div className="field">
            <label htmlFor="an">Name</label>
            <input id="an" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label>Kis tarah ka</label>
            <div style={{ display: 'flex', gap: 'var(--s-3)' }}>
              {KINDS.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  className={kind === key ? 'btn btn-primary' : 'btn btn-ghost'}
                  onClick={() => setKind(key)}
                >
                  <Icon size={20} strokeWidth={2} />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="ab">Current balance</label>
            <input
              id="ab"
              className="money"
              value={amount}
              placeholder="0"
              inputMode="decimal"
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-confirm" onClick={save} disabled={!name.trim()}>
              <Check size={22} strokeWidth={2.5} />
              Save
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}>
          <Plus size={22} strokeWidth={2.5} />
          Naya account
        </button>
      )}
    </div>
  )
}
