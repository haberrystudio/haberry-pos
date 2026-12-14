import { useEffect, useState, type JSX } from 'react'
import {
  AlertTriangle, CalendarClock, Check, HandCoins, Phone, ReceiptText, TriangleAlert, UserRound
} from 'lucide-react'
import { api, type AccountRow, type CreditDetail, type Exposure, type Receivable, type SessionUser } from '../lib/api'
import { Receipt, type ReceiptData } from '../components/Receipt'
import { SchedulePrint, type ScheduleData } from '../components/SchedulePrint'
import { printElement } from '../lib/print'
import { PrintPreview } from '../components/PrintPreview'
import { PaymentReceipt, type PaymentReceiptData } from '../components/PaymentReceipt'
import { formatMoney, parseMoney } from '../lib/money'
import { AskDialog } from '../components/AskDialog'
import { ManualDebtDialog } from '../components/ManualDebtDialog'
import { canManageInventory } from '../lib/api'

/** The escalation ladder. Thresholds live in settings; these are the defaults. */
function stage(days: number): { label: string; tone: 'ok' | 'warn' | 'bad' } {
  if (days <= 0) return { label: 'On time', tone: 'ok' }
  if (days <= 15) return { label: `${days} din`, tone: 'ok' }
  if (days <= 45) return { label: `${days} din — send a reminder`, tone: 'warn' }
  if (days <= 90) return { label: `${days} din — call the guarantor`, tone: 'bad' }
  return { label: `${days} din — defaulter`, tone: 'bad' }
}

