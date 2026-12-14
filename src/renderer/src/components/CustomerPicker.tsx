import { useEffect, useState, type JSX } from 'react'
import { Check, Plus, Search, UserRound, X } from 'lucide-react'
import { api, type Customer } from '../lib/api'
import { formatMoney } from '../lib/money'

export function CustomerPicker({
  onPick,
  onClose
}: {
  onPick: (c: Customer | null) => void
  onClose: () => void
}): JSX.Element {
  const [search, setSearch] = useState('')
  const [list, setList] = useState<Customer[]>([])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    api.customers(search).then(setList).catch(() => setList([]))
  }, [search])

  async function create(): Promise<void> {
    const id = await api.createCustomer({ name, phone })
    const c = await api.getCustomer(id)
    onPick(c)
  }

  return (
    <div className="scrim on-top" role="dialog" aria-modal="true">
      <div className="modal stack" style={{ width: 560 }}>
        <span className="title">Customer</span>

        {adding ? (
          <>
            <div className="field">
              <label htmlFor="cn">Name</label>
              <input id="cn" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="field">
              <label htmlFor="cp">Phone</label>
              <input id="cp" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Back</button>
              <button type="button" className="btn btn-confirm" disabled={!name.trim()} onClick={create}>
                <Check size={22} strokeWidth={2.5} /> Save
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ position: 'relative' }}>
              <Search size={20} style={{ position: 'absolute', left: 14, top: 18, color: 'var(--slate-500)' }} />
              <input
                className="scan-input"
                style={{ paddingLeft: 44, borderWidth: 1, borderColor: 'var(--border)' }}
                value={search}
                placeholder="Name ya number"
                autoFocus
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="stack" style={{ gap: 0, maxHeight: 320, overflowY: 'auto' }}>
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="row"
                  style={{ background: 'none', border: 'none', borderBottom: '1px solid var(--border)', textAlign: 'left', width: '100%' }}
                  onClick={() => onPick(c)}
                >
                  <span className="tile-icon" style={{ width: 44, height: 44 }}>
                    <UserRound size={22} />
                  </span>
                  <span style={{ flex: 1 }}>
                    <span style={{ fontWeight: 600, display: 'block' }}>{c.name}</span>
                    <span className="label">{c.phone ?? ''}</span>
                  </span>
                  {c.balance > 0 ? (
                    <span className="money-md" style={{ color: 'var(--red-600)' }}>{formatMoney(c.balance)}</span>
                  ) : null}
                </button>
              ))}
              {list.length === 0 ? <div className="label" style={{ padding: 'var(--s-4)' }}>No customers found</div> : null}
            </div>

            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => onPick(null)}>
                <X size={20} /> No customer
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setName(search)
                  setAdding(true)
                }}
              >
                <Plus size={22} strokeWidth={2.5} /> New Customer
              </button>
              <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
