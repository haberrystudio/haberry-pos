import { useEffect, useState, type JSX } from 'react'
import { Check, Plus, TriangleAlert } from 'lucide-react'
import { api, type AccountRow, type ExpenseCategory, type ExpenseRow, type SessionUser } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'
import { AskDialog } from '../components/AskDialog'

export function Expenses({ user }: { user: SessionUser }): JSX.Element {
  const [cats, setCats] = useState<ExpenseCategory[]>([])
  const [rows, setRows] = useState<ExpenseRow[]>([])
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [catId, setCatId] = useState<number | null>(null)
  const [accountId, setAccountId] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [today, setToday] = useState({ expenses: 0, withdrawals: 0 })
  const [askCategory, setAskCategory] = useState(false)

  const reload = (): void => {
    api.expenses().then(setRows)
    api.todayExpenses().then(setToday)
  }

  useEffect(() => {
    api.expenseCategories().then((c) => {
      setCats(c)
      if (c[0]) setCatId(c[0].id)
    })
    api.listAccounts().then((a) => {
      setAccounts(a)
      const cash = a.find((x) => x.is_default_cash === 1) ?? a[0]
      if (cash) setAccountId(cash.id)
    })
    reload()
  }, [])

  async function save(): Promise<void> {
    try {
      setError('')
      if (!accountId) throw new Error('Account chunein')
      await api.recordExpense(
        { category_id: catId, amount: parseMoney(amount), account_id: accountId, note: note.trim() || null },
        user.id
      )
      setAmount('')
      setNote('')
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 900, margin: '0 auto' }}>
      {askCategory ? (
        <AskDialog
          title="New Expense Category"
          label="Category name"
          placeholder="Generator diesel"
          confirmText="Add"
          onCancel={() => setAskCategory(false)}
          onSubmit={async (name) => {
            const id = await api.createExpenseCategory(name)
            setCats(await api.expenseCategories())
            setCatId(id)
            setAskCategory(false)
          }}
        />
      ) : null}
      <div className="card stack">
        <span className="title">Record an Expense</span>

        <div className="field">
          <label>Category</label>
          <div className="chip-row">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip${catId === c.id ? ' on' : ''}`}
                style={c.is_owner_withdrawal === 1 ? { borderStyle: 'dashed' } : undefined}
                onClick={() => setCatId(c.id)}
              >
                {c.name}
              </button>
            ))}
            <button
              type="button"
              className="chip dashed"
              onClick={() => setAskCategory(true)}
            >
              <Plus size={16} /> New
            </button>
          </div>
          {cats.find((c) => c.id === catId)?.is_owner_withdrawal === 1 ? (
            <span className="hint">
              Not an expense — this is the owner's own money, so it is kept out of profit.
            </span>
          ) : null}
        </div>

        <div className="money-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="field">
            <label htmlFor="ea">Amount</label>
            <input id="ea" className="money" style={{ fontSize: 26, height: 64 }} value={amount} placeholder="0"
                   inputMode="decimal" onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="field">
            <label>Paid from</label>
            <div className="chip-row">
              {accounts.map((a) => (
                <button key={a.id} type="button" className={`chip${accountId === a.id ? ' on' : ''}`} onClick={() => setAccountId(a.id)}>
                  {a.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="field">
          <label htmlFor="en">Details</label>
          <input id="en" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. electricity bill" />
        </div>

        {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

        <div className="actions">
          <button type="button" className="btn btn-confirm" onClick={save} disabled={parseMoney(amount) <= 0}>
            <Check size={22} strokeWidth={2.5} /> Save
          </button>
        </div>
      </div>

      <div className="card stack" style={{ gap: 0 }}>
        <div className="row">
          <span style={{ flex: 1, fontWeight: 600 }}>Today's expenses</span>
          <span className="money-md" style={{ color: 'var(--red-600)' }}>{formatMoney(today.expenses)}</span>
        </div>
        {today.withdrawals > 0 ? (
          <div className="row">
            <span style={{ flex: 1 }} className="label">Owner's withdrawal (not an expense)</span>
            <span className="money-md">{formatMoney(today.withdrawals)}</span>
          </div>
        ) : null}
        {rows.map((r) => (
          <div className="row" key={r.id}>
            <span style={{ flex: 1 }}>
              <span style={{ fontWeight: 600, display: 'block' }}>{r.category_name ?? 'Other'}</span>
              <span className="label">{r.note ?? ''} · {r.account_name}</span>
            </span>
            <span className="money-md">{formatMoney(r.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
