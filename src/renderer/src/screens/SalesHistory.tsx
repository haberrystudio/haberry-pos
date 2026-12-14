import { useEffect, useState, type JSX } from 'react'
import { ClipboardList, Printer, Receipt as ReceiptIcon } from 'lucide-react'
import { Toolbar } from '../components/Toolbar'
import { api, canSeeMoney, type HistoryRow, type InvoiceDetail, type SessionUser } from '../lib/api'
import { Receipt, type ReceiptData } from '../components/Receipt'
import { PrintPreview } from '../components/PrintPreview'
import { printElement } from '../lib/print'
import { formatMoney } from '../lib/money'

export function SalesHistory({ user }: { user: SessionUser }): JSX.Element {
  const owner = canSeeMoney(user)
  const [rows, setRows] = useState<HistoryRow[]>([])
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState<InvoiceDetail | null>(null)
  const [shop, setShop] = useState<{ name: string; address?: string | null; phone1?: string | null; receipt_footer?: string | null }>({ name: '' })
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)

  useEffect(() => {
    api.salesHistory(search).then(setRows).catch(() => setRows([]))
  }, [search])

  useEffect(() => {
    api.getBusiness().then((b) => { if (b) setShop(b) }).catch(() => undefined)
  }, [])

  return (
    <div className="stack">
      <Toolbar search={search} onSearch={setSearch} placeholder="Search bill number or customer" />

      <div className="card">
        <table className="dt">
          <thead>
            <tr>
              <th>Bill</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Cashier</th>
              <th className="num">Items</th>
              <th className="num">Total</th>
              {owner ? <th className="num">Profit</th> : null}
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={() => api.invoiceDetail(r.id).then(setDetail)} style={{ cursor: 'pointer' }}>
                <td><strong>#{r.no}</strong></td>
                <td>{new Date(r.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td>{r.customer_name ?? '—'}</td>
                <td>{r.cashier ?? '—'}</td>
                <td className="num">{r.items}</td>
                <td className="num money-md">{formatMoney(r.total)}</td>
                {owner ? (
                  <td className="num" style={{ color: r.profit < 0 ? 'var(--red-600)' : 'var(--green-600)' }}>
                    {formatMoney(r.profit)}
                  </td>
                ) : null}
                <td>
                  {r.status !== 'final' ? (
                    <span className="pill bad">Void</span>
                  ) : r.returned > 0 ? (
                    <span className="pill warn">Returned</span>
                  ) : (
                    <span className="pill ok">Paid</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <div className="empty"><ClipboardList size={36} strokeWidth={1.5} /><span>No sales yet</span></div>
        ) : null}
      </div>

      {detail?.invoice ? (
        <div className="scrim" role="dialog" aria-modal="true" onClick={() => setDetail(null)}>
          <div className="modal stack" style={{ width: 560 }} onClick={(e) => e.stopPropagation()}>
            <div className="card-head">
              <ReceiptIcon size={18} />
              <h2>Bill #{detail.invoice.no}</h2>
              <span className="grow" />
              <span className="sub">
                {new Date(detail.invoice.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            </div>
            <span className="label">
              {detail.invoice.customer_name ?? 'Walk-in customer'} · sold by {detail.invoice.cashier ?? '—'}
            </span>

            <table className="dt">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Qty</th>
                  <th className="num">Rate</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((it) => (
                  <tr key={it.id}>
                    <td>
                      {it.name_snapshot}
                      {it.returned_qty > 0 ? <span className="pill warn" style={{ marginLeft: 8 }}>{it.returned_qty} returned</span> : null}
                    </td>
                    <td className="num">{it.qty}</td>
                    <td className="num">{formatMoney(it.unit_price)}</td>
                    <td className="num">{formatMoney(it.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="total-row">
              <span className="title">TOTAL</span>
              <span className="money-lg">{formatMoney(detail.invoice.total)}</span>
            </div>
            {detail.payments.map((p, i) => (
              <div className="row" key={i} style={{ borderBottom: 'none', padding: '4px 0' }}>
                <span className="label" style={{ flex: 1 }}>{p.is_credit ? 'Credit' : p.account_name ?? 'Cash'}</span>
                <span className="money-md">{formatMoney(p.amount)}</span>
              </div>
            ))}

            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setDetail(null)}>Close</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const inv = detail.invoice!
                  setReceipt({
                    no: inv.no,
                    at: new Date(inv.at),
                    lines: detail.items.map((it) => ({
                      name: it.name_snapshot,
                      qty: it.qty,
                      unit_price: it.unit_price
                    })),
                    subtotal: inv.subtotal,
                    discount: inv.discount,
                    total: inv.total,
                    payments: detail.payments.map((p) => ({
                      name: p.is_credit ? 'On credit' : (p.account_name ?? 'Cash'),
                      amount: p.amount
                    })),
                    cashier: inv.cashier ?? '',
                    customer: inv.customer_name
                  })
                }}
              >
                <Printer size={18} /> Reprint
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {receipt ? (
        <>
          <Receipt data={receipt} shop={shop} />
          <PrintPreview
            title={`Bill #${receipt.no}`}
            onPrint={() => printElement('.print-area', { target: 'receipt' })}
            onClose={() => setReceipt(null)}
          >
            <Receipt data={receipt} shop={shop} inline />
          </PrintPreview>
        </>
      ) : null}
    </div>
  )
}
