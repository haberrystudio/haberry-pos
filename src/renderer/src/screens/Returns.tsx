import { useEffect, useState, type JSX } from 'react'
import { ArrowLeftRight, Check, Minus, Plus, RotateCcw, ScanLine, Trash2, TriangleAlert } from 'lucide-react'
import { api, type AccountRow, type InvoiceLookup, type Product, type SessionUser } from '../lib/api'
import { formatMoney } from '../lib/money'

interface SwapLine {
  key: string
  product_id: number
  name: string
  qty: number
  unit_price: number
}

/**
 * Returns and exchanges. An exchange is the same screen: take the old items
 * back, scan the new ones, and the screen states who owes whom.
 */
export function Returns({ user }: { user: SessionUser }): JSX.Element {
  const [billNo, setBillNo] = useState('')
  const [found, setFound] = useState<InvoiceLookup | null>(null)
  const [qty, setQty] = useState<Record<number, number>>({})
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [accountId, setAccountId] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [swapping, setSwapping] = useState(false)
  const [search, setSearch] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [swap, setSwap] = useState<SwapLine[]>([])
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ refunded: number; exchanged: number; difference: number } | null>(null)

  useEffect(() => {
    api.listAccounts().then((a) => {
      setAccounts(a)
      const cash = a.find((x) => x.is_default_cash === 1) ?? a[0]
      if (cash) setAccountId(cash.id)
    })
  }, [])

  useEffect(() => {
    if (!swapping) return
    api.products(search).then(setProducts).catch(() => setProducts([]))
  }, [search, swapping])

  async function find(): Promise<void> {
    try {
      setError('')
      const res = await api.findInvoice(billNo)
      if (!res.invoice) {
        setFound(null)
        setError('No bill found with that number')
        return
      }
      setFound(res)
      setQty({})
      setSwap([])
      setResult(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const items = found?.items ?? []
  const returnTotal = items.reduce((s, it) => s + (qty[it.id] ?? 0) * it.unit_price, 0)
  const swapTotal = swap.reduce((s, l) => s + l.qty * l.unit_price, 0)
  const difference = swapTotal - returnTotal

  function setAll(): void {
    setQty(Object.fromEntries(items.map((it) => [it.id, it.qty - it.returned_qty])))
  }

  async function submit(): Promise<void> {
    try {
      setError('')
      if (!accountId) throw new Error('Account chunein')
      const res = await api.recordReturn(
        {
          invoice_id: found!.invoice!.id,
          lines: Object.entries(qty)
            .filter(([, q]) => q > 0)
            .map(([id, q]) => ({ invoice_item_id: Number(id), qty: q })),
          account_id: accountId,
          reason: reason.trim() || null,
          exchange: swap.length
            ? swap.map((l) => ({
                product_id: l.product_id,
                name: l.name,
                qty: l.qty,
                unit_price: l.unit_price,
                original_price: l.unit_price,
                discount: 0
              }))
            : undefined
        },
        user.id
      )
      setResult(res)
      setFound(null)
      setBillNo('')
      setQty({})
      setSwap([])
      setSwapping(false)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="card stack">
        <span className="title">Return or Exchange</span>
        <span className="hint">Enter the bill number — printed at the top of the receipt.</span>
        <div style={{ display: 'flex', gap: 'var(--s-3)' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <ScanLine size={22} style={{ position: 'absolute', left: 14, top: 17, color: 'var(--blue-700)' }} />
            <input
              className="scan-input"
              style={{ paddingLeft: 46 }}
              value={billNo}
              placeholder="Bill number"
              autoFocus
              onChange={(e) => setBillNo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void find()
              }}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={find} disabled={!billNo.trim()}>
            Find
          </button>
        </div>
      </div>

      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      {found?.invoice ? (
        <div className="card stack">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)' }}>
            <span className="title" style={{ flex: 1 }}>
              Bill #{found.invoice.no}
              {found.invoice.customer_name ? ` · ${found.invoice.customer_name}` : ''}
            </span>
            <span className="label">
              {new Date(found.invoice.at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
            </span>
            <button type="button" className="btn btn-ghost" style={{ minHeight: 44 }} onClick={setAll}>
              Return All
            </button>
          </div>

          {items.map((it) => {
            const left = it.qty - it.returned_qty
            const chosen = qty[it.id] ?? 0
            return (
              <div className="row" key={it.id}>
                <span style={{ flex: 1 }}>
                  <span style={{ fontWeight: 600, display: 'block' }}>{it.name_snapshot}</span>
                  <span className="label">
                    {it.qty} sold {it.returned_qty > 0 ? `· ${it.returned_qty} already returned` : ''} ·{' '}
                    {formatMoney(it.unit_price)} ka
                  </span>
                </span>
                {left === 0 ? (
                  <span className="pill ok">Fully returned</span>
                ) : (
                  <>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => setQty((q) => ({ ...q, [it.id]: Math.max((q[it.id] ?? 0) - 1, 0) }))}
                      aria-label="Less"
                    >
                      <Minus size={18} />
                    </button>
                    <span className="money-md" style={{ minWidth: 40, textAlign: 'center' }}>{chosen}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => setQty((q) => ({ ...q, [it.id]: Math.min((q[it.id] ?? 0) + 1, left) }))}
                      aria-label="More"
                    >
                      <Plus size={18} />
                    </button>
                    <span className="label" style={{ width: 60, textAlign: 'right' }}>/ {left}</span>
                  </>
                )}
                <span className="money-md" style={{ width: 120, textAlign: 'right' }}>
                  {formatMoney(chosen * it.unit_price)}
                </span>
              </div>
            )
          })}

          <div className="field">
            <label htmlFor="rr">Reason</label>
            <input id="rr" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. faulty" />
          </div>

          {!swapping ? (
            <button type="button" className="link-btn" onClick={() => setSwapping(true)}>
              Exchange for something else?
            </button>
          ) : (
            <div className="card stack" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
              <span className="title">Exchange For</span>
              <input
                className="scan-input"
                value={search}
                placeholder="Scan barcode or type item name"
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="chip-row">
                {products.slice(0, 12).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="chip"
                    onClick={() =>
                      setSwap((l) => [
                        ...l,
                        { key: `${p.id}-${Date.now()}`, product_id: p.id, name: p.name, qty: 1, unit_price: p.sale_price }
                      ])
                    }
                  >
                    {p.name} · {formatMoney(p.sale_price)}
                  </button>
                ))}
              </div>
              {swap.map((l) => (
                <div className="row" key={l.key}>
                  <span style={{ flex: 1, fontWeight: 600 }}>{l.name}</span>
                  <span className="money-md">{l.qty} × {formatMoney(l.unit_price)}</span>
                  <button type="button" className="qty-btn" onClick={() => setSwap((s) => s.filter((x) => x.key !== l.key))} aria-label="Remove">
                    <Trash2 size={18} color="var(--red-600)" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="field">
            <label>Refund from / charge to</label>
            <div className="chip-row">
              {accounts.map((a) => (
                <button key={a.id} type="button" className={`chip${accountId === a.id ? ' on' : ''}`} onClick={() => setAccountId(a.id)}>
                  {a.name}
                </button>
              ))}
            </div>
          </div>

          <div className="total-row">
            <span className="title">
              {swap.length === 0
                ? 'CHANGE DUE'
                : difference > 0
                  ? 'COLLECT FROM CUSTOMER'
                  : difference < 0
                    ? 'REFUND TO CUSTOMER'
                    : 'EVEN'}
            </span>
            <span
              className="money-xl"
              style={{ color: swap.length && difference > 0 ? 'var(--green-600)' : 'var(--red-600)' }}
            >
              {formatMoney(Math.abs(swap.length === 0 ? returnTotal : difference))}
            </span>
          </div>

          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={() => setFound(null)}>Cancel</button>
            <button type="button" className="btn btn-confirm" disabled={returnTotal <= 0} onClick={submit}>
              {swap.length ? <ArrowLeftRight size={22} /> : <RotateCcw size={22} />}
              {swap.length ? ' Exchange' : ' Return Items'}
            </button>
          </div>
        </div>
      ) : null}

      {result ? (
        <div className="scrim" onClick={() => setResult(null)}>
          <div className="modal stack" style={{ width: 400, alignItems: 'center', textAlign: 'center' }}>
            <span className="tile-icon tone-green" style={{ width: 64, height: 64 }}>
              <Check size={34} strokeWidth={2.5} />
            </span>
            <span className="title">Done</span>
            <span className="label">
              {formatMoney(result.refunded)} returned
              {result.exchanged > 0 ? ` · ${formatMoney(result.exchanged)} issued in exchange` : ''}
            </span>
            <button type="button" className="btn btn-confirm" style={{ width: '100%' }} onClick={() => setResult(null)}>
              OK
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
