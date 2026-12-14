import { useEffect, useState, type JSX } from 'react'
import { Check, Pencil, Plus, Trash2, TriangleAlert, UserRound } from 'lucide-react'
import { Toolbar } from '../components/Toolbar'
import { api, type Employee } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'

type Form = { id?: number; name: string; phone: string; cnic: string; designation: string; salary: string }
const BLANK: Form = { name: '', phone: '', cnic: '', designation: '', salary: '' }

/** Staff records only. Advances and payroll are their own screens. */
export function Employees(): JSX.Element {
  const [rows, setRows] = useState<Employee[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<Form | null>(null)
  const [error, setError] = useState('')

  const reload = (): void => {
    api.employees(true).then(setRows).catch(() => setRows([]))
  }
  useEffect(reload, [])

  async function act(fn: () => Promise<unknown>): Promise<void> {
    try {
      setError('')
      await fn()
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const visible = rows.filter((r) => r.name.toLowerCase().includes(search.toLowerCase()))

  return (
    <div className="stack">
      <Toolbar search={search} onSearch={setSearch} placeholder="Search staff">
        <button type="button" className="btn btn-primary" onClick={() => setForm({ ...BLANK })}>
          <Plus size={20} strokeWidth={2.5} /> Add Employee
        </button>
      </Toolbar>

      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      <div className="card">
        <table className="dt">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Phone</th>
              <th className="num">Monthly Salary</th>
              <th className="num">Advance Due</th>
              <th>Status</th>
              <th style={{ width: 150 }} />
            </tr>
          </thead>
          <tbody>
            {visible.map((e) => (
              <tr key={e.id}>
                <td>
                  <span className="kpi-icon tone-slate" style={{ display: 'inline-grid', verticalAlign: -10, marginRight: 10 }}>
                    <UserRound size={16} />
                  </span>
                  <strong>{e.name}</strong>
                </td>
                <td>{e.designation ?? '—'}</td>
                <td>{e.phone ?? '—'}</td>
                <td className="num money-md">{formatMoney(e.salary_amount)}</td>
                <td className="num">
                  {e.outstanding_advance > 0 ? (
                    <span className="pill warn">{formatMoney(e.outstanding_advance)}</span>
                  ) : '—'}
                </td>
                <td>
                  <span className={`pill ${e.active ? 'ok' : 'bad'}`}>{e.active ? 'Active' : 'Suspended'}</span>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={`Edit ${e.name}`}
                      onClick={() =>
                        setForm({
                          id: e.id,
                          name: e.name,
                          phone: e.phone ?? '',
                          cnic: e.cnic ?? '',
                          designation: e.designation ?? '',
                          salary: (e.salary_amount / 100).toString()
                        })
                      }
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ minHeight: 40, padding: '0 12px', fontSize: 14 }}
                      onClick={() =>
                        act(() => (e.active ? api.deactivateEmployee(e.id) : api.reactivateEmployee(e.id)))
                      }
                    >
                      {e.active ? 'Suspend' : 'Restore'}
                    </button>
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={`Delete ${e.name}`}
                      onClick={() => {
                        if (!window.confirm(`Delete ${e.name} permanently?`)) return
                        void act(() => api.deleteEmployee(e.id))
                      }}
                    >
                      <Trash2 size={16} color="var(--red-600)" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 ? (
          <div className="empty"><UserRound size={36} strokeWidth={1.5} /><span>No staff added yet</span></div>
        ) : null}
      </div>

      {form ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 620 }}>
            <span className="title">{form.id ? 'Edit Employee' : 'Add Employee'}</span>
            <div className="field">
              <label htmlFor="en">Name</label>
              <input id="en" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </div>
            <div className="money-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field">
                <label htmlFor="ep">Phone</label>
                <input id="ep" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ec">CNIC</label>
                <input id="ec" className="mono" value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ed">Role</label>
                <input id="ed" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="Salesman" />
              </div>
              <div className="field">
                <label htmlFor="es">Monthly Salary</label>
                <input id="es" className="money" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} />
              </div>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button
                type="button"
                className="btn btn-confirm"
                disabled={!form.name.trim()}
                onClick={() =>
                  act(async () => {
                    await api.saveEmployee({
                      id: form.id,
                      name: form.name,
                      phone: form.phone,
                      cnic: form.cnic,
                      designation: form.designation,
                      salary_amount: parseMoney(form.salary)
                    })
                    setForm(null)
                  })
                }
              >
                <Check size={20} strokeWidth={2.5} /> Save
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
