import { useState, type JSX } from 'react'
import { Banknote, Check, Plus, Store, TriangleAlert, User, Wallet } from 'lucide-react'
import { formatMoney, parseMoney } from '../lib/money'
import { api } from '../lib/api'

interface DraftAccount {
  name: string
  kind: 'cash' | 'wallet' | 'bank'
  amount: string
  is_default_cash?: boolean
}

/**
 * First-run setup. The opening balances are typed exactly once in the life of
 * the shop; from then on the day close carries them forward.
 */
export function Setup({ onDone }: { onDone: () => void }): JSX.Element {
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')

  const [profile,setProfile] = useState('general')
  const [shopName, setShopName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')

  const [adminName, setAdminName] = useState('')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')

  const [accounts, setAccounts] = useState<DraftAccount[]>([
    { name: 'Cash Drawer', kind: 'cash', amount: '', is_default_cash: true },
    { name: 'UPI', kind: 'wallet', amount: '' },
    { name: 'Card', kind: 'wallet', amount: '' }
  ])

  const setAccount = (i: number, patch: Partial<DraftAccount>): void =>
    setAccounts((list) => list.map((a, idx) => (idx === i ? { ...a, ...patch } : a)))

  const canContinue =
    step === 0 ? shopName.trim().length > 0
      : step === 1 ? adminName.trim().length > 0 && pin.length === 4 && pin === pin2
      : accounts.some((a) => a.name.trim().length > 0)

  async function finish(): Promise<void> {
    try {
      await api.completeSetup({
        business: { name: shopName.trim(), phone1: phone.trim() || null, address: address.trim() || null },
        admin: { name: adminName.trim(), pin },
        accounts: accounts
          .filter((a) => a.name.trim())
          .map((a) => ({
            name: a.name.trim(),
            kind: a.kind,
            opening_balance: parseMoney(a.amount),
            is_default_cash: !!a.is_default_cash
          }))
      })
      localStorage.setItem('haberry.profile',profile)
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const total = accounts.reduce((sum, a) => sum + parseMoney(a.amount), 0)

  return (
    <div className="screen">
      <div className="topbar">
        <Store size={24} strokeWidth={2} />
        <h1>Setup</h1>
      </div>

      <div className="body">
        <div className="body-narrow stack-lg">
          <div className="steps" aria-label={`Step ${step + 1} of 3`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={`step-dot${i <= step ? ' done' : ''}`} />
            ))}
          </div>

          {step === 0 && (
            <div className="card stack">
              <span className="title">Shop Details</span>
              <div className="field">
                <label htmlFor="profile">Shop type</label>
                <select id="profile" value={profile} onChange={e=>setProfile(e.target.value)}>
                  <option value="general">General retail</option>
                  <option value="grocery">Grocery - packaged goods</option>
                  <option value="fashion">Clothing and footwear</option>
                  <option value="hardware">Hardware and supplies</option>
                  <option value="mobile">Mobile phones and accessories</option>
                </select>
                <label htmlFor="shop">Shop Name</label>
                <input id="shop" value={shopName} onChange={(e) => setShopName(e.target.value)} autoFocus />
                <span className="hint">This prints on every bill.</span>
              </div>
              <div className="field">
                <label htmlFor="phone">Phone</label>
                <input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
              </div>
              <div className="field">
                <label htmlFor="addr">Address</label>
                <input id="addr" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="card stack">
              <span className="title">Owner Account</span>
              <div className="field">
                <label htmlFor="admin">Your Name</label>
                <input id="admin" value={adminName} onChange={(e) => setAdminName(e.target.value)} autoFocus />
              </div>
              <div className="field">
                <label htmlFor="pin">4-Digit PIN</label>
                <input
                  id="pin"
                  className="money"
                  value={pin}
                  maxLength={4}
                  inputMode="numeric"
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                />
              </div>
              <div className="field">
                <label htmlFor="pin2">Confirm PIN</label>
                <input
                  id="pin2"
                  className="money"
                  value={pin2}
                  maxLength={4}
                  inputMode="numeric"
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
                />
                {pin2.length === 4 && pin !== pin2 ? (
                  <span className="hint" style={{ color: 'var(--red-600)' }}>
                    The two PINs do not match.
                  </span>
                ) : null}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="card stack">
              <span className="title">Opening Balances</span>
              <span className="hint">
                Enter opening balances once. Sales and payments update them automatically.
              </span>

              {accounts.map((a, i) => (
                <div key={i} className="row">
                  <span className="tile-icon" style={{ width: 44, height: 44 }}>
                    {a.kind === 'cash' ? <Banknote size={22} /> : <Wallet size={22} />}
                  </span>
                  <input
                    style={{ flex: 1, minHeight: 'var(--tap)', padding: '0 var(--s-4)', fontSize: 17, border: '1px solid var(--border)', borderRadius: 'var(--r-control)' }}
                    value={a.name}
                    onChange={(e) => setAccount(i, { name: e.target.value })}
                    aria-label="Account name"
                  />
                  <div className="field" style={{ width: 200 }}>
                    <input
                      className="money"
                      value={a.amount}
                      placeholder="0"
                      inputMode="decimal"
                      onChange={(e) => setAccount(i, { amount: e.target.value })}
                      aria-label={`${a.name} opening balance`}
                    />
                  </div>
                </div>
              ))}

              <button
                type="button"
                className="btn btn-ghost"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setAccounts((l) => [...l, { name: '', kind: 'wallet', amount: '' }])}
              >
                <Plus size={20} strokeWidth={2} />
                Add Account
              </button>

              <div className="row" style={{ borderTop: '2px solid var(--border)', paddingTop: 'var(--s-4)' }}>
                <span className="label" style={{ flex: 1 }}>TOTAL</span>
                <span className="money-lg">{formatMoney(total)}</span>
              </div>
            </div>
          )}

          {error ? (
            <div className="error-bar" role="alert">
              <TriangleAlert size={20} strokeWidth={2} />
              {error}
            </div>
          ) : null}

          <div className="actions">
            {step > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => setStep((s) => s - 1)}>
                Back
              </button>
            )}
            {step < 2 ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canContinue}
                onClick={() => setStep((s) => s + 1)}
              >
                Next
              </button>
            ) : (
              <button type="button" className="btn btn-confirm" disabled={!canContinue} onClick={finish}>
                <Check size={22} strokeWidth={2.5} />
                Start
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
