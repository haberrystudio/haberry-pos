import { useEffect, useState, type JSX } from 'react'
import { Check, Pencil, Plus, TriangleAlert, UserRound } from 'lucide-react'
import { Toolbar } from '../components/Toolbar'
import { api, type Customer } from '../lib/api'
import { formatMoney } from '../lib/money'

type Form = { id?: number; name: string; phone: string; cnic: string }

const RATING: Record<string, { label: string; tone: string }> = {
  ontime: { label: 'Pays on time', tone: 'ok' },
  slow: { label: 'Slow payer', tone: 'warn' },
  overdue: { label: 'Overdue', tone: 'bad' }
}

export function Customers(): JSX.Element {
  const [rows, setRows] = useState<Customer[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<Form | null>(null)
  const [error, setError] = useState('')

  const reload = (): void => {
    api.customers(search).then(setRows).catch(() => setRows([]))
  }
  useEffect(reload, [search])

  async function save(): Promise<void> {
    if (!form?.name.trim()) return
    try {
      setError('')
      if (form.id) await api.updateCustomer({ id: form.id, name: form.name, phone: form.phone, cnic: form.cnic })
      else await api.createCustomer({ name: form.name, phone: form.phone, cnic: form.cnic })
      setForm(null)
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const owing = rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0)

  return (
    <div className="stack">
      <Toolbar search={search} onSearch={setSearch} placeholder="Search by name or phone">
        <button type="button" className="btn btn-primary" onClick={() => setForm({ name: '', phone: '', cnic: '' })}>
          <Plus size={20} strokeWidth={2.5} /> Add Customer
        </button>
      </Toolbar>

      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      <div className="card">
        <div className="card-head">
          <h2>{rows.length} {rows.length === 1 ? 'customer' : 'customers'}</h2>
          <span className="grow" />
          {owing > 0 ? <span className="sub">{formatMoney(owing)} owed in total</span> : null}
        </div>
        <table className="dt">
          <thead>
            <tr>
              <th>Name</th>
              <th>Phone</th>
              <th>CNIC</th>
              <th>History</th>
              <th className="num">Balance</th>
              <th style={{ width: 56 }} />
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const r = RATING[c.rating] ?? RATING.ontime
              return (
                <tr key={c.id}>
                  <td>
                    <span className="kpi-icon tone-blue" style={{ display: 'inline-grid', verticalAlign: -10, marginRight: 10 }}>
                      <UserRound size={16} />
                    </span>
                    <strong>{c.name}</strong>
                  </td>
                  <td>{c.phone ?? '—'}</td>
                  <td className="mono" style={{ fontSize: 13 }}>{c.cnic ?? '—'}</td>
                  <td><span className={`pill ${r.tone}`}>{r.label}</span></td>
                  <td className="num money-md" style={{ color: c.balance > 0 ? 'var(--red-600)' : undefined }}>
                    {c.balance > 0 ? formatMoney(c.balance) : '—'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={`Edit ${c.name}`}
                      onClick={() => setForm({ id: c.id, name: c.name, phone: c.phone ?? '', cnic: c.cnic ?? '' })}
                    >
                      <Pencil size={16} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <div className="empty"><UserRound size={36} strokeWidth={1.5} /><span>No customers yet</span></div>
        ) : null}
      </div>

      {form ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 520 }}>
            <span className="title">{form.id ? 'Edit Customer' : 'Add Customer'}</span>
            <div className="field">
              <label htmlFor="cn">Name</label>
              <input id="cn" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </div>
            <div className="money-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label htmlFor="cp">Phone</label>
                <input id="cp" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" />
              </div>
              <div className="field">
                <label htmlFor="cc">CNIC</label>
                <input id="cc" className="mono" value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} />
              </div>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button type="button" className="btn btn-confirm" disabled={!form.name.trim()} onClick={save}>
                <Check size={20} strokeWidth={2.5} /> Save
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