export function Credit({
  user,
  onlyScheduled = false
}: {
  user: SessionUser
  onlyScheduled?: boolean
}): JSX.Element {
  const [rows, setRows] = useState<Receivable[]>([])
  const [exposure, setExposure] = useState<Exposure | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [detail, setDetail] = useState<CreditDetail | null>(null)
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [error, setError] = useState('')
  const [lending, setLending] = useState(false)

  // Action forms
  const [payAmount, setPayAmount] = useState('')
  const [payAccount, setPayAccount] = useState<number | null>(null)
  const [months, setMonths] = useState('3')
  const [promiseDate, setPromiseDate] = useState('')
  const [followNote, setFollowNote] = useState('')
  const [askWriteOff, setAskWriteOff] = useState(false)
  const [shop, setShop] = useState<{ name: string; address?: string | null; phone1?: string | null; receipt_footer?: string | null }>({ name: '' })
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [schedule, setSchedule] = useState<ScheduleData | null>(null)
  const [slip, setSlip] = useState<PaymentReceiptData | null>(null)

  const reload = (): void => {
    api.receivables('open').then(setRows).catch(() => setRows([]))
    api.exposure().then(setExposure).catch(() => undefined)
  }
  useEffect(() => {
    reload()
    api.getBusiness().then((b) => { if (b) setShop(b) }).catch(() => undefined)
    api.listAccounts().then((a) => {
      setAccounts(a)
      const cash = a.find((x) => x.is_default_cash === 1) ?? a[0]
      if (cash) setPayAccount(cash.id)
    })
  }, [])

  useEffect(() => {
    if (openId === null) {
      setDetail(null)
      return
    }
    api.creditDetail(openId).then(setDetail)
  }, [openId])

  async function act(fn: () => Promise<unknown>): Promise<void> {
    try {
      setError('')
      await fn()
      reload()
      if (openId !== null) setDetail(await api.creditDetail(openId))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 1000, margin: '0 auto' }}>
      {exposure ? (
        <div className="stat-row">
          <div className="stat">
            <span className="label">Total Owed</span>
            <span className="money-lg">{formatMoney(exposure.total)}</span>
          </div>
          <div className="stat">
            <span className="label">Over 90 Days</span>
            <span className="money-lg" style={{ color: exposure.overdue90 > 0 ? 'var(--red-600)' : undefined }}>
              {formatMoney(exposure.overdue90)}
            </span>
          </div>
          <div className="stat">
            <span className="label">Written Off</span>
            <span className="money-lg">{formatMoney(exposure.written_off)}</span>
          </div>
        </div>
      ) : null}

      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      {lending ? (
        <ManualDebtDialog user={user} onClose={() => setLending(false)} onSaved={reload} />
      ) : null}

      <div className="card stack" style={{ gap: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)', paddingBottom: 'var(--s-3)' }}>
          <span className="title" style={{ flex: 1 }}>Outstanding Credit</span>
          {canManageInventory(user) ? (
            <button type="button" className="btn btn-primary" onClick={() => setLending(true)}>
              <HandCoins size={20} /> Lend / Old Debt
            </button>
          ) : null}
        </div>
        {rows.filter((r) => (onlyScheduled ? r.mode === 'scheduled' : true)).map((r) => {
          const st = stage(r.overdue_days)
          return (
            <button
              key={r.id}
              type="button"
              className="row"
              style={{ background: 'none', border: 'none', borderBottom: '1px solid var(--border)', width: '100%', textAlign: 'left' }}
              onClick={() => setOpenId(r.id)}
            >
              <span className="tile-icon" style={{ width: 44, height: 44 }}><UserRound size={22} /></span>
              <span style={{ flex: 1 }}>
                <span style={{ fontWeight: 600, display: 'block' }}>{r.customer_name}</span>
                {/* What the money went on — the first thing anyone asks. */}
                <span className="label" style={{ display: 'block', color: 'var(--navy-700)' }}>
                  {r.note ? r.note : r.items ? r.items : 'No details recorded'}
                </span>
                <span className="label">
                  {r.phone ?? ''} {r.given_by ? `· ${r.given_by} gave it` : ''}
                  {r.promises_broken > 0 ? ` · ${r.promises_broken} promises broken` : ''}
                  {r.reschedules > 0 ? ` · ${r.reschedules} times rescheduled` : ''}
                </span>
              </span>
              <span className={`pill ${st.tone}`}>{st.label}</span>
              {r.mode === 'scheduled' ? <span className="badge-kind">Plan</span> : null}
              <span className="money-md">{formatMoney(r.balance)}</span>
            </button>
          )
        })}
        {rows.length === 0 ? <div className="label" style={{ padding: 'var(--s-6)' }}>Nobody owes anything</div> : null}
      </div>

      {slip ? (
        <>
          <PaymentReceipt data={slip} shop={shop} />
          <PrintPreview
            title="Payment Receipt"
            onPrint={() => printElement('.print-area', { target: 'receipt' })}
            onClose={() => setSlip(null)}
          >
            <PaymentReceipt data={slip} shop={shop} inline />
          </PrintPreview>
        </>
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

      {schedule ? (
        <>
          <SchedulePrint data={schedule} shop={shop} />
          <PrintPreview
            title="Instalment Plan"
            onPrint={() => printElement('.print-area', { target: 'receipt' })}
            onClose={() => setSchedule(null)}
          >
            <SchedulePrint data={schedule} shop={shop} inline />
          </PrintPreview>
        </>
      ) : null}

      {askWriteOff && detail?.receivable ? (
        <AskDialog
          title="Write Off"
          label="Reason"
          hint="This stays in the history — it is recorded, not erased."
          placeholder="Moved away, not recoverable"
          confirmText="Write Off"
          onCancel={() => setAskWriteOff(false)}
          onSubmit={(reason) => {
            void act(async () => {
              await api.writeOffCredit({ receivable_id: detail.receivable!.id, reason }, user.id)
              setOpenId(null)
            })
            setAskWriteOff(false)
          }}
        />
      ) : null}

      {detail?.receivable ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 680 }}>
            <div className="total-row" style={{ borderTop: 'none', paddingTop: 0 }}>
              <span className="title">{detail.receivable.customer_name}</span>
              <span className="money-xl">{formatMoney(detail.receivable.balance)}</span>
            </div>
            {detail.receivable.items || detail.receivable.note ? (
              <div className="card" style={{ background: 'var(--surface-2)', boxShadow: 'none', padding: 'var(--s-4)' }}>
                <div className="kpi-label">What this is for</div>
                {detail.receivable.note ? (
                  <div style={{ fontWeight: 600, marginTop: 4 }}>{detail.receivable.note}</div>
                ) : null}
                {detail.receivable.items ? (
                  <div className="label" style={{ marginTop: 4 }}>{detail.receivable.items}</div>
                ) : null}
              </div>
            ) : null}
            <span className="label">
              {formatMoney(detail.receivable.total_due)} originally · {formatMoney(detail.receivable.paid_amount)} received
              {detail.receivable.given_by ? ` · ${detail.receivable.given_by} gave it` : ''}
            </span>

            <div className="field">
              <label>Payment Received</label>
              <div style={{ display: 'flex', gap: 'var(--s-3)' }}>
                <input
                  className="money"
                  style={{ flex: 1, height: 56, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-4)' }}
                  value={payAmount}
                  placeholder="0"
                  inputMode="decimal"
                  onChange={(e) => setPayAmount(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-confirm"
                  disabled={parseMoney(payAmount) <= 0 || !payAccount}
                  onClick={() =>
                    act(async () => {
                      const r = detail.receivable!
                      const paid = parseMoney(payAmount)
                      await api.payCredit({ receivable_id: r.id, amount: paid, account_id: payAccount! }, user.id)
                      const after = await api.creditDetail(r.id)
                      const nextDue = after.dues.find((d) => d.status !== 'paid')
                      setSlip({
                        customer: r.customer_name,
                        phone: r.phone,
                        what: r.note ?? r.items,
                        total: r.total_due,
                        paidBefore: r.paid_amount,
                        amount: paid,
                        remaining: Math.max(r.balance - paid, 0),
                        nextDue: nextDue ? { date: nextDue.due_date, amount: nextDue.amount - nextDue.paid_amount } : null,
                        at: new Date(),
                        takenBy: user.name
                      })
                      setPayAmount('')
                    })
                  }
                >
                  <HandCoins size={20} /> Record Payment
                </button>
              </div>
              <div className="chip-row" style={{ marginTop: 'var(--s-2)' }}>
                {accounts.map((a) => (
                  <button key={a.id} type="button" className={`chip${payAccount === a.id ? ' on' : ''}`} onClick={() => setPayAccount(a.id)}>
                    {a.name}
                  </button>
                ))}
              </div>
            </div>

            {detail.receivable.mode === 'open' ? (
              <div className="field">
                <label>Convert to Installments</label>
                <span className="hint">
                  No new debt is created — the existing balance is split into monthly dues.
                </span>
                <div style={{ display: 'flex', gap: 'var(--s-3)', alignItems: 'center' }}>
                  <input
                    className="money"
                    style={{ width: 100, height: 52, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)' }}
                    value={months}
                    inputMode="numeric"
                    onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))}
                    aria-label="Number of months"
                  />
                  <span className="label">months</span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      act(() =>
                        api.scheduleCredit(
                          {
                            receivable_id: detail.receivable!.id,
                            months: Number(months || 1),
                            due_day: new Date().getDate(),
                            start_date: new Date().toISOString().slice(0, 10)
                          },
                          user.id
                        )
                      )
                    }
                  >
                    <CalendarClock size={20} /> Create Plan
                  </button>
                </div>
              </div>
            ) : (
              <div className="stack" style={{ gap: 0 }}>
                <span className="label">Plan</span>
                {detail.dues.map((d) => (
                  <div className="row" key={d.id}>
                    <span style={{ flex: 1 }}>{d.seq}. {d.due_date}</span>
                    <span className={`pill ${d.status === 'paid' ? 'ok' : new Date(d.due_date) < new Date() ? 'bad' : 'warn'}`}>
                      {d.status === 'paid' ? 'Paid' : d.status === 'partial' ? 'Part paid' : 'Due'}
                    </span>
                    <span className="money-md">{formatMoney(d.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="field">
              <label>Promise to pay</label>
              <div style={{ display: 'flex', gap: 'var(--s-3)' }}>
                <input
                  type="date"
                  style={{ flex: 1, height: 52, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)', font: 'inherit' }}
                  value={promiseDate}
                  onChange={(e) => setPromiseDate(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={!promiseDate}
                  onClick={() =>
                    act(async () => {
                      await api.addPromise(
                        { receivable_id: detail.receivable!.id, promised_date: promiseDate, promised_amount: 0 },
                        user.id
                      )
                      setPromiseDate('')
                    })
                  }
                >
                  <Check size={20} /> Save
                </button>
              </div>
              {detail.promises.length > 0 ? (
                <span className="hint">
                  {detail.promises.filter((p) => p.status === 'broken').length} promises broken,{' '}
                  {detail.promises.filter((p) => p.status === 'kept').length} pure kiye
                </span>
              ) : null}
            </div>

            <div className="field">
              <label>Follow-up</label>
              <div style={{ display: 'flex', gap: 'var(--s-3)' }}>
                <input
                  style={{ flex: 1, height: 52, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)', font: 'inherit' }}
                  value={followNote}
                  placeholder="What did they say?"
                  onChange={(e) => setFollowNote(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={!followNote.trim()}
                  onClick={() =>
                    act(async () => {
                      await api.addFollowUp(
                        { receivable_id: detail.receivable!.id, channel: 'call', note: followNote },
                        user.id
                      )
                      setFollowNote('')
                    })
                  }
                >
                  <Phone size={20} /> Save
                </button>
              </div>
              {detail.followUps.slice(0, 3).map((f) => (
                <span className="hint" key={f.id}>
                  {new Date(f.at).toLocaleDateString('en-IN')} — {f.note}
                </span>
              ))}
            </div>

            <div className="actions" style={{ flexWrap: 'wrap' }}>
              {detail.receivable.origin_invoice_id ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    try {
                      setError('')
                      const inv = await api.invoiceDetail(detail.receivable!.origin_invoice_id!)
                      if (!inv.invoice) throw new Error('The original bill could not be found')
                      setReceipt({
                        no: inv.invoice.no,
                        at: new Date(inv.invoice.at),
                        lines: inv.items.map((it) => ({
                          name: it.name_snapshot,
                          qty: it.qty,
                          unit_price: it.unit_price
                        })),
                        subtotal: inv.invoice.subtotal,
                        discount: inv.invoice.discount,
                        total: inv.invoice.total,
                        payments: inv.payments.map((p) => ({
                          name: p.is_credit ? 'On credit' : (p.account_name ?? 'Cash'),
                          amount: p.amount
                        })),
                        cashier: inv.invoice.cashier ?? '',
                        customer: inv.invoice.customer_name
                      })

                    } catch (e) {
                      setError((e as Error).message)
                    }
                  }}
                >
                  <ReceiptText size={18} /> Print Bill
                </button>
              ) : null}

              {detail.receivable.mode === 'scheduled' && detail.dues.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    const r = detail.receivable!
                    const advance = r.total_due - r.markup - r.principal
                    setSchedule({
                      customer: r.customer_name,
                      phone: r.phone,
                      items: r.items,
                      note: r.note,
                      price: r.principal + Math.max(advance, 0),
                      advance: Math.max(advance, 0),
                      financed: r.principal,
                      interest: r.markup,
                      total: r.total_due,
                      monthly: detail.dues[0]?.amount ?? 0,
                      months: detail.dues.length,
                      dues: detail.dues
                    })

                  }}
                >
                  <CalendarClock size={18} /> Print Schedule
                </button>
              ) : null}

              <span style={{ flex: 1 }} />

              <button
                type="button"
                className="btn btn-ghost"
                style={{ color: 'var(--red-600)' }}
                onClick={() => setAskWriteOff(true)}
              >
                <AlertTriangle size={20} /> Write Off
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setOpenId(null)}>Close</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
