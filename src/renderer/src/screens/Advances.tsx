import { useEffect, useState, type JSX } from 'react'
import { Check, HandCoins, Plus, TriangleAlert } from 'lucide-react'
import { Toolbar } from '../components/Toolbar'
import { api, type AccountRow, type AdvanceRow, type Employee, type SessionUser } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'

/**
 * Advances are their own screen: they happen on any day, on the spot, and they
 * move cash out of the drawer. Payroll is a monthly review — different job,
 * different screen.
 */
export function Advances({ user }: { user: SessionUser }): JSX.Element {
  const [rows, setRows] = useState<AdvanceRow[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [employeeId, setEmployeeId] = useState<number | null>(null)
  const [accountId, setAccountId] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [kind, setKind] = useState<'onetime' | 'loan'>('onetime')
  const [months, setMonths] = useState('3')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const reload = (): void => {
    api.advances().then(setRows).catch(() => setRows([]))
    api.employees().then(setEmployees).catch(() => setEmployees([]))
  }
  useEffect(() => {
    reload()
    api.listAccounts().then((a) => {
      setAccounts(a)
      const cash = a.find((x) => x.is_default_cash === 1) ?? a[0]
      if (cash) setAccountId(cash.id)
    })
  }, [])

  const outstanding = rows.reduce((s, r) => s + r.outstanding, 0)
  const visible = rows.filter((r) => r.employee_name.toLowerCase().includes(search.toLowerCase()))

  async function give(): Promise<void> {
    try {
      setError('')
      if (!employeeId || !accountId) throw new Error('Pick an employee and an account')
      await api.giveAdvance(
        {
          employee_id: employeeId,
          amount: parseMoney(amount),
          kind,
          months: Number(months || 1),
          account_id: accountId,
          note: note.trim() || null
        },
        user.id
      )
      setOpen(false)
      setAmount('')
      setNote('')
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="stack">
      <div className="kpi-grid" style={{ marginBottom: 'var(--s-4)' }}>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-amber"><HandCoins size={18} /></span>
            <span className="kpi-label">Outstanding</span>
          </div>
          <span className="kpi-value">{formatMoney(outstanding)}</span>
          <span className="kpi-note">still to be recovered from salaries</span>
        </div>
      </div>

      <Toolbar search={search} onSearch={setSearch} placeholder="Search by employee">
        <button type="button" className="btn btn-primary" onClick={() => setOpen(true)} disabled={employees.length === 0}>
          <Plus size={20} strokeWidth={2.5} /> Give Advance
        </button>
      </Toolbar>

      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      <div className="card">
        <table className="dt">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Date</th>
              <th>Recovery</th>
              <th className="num">Amount</th>
              <th className="num">Per Month</th>
              <th className="num">Outstanding</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id}>
                <td><strong>{r.employee_name}</strong></td>
                <td>{new Date(r.taken_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</td>
                <td>
                  {r.kind === 'onetime' ? (
                    <span className="pill ok">Next salary</span>
                  ) : (
                    <span className="pill warn">{r.months} months</span>
                  )}
                </td>
                <td className="num">{formatMoney(r.amount)}</td>
                <td className="num">{formatMoney(r.per_month_amount)}</td>
                <td className="num money-md" style={{ color: r.outstanding > 0 ? 'var(--red-600)' : 'var(--green-600)' }}>
                  {r.outstanding > 0 ? formatMoney(r.outstanding) : 'Cleared'}
                </td>
                <td>{r.note ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 ? (
          <div className="empty"><HandCoins size={36} strokeWidth={1.5} /><span>No advances given yet</span></div>
        ) : null}
      </div>

      {open ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 560 }}>
            <span className="title">Give Advance</span>
            <span className="hint">
              Cash leaves the drawer now and shows in Expenses. It is deducted from salary automatically.
            </span>

            <div className="field">
              <label>Employee</label>
              <div className="chip-row">
                {employees.map((e) => (
                  <button key={e.id} type="button" className={`chip${employeeId === e.id ? ' on' : ''}`} onClick={() => setEmployeeId(e.id)}>
                    {e.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="aa">Amount</label>
              <input id="aa" className="money" style={{ fontSize: 26, height: 64 }} value={amount}
                     inputMode="decimal" onChange={(e) => setAmount(e.target.value)} />
            </div>

            <div className="field">
              <label>How it is recovered</label>
              <div className="chip-row">
                <button type="button" className={`chip${kind === 'onetime' ? ' on' : ''}`} onClick={() => setKind('onetime')}>
                  All from next salary
                </button>
                <button type="button" className={`chip${kind === 'loan' ? ' on' : ''}`} onClick={() => setKind('loan')}>
                  Spread over months
                </button>
              </div>
            </div>

            {kind === 'loan' ? (
              <div className="field">
                <label htmlFor="am">Number of months</label>
                <input id="am" className="money" style={{ width: 120 }} value={months}
                       onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))} />
              </div>
            ) : null}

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

            <div className="field">
              <label htmlFor="an">Note</label>
              <input id="an" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
            </div>

            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-confirm" disabled={parseMoney(amount) <= 0 || !employeeId} onClick={give}>
                <Check size={20} strokeWidth={2.5} /> Give Advance
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
