import { useEffect, useState, type JSX } from 'react'
import { Check, HandCoins, TriangleAlert, X } from 'lucide-react'
import { api, type AccountRow, type SessionUser } from '../lib/api'
import { parseMoney } from '../lib/money'
import { CustomerPicker } from './CustomerPicker'

const TODAY = (): string => new Date().toISOString().slice(0, 10)

const KINDS = [
  {
    k: 'lent_cash' as const,
    label: 'Lent cash',
    hint: 'Money handed over. It comes out of the drawer or wallet you choose, and is owed back.'
  },
  {
    k: 'lent_goods' as const,
    label: 'Lent an item',
    hint: 'Something handed over that is not shop stock — a charger off your own desk, a fan, a tool. Nothing leaves inventory; it is simply owed back.'
  },
  {
    k: 'legacy' as const,
    label: 'Old debt or plan',
    hint: 'A sale from before this software. Enter the real start date and what has already been paid, and it arrives part way through.'
  }
]

/**
 * One form for every debt a bill did not create.
 *
 * Lending and an old instalment plan are the same shape underneath — somebody
 * owes the shop, from a date, for a reason — so they are one dialog rather than
 * three screens that drift apart.
 */
export function ManualDebtDialog({
  user,
  onClose,
  onSaved,
  startOn = 'lent_cash'
}: {
  user: SessionUser
  onClose: () => void
  onSaved: () => void
  /** Opened from Installments, the old plan is the only thing being asked for. */
  startOn?: (typeof KINDS)[number]['k']
}): JSX.Element {
  const [kind, setKind] = useState<(typeof KINDS)[number]['k']>(startOn)
  const [customer, setCustomer] = useState<{ id: number; name: string } | null>(null)
  const [picking, setPicking] = useState(false)
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [interest, setInterest] = useState('')
  const [openedAt, setOpenedAt] = useState(TODAY())
  const [alreadyPaid, setAlreadyPaid] = useState('')
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [accountId, setAccountId] = useState<number | null>(null)
  const [onPlan, setOnPlan] = useState(false)
  const [months, setMonths] = useState('6')
  const [dueDay, setDueDay] = useState('5')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.listAccounts().then((a) => {
      setAccounts(a)
      const cash = a.find((x) => x.is_default_cash === 1) ?? a[0]
      if (cash) setAccountId(cash.id)
    })
  }, [])

  // An old plan is almost always part paid; a fresh loan almost never is.
  useEffect(() => {
    if (kind === 'legacy') setOnPlan(true)
  }, [kind])

  const chosen = KINDS.find((x) => x.k === kind)!
  const total = parseMoney(amount) + (kind === 'legacy' ? parseMoney(interest) : 0)
  const paid = parseMoney(alreadyPaid)
  const left = Math.max(total - paid, 0)

  async function save(): Promise<void> {
    if (!customer) return setError('Pick who owes it.')
    try {
      setBusy(true)
      setError('')
      await api.openManualDebt(
        {
          customer_id: customer.id,
          kind,
          note: note.trim(),
          principal: parseMoney(amount),
          markup: kind === 'legacy' ? parseMoney(interest) : 0,
          opened_at: openedAt,
          already_paid: paid,
          account_id: kind === 'lent_cash' ? accountId : null,
          plan: onPlan
            ? { months: Math.max(Number(months || 1), 1), due_day: Math.min(Math.max(Number(dueDay || 1), 1), 28), start_date: openedAt }
            : undefined
        },
        user.id
      )
      onSaved()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="scrim" role="dialog" aria-modal="true">
      <div className="modal stack" style={{ width: 620, maxHeight: '90vh', overflowY: 'auto' }}>
        <span className="title"><HandCoins size={20} style={{ verticalAlign: -3 }} /> Lend or Record an Old Debt</span>

        <div className="field">
          <label>What is this?</label>
          <div className="chip-row">
            {KINDS.map((x) => (
              <button
                key={x.k}
                type="button"
                className={`chip${kind === x.k ? ' on' : ''}`}
                onClick={() => setKind(x.k)}
              >
                {x.label}
              </button>
            ))}
          </div>
          <span className="hint">{chosen.hint}</span>
        </div>

        <div className="field">
          <label>Who owes it</label>
          <button type="button" className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => setPicking(true)}>
            {customer ? customer.name : 'Pick a customer'}
          </button>
        </div>

        <div className="field">
          <label htmlFor="md-note">What it is for</label>
          <input
            id="md-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={kind === 'lent_goods' ? 'Pedestal fan from the shop' : kind === 'legacy' ? 'Vivo Y17s sold in March' : 'Cash for his shop rent'}
          />
          <span className="hint">An amount with no reason is what nobody can settle an argument over later.</span>
        </div>

        <div className="money-grid" style={{ gridTemplateColumns: kind === 'legacy' ? '1fr 1fr 1fr' : '1fr 1fr' }}>
          <div className="field">
            <label htmlFor="md-amt">{kind === 'lent_goods' ? 'What it is worth' : 'Amount'}</label>
            <input id="md-amt" className="price-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          {kind === 'legacy' ? (
            <div className="field">
              <label htmlFor="md-int">Interest</label>
              <input id="md-int" className="price-input" inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} />
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="md-date">{kind === 'legacy' ? 'Date it started' : 'Date'}</label>
            <input
              id="md-date"
              type="date"
              value={openedAt}
              max={TODAY()}
              onChange={(e) => setOpenedAt(e.target.value)}
              style={{ height: 48, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)', font: 'inherit' }}
            />
          </div>
        </div>

        {kind === 'lent_cash' ? (
          <div className="field">
            <label>Money came out of</label>
            <div className="chip-row">
              {accounts.map((a) => (
                <button key={a.id} type="button" className={`chip${accountId === a.id ? ' on' : ''}`} onClick={() => setAccountId(a.id)}>
                  {a.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="md-paid">Already paid back</label>
          <input id="md-paid" className="price-input" inputMode="decimal" value={alreadyPaid} onChange={(e) => setAlreadyPaid(e.target.value)} />
          <span className="hint">
            What has come in before today, outside this software. It is written onto the debt, not
            into a drawer, because that cash never passed through these accounts.
          </span>
        </div>

        <div className="field">
          <label>Monthly instalments?</label>
          <div className="chip-row">
            <button type="button" className={`chip${onPlan ? ' on' : ''}`} onClick={() => setOnPlan(true)}>Yes</button>
            <button type="button" className={`chip${!onPlan ? ' on' : ''}`} onClick={() => setOnPlan(false)}>No, pay when they can</button>
          </div>
        </div>

        {onPlan ? (
          <div className="money-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="field">
              <label htmlFor="md-months">How many months</label>
              <input id="md-months" className="price-input" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="md-day">Due on day</label>
              <input id="md-day" className="price-input" inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
            </div>
          </div>
        ) : null}

        <div className="row" style={{ background: 'var(--surface-2)' }}>
          <span style={{ flex: 1, fontWeight: 600 }}>Still owed after this</span>
          <span className="money-lg">{(left / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</span>
        </div>

        {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}><X size={18} /> Cancel</button>
          <button
            type="button"
            className="btn btn-confirm"
            disabled={busy || !customer || !note.trim() || parseMoney(amount) <= 0}
            onClick={save}
          >
            <Check size={22} strokeWidth={2.5} /> {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {picking ? (
        <CustomerPicker
          onPick={(c) => {
            if (c) setCustomer({ id: c.id, name: c.name })
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </div>
  )
}
