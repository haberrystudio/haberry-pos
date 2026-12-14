import { useCallback, useEffect, useMemo, useState, type JSX } from 'react'
import {
  CalendarClock, CheckCircle2, HandCoins, Phone, Plus, Printer, TriangleAlert, UserRound
} from 'lucide-react'
import {
  api, canManageInventory, type AccountRow, type CreditDetail, type Receivable, type SessionUser
} from '../lib/api'
import { ManualDebtDialog } from '../components/ManualDebtDialog'
import { SchedulePrint, type ScheduleData } from '../components/SchedulePrint'
import { PrintPreview } from '../components/PrintPreview'
import { PaymentReceipt, type PaymentReceiptData } from '../components/PaymentReceipt'
import { printElement } from '../lib/print'
import { formatMoney, parseMoney } from '../lib/money'

type Filter = 'due' | 'overdue' | 'active' | 'done'

const DAY = 86_400_000
const daysUntil = (d: string | null): number | null =>
  d ? Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY) : null

/**
 * A collection queue, not a ledger.
 *
 * The salesman's job here is one question — who do I chase today — followed by
 * one action: take the money. Everything else (write-offs, rescheduling) lives
 * on the Credit screen, so this one stays a list of people to call.
 */
export function Installments({ user }: { user: SessionUser }): JSX.Element {
  const [addingOld, setAddingOld] = useState(false)
  const [rows, setRows] = useState<Receivable[]>([])
  // Every running plan by default — the salesman wants the whole book in front
  // of him, then narrows to the ones that need chasing.
  const [filter, setFilter] = useState<Filter>('active')
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [accountId, setAccountId] = useState<number | null>(null)
  const [collect, setCollect] = useState<Receivable | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [schedule, setSchedule] = useState<ScheduleData | null>(null)
  const [shop, setShop] = useState<{ name: string; phone1?: string | null }>({ name: '' })
  const [openPlan, setOpenPlan] = useState<Receivable | null>(null)
  const [detail, setDetail] = useState<CreditDetail | null>(null)
  const [slip, setSlip] = useState<PaymentReceiptData | null>(null)

  const reload = useCallback(() => {
    api.receivables('all').then((all) => setRows(all.filter((r) => r.mode === 'scheduled'))).catch(() => setRows([]))
  }, [])

  useEffect(() => {
    reload()
    api.getBusiness().then((b) => { if (b) setShop(b) }).catch(() => undefined)
    api.listAccounts().then((a) => {
      setAccounts(a)
      const cash = a.find((x) => x.is_default_cash === 1) ?? a[0]
      if (cash) setAccountId(cash.id)
    })
  }, [reload])

  useEffect(() => {
    if (!openPlan) {
      setDetail(null)
      return
    }
    api.creditDetail(openPlan.id).then(setDetail).catch(() => setDetail(null))
  }, [openPlan])

  const buckets = useMemo(() => {
    const open = rows.filter((r) => r.status === 'open')
    const overdue = open.filter((r) => (daysUntil(r.next_due) ?? 99) < 0)
    const due = open.filter((r) => {
      const d = daysUntil(r.next_due)
      return d !== null && d >= 0 && d <= 7
    })
    return {
      due,
      overdue,
      active: open,
      done: rows.filter((r) => r.status !== 'open'),
      collect: [...overdue, ...due].reduce((s, r) => s + (r.next_due_amount ?? 0), 0)
    }
  }, [rows])

  const list = buckets[filter]

  async function takePayment(): Promise<void> {
    if (!collect || !accountId) return
    const paid = parseMoney(amount)
    try {
      setBusy(true)
      setError('')
      await api.payCredit({ receivable_id: collect.id, amount: paid, account_id: accountId }, user.id)

      // The slip is built from the figures as they were a moment ago plus what
      // just came in, so the customer leaves holding all four numbers.
      const after = await api.creditDetail(collect.id)
      const nextDue = after.dues.find((d) => d.status !== 'paid')
      setSlip({
        customer: collect.customer_name,
        phone: collect.phone,
        what: collect.note ?? collect.items,
        total: collect.total_due,
        paidBefore: collect.paid_amount,
        amount: paid,
        remaining: Math.max(collect.balance - paid, 0),
        nextDue: nextDue ? { date: nextDue.due_date, amount: nextDue.amount - nextDue.paid_amount } : null,
        at: new Date(),
        takenBy: user.name
      })

      setFlash(`${formatMoney(paid)} received from ${collect.customer_name}`)
      setTimeout(() => setFlash(''), 4000)
      setCollect(null)
      setAmount('')
      reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function printSlip(r: Receivable): Promise<void> {
    try {
      setError('')
      const d: CreditDetail = await api.creditDetail(r.id)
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
        monthly: d.dues[0]?.amount ?? 0,
        months: d.dues.length,
        dues: d.dues
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const TABS: { key: Filter; label: string; count: number; tone: string }[] = [
    { key: 'active', label: 'All running', count: buckets.active.length, tone: 'ok' },
    { key: 'overdue', label: 'Overdue', count: buckets.overdue.length, tone: 'bad' },
    { key: 'due', label: 'Due this week', count: buckets.due.length, tone: 'warn' },
    { key: 'done', label: 'Finished', count: buckets.done.length, tone: 'ok' }
  ]

  return (
    <div className="stack-lg">
      {schedule ? <SchedulePrint data={schedule} shop={shop} /> : null}

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-red"><TriangleAlert size={18} /></span>
            <span className="kpi-label">Overdue</span>
          </div>
          <span className="kpi-value" style={{ color: buckets.overdue.length ? 'var(--red-600)' : undefined }}>
            {buckets.overdue.length}
          </span>
          <span className="kpi-note">customers past their date</span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-amber"><CalendarClock size={18} /></span>
            <span className="kpi-label">Due This Week</span>
          </div>
          <span className="kpi-value">{buckets.due.length}</span>
          <span className="kpi-note">coming up in the next 7 days</span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-green"><HandCoins size={18} /></span>
            <span className="kpi-label">To Collect</span>
          </div>
          <span className="kpi-value">{formatMoney(buckets.collect)}</span>
          <span className="kpi-note">overdue and due together</span>
        </div>
      </div>

      {flash ? (
        <div className="error-bar" style={{ background: 'var(--green-50)', borderColor: 'var(--green-600)', color: 'var(--green-600)' }}>
          <CheckCircle2 size={20} /> {flash}
        </div>
      ) : null}
      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      {addingOld ? (
        <ManualDebtDialog
          user={user}
          startOn="legacy"
          onClose={() => setAddingOld(false)}
          onSaved={reload}
        />
      ) : null}

      <div style={{ display: 'flex', gap: 'var(--s-3)', alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="chip-row" style={{ flex: 1 }}>
          {TABS.map((t) => (
            <button key={t.key} type="button" className={`chip${filter === t.key ? ' on' : ''}`} onClick={() => setFilter(t.key)}>
              {t.label}
              <span className={`count-badge${filter === t.key ? '' : ` tone-${t.tone}`}`}>{t.count}</span>
            </button>
          ))}
        </div>
        {/* A plan that started before this software is entered here, where the
            shopkeeper is already looking for it, not on another screen. */}
        {canManageInventory(user) ? (
          <button type="button" className="btn btn-primary" onClick={() => setAddingOld(true)}>
            <Plus size={22} strokeWidth={2.5} /> Add an Old Plan
          </button>
        ) : null}
      </div>

      <div className="stack">
        {list.map((r) => {
          const days = daysUntil(r.next_due)
          const late = days !== null && days < 0
          const soon = days !== null && days >= 0 && days <= 7
          const progress = r.dues_total > 0 ? Math.round((r.dues_paid / r.dues_total) * 100) : 0
          return (
            <div
              className={`plan-card${late ? ' late' : ''}`}
              key={r.id}
              role="button"
              tabIndex={0}
              onClick={() => setOpenPlan(r)}
              onKeyDown={(e) => { if (e.key === 'Enter') setOpenPlan(r) }}
            >
              <div className="plan-who">
                <span className={`kpi-icon tone-${late ? 'red' : soon ? 'amber' : 'slate'}`}>
                  <UserRound size={20} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="plan-name">{r.customer_name}</div>
                  <div className="label">
                    {r.phone ? <><Phone size={12} style={{ verticalAlign: -1 }} /> {r.phone} · </> : null}
                    {r.note ?? r.items ?? 'No details'}
                  </div>
                </div>
              </div>

              <div className="plan-progress">
                <div className="bar"><span style={{ width: `${progress}%` }} /></div>
                <span className="label">{r.dues_paid} of {r.dues_total} paid</span>
              </div>

              <div className="plan-when">
                {r.status !== 'open' ? (
                  <span className="pill ok">Finished</span>
                ) : late ? (
                  <span className="pill bad">
                    {Math.abs(days!)} {Math.abs(days!) === 1 ? 'day' : 'days'} late
                  </span>
                ) : soon ? (
                  <span className="pill warn">
                    {days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `in ${days} days`}
                  </span>
                ) : (
                  <span className="label">{r.next_due ?? '—'}</span>
                )}
                <span className="money-md">{formatMoney(r.balance)}</span>
                <span className="label">still owed</span>
              </div>

              <div className="plan-do">
                {r.status === 'open' ? (
                  <button
                    type="button"
                    className="btn btn-confirm"
                    onClick={(e) => {
                      e.stopPropagation()
                      setCollect(r)
                      setAmount(String((r.next_due_amount ?? r.balance) / 100))
                    }}
                  >
                    <HandCoins size={18} /> Collect
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={(e) => {
                    e.stopPropagation()
                    void printSlip(r)
                  }}
                >
                  <Printer size={18} /> Slip
                </button>
              </div>
            </div>
          )
        })}

        {list.length === 0 ? (
          <div className="empty">
            <CheckCircle2 size={40} strokeWidth={1.5} />
            <span className="title">Nothing to chase</span>
            <span className="label">
              {filter === 'overdue'
                ? 'No one is past their date.'
                : filter === 'due'
                  ? 'Nothing falls due in the next seven days.'
                  : filter === 'done'
                    ? 'No plans have been completed yet.'
                    : 'No instalment plans are running.'}
            </span>
          </div>
        ) : null}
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

      {schedule ? (
        <PrintPreview
          title="Instalment Plan"
          onPrint={() => printElement('.print-area', { target: 'receipt' })}
          onClose={() => setSchedule(null)}
        >
          <SchedulePrint data={schedule} shop={shop} inline />
        </PrintPreview>
      ) : null}

      {openPlan ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 640 }}>
            <div className="card-head">
              <CalendarClock size={18} />
              <h2>{openPlan.customer_name}</h2>
              <span className="grow" />
              <span className="sub">{openPlan.phone ?? ''}</span>
            </div>

            <span className="label">{openPlan.note ?? openPlan.items ?? 'No details recorded'}</span>

            <table className="dt">
              <tbody>
                <tr><td>Financed</td><td className="num">{formatMoney(openPlan.principal)}</td></tr>
                {openPlan.markup > 0 ? (
                  <tr><td>Interest</td><td className="num">+ {formatMoney(openPlan.markup)}</td></tr>
                ) : null}
                <tr><td><strong>Total of the plan</strong></td><td className="num money-md">{formatMoney(openPlan.total_due)}</td></tr>
                <tr><td>Received so far</td><td className="num" style={{ color: 'var(--green-600)' }}>{formatMoney(openPlan.paid_amount)}</td></tr>
                <tr><td><strong>Still owed</strong></td><td className="num money-md" style={{ color: 'var(--red-600)' }}>{formatMoney(openPlan.balance)}</td></tr>
              </tbody>
            </table>

            <div className="card-head" style={{ marginTop: 'var(--s-2)' }}><h2>Month by month</h2></div>
            <table className="dt">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Due date</th>
                  <th className="num">Amount</th>
                  <th className="num">Received</th>
                  <th className="num">Remaining</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  return (detail?.dues ?? []).map((d) => {
                    // What is still owed on this instalment itself — the figure
                    // to collect today, not the balance of the whole plan.
                    const remaining = Math.max(d.amount - d.paid_amount, 0)
                    const late = d.status !== 'paid' && new Date(d.due_date) < new Date()
                    return (
                      <tr key={d.id}>
                        <td>{d.seq}</td>
                        <td>{new Date(d.due_date).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</td>
                        <td className="num">{formatMoney(d.amount)}</td>
                        <td className="num">{d.paid_amount > 0 ? formatMoney(d.paid_amount) : '—'}</td>
                        <td
                          className="num"
                          style={{
                            color: remaining === 0 ? 'var(--green-600)' : late ? 'var(--red-600)' : undefined,
                            fontWeight: remaining > 0 && late ? 700 : undefined
                          }}
                        >
                          {remaining === 0 ? '—' : formatMoney(remaining)}
                        </td>
                        <td>
                          {d.status === 'paid' ? (
                            <span className="pill ok">Paid</span>
                          ) : d.status === 'partial' ? (
                            <span className="pill warn">Part paid</span>
                          ) : late ? (
                            <span className="pill bad">Overdue</span>
                          ) : (
                            <span className="label">Upcoming</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                })()}
              </tbody>
            </table>
            {detail && detail.dues.length === 0 ? <span className="label">No instalments recorded.</span> : null}

            {detail && detail.payments.length > 0 ? (
              <>
                <div className="card-head" style={{ marginTop: 'var(--s-2)' }}><h2>Payments received</h2></div>
                <table className="dt">
                  <tbody>
                    {detail.payments.map((p) => (
                      <tr key={p.id}>
                        <td>{new Date(p.at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</td>
                        <td className="num money-md" style={{ color: 'var(--green-600)' }}>{formatMoney(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : null}

            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setOpenPlan(null)}>Close</button>
              <button type="button" className="btn btn-ghost" onClick={() => void printSlip(openPlan)}>
                <Printer size={18} /> Print Slip
              </button>
              {openPlan.status === 'open' ? (
                <button
                  type="button"
                  className="btn btn-confirm"
                  onClick={() => {
                    setCollect(openPlan)
                    setAmount(String((openPlan.next_due_amount ?? openPlan.balance) / 100))
                    setOpenPlan(null)
                  }}
                >
                  <HandCoins size={18} /> Collect
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {collect ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 460 }}>
            <span className="title">{collect.customer_name}</span>
            <span className="label">
              {collect.dues_paid} of {collect.dues_total} paid · {formatMoney(collect.balance)} still owed
            </span>

            <div className="field">
              <label htmlFor="amt">Amount received</label>
              <input
                id="amt"
                className="money"
                style={{ fontSize: 30, height: 72 }}
                value={amount}
                inputMode="decimal"
                autoFocus
                onChange={(e) => setAmount(e.target.value)}
              />
              <div className="chip-row" style={{ marginTop: 'var(--s-2)' }}>
                {collect.next_due_amount ? (
                  <button type="button" className="chip" onClick={() => setAmount(String(collect.next_due_amount! / 100))}>
                    This month {formatMoney(collect.next_due_amount)}
                  </button>
                ) : null}
                <button type="button" className="chip" onClick={() => setAmount(String(collect.balance / 100))}>
                  Clear it all {formatMoney(collect.balance)}
                </button>
              </div>
            </div>

            <div className="field">
              <label>Into</label>
              <div className="chip-row">
                {accounts.map((a) => (
                  <button key={a.id} type="button" className={`chip${accountId === a.id ? ' on' : ''}`} onClick={() => setAccountId(a.id)}>
                    {a.name}
                  </button>
                ))}
              </div>
            </div>

            {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setCollect(null)} disabled={busy}>Cancel</button>
              <button
                type="button"
                className="btn btn-confirm"
                disabled={busy || parseMoney(amount) <= 0}
                onClick={takePayment}
              >
                <HandCoins size={20} /> {busy ? 'Saving…' : 'Take Payment'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
