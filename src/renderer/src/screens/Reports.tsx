import { useEffect, useState, type JSX } from 'react'
import { formatMoney } from '../lib/money'
import { api, type Dept, type MobileSale, type Pnl } from '../lib/api'

function monthStart(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
const today = (): string => new Date().toISOString().slice(0, 10)

export function Reports(): JSX.Element {
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [group, setGroup] = useState<'day' | 'week' | 'month'>('day')
  const [dept, setDept] = useState<Dept>('all')
  const [mobile, setMobile] = useState<MobileSale[]>([])
  const [periods, setPeriods] = useState<{ period: string; bills: number; sales: number; profit: number }[]>([])
  const [productName, setProductName] = useState('')
  const [productRows, setProductRows] = useState<{ period: string; name: string; qty: number; sales: number; profit: number }[]>([])
  const [losses, setLosses] = useState<
    { name: string; qty: number; sold_for: number; cost: number; loss: number; at: string; cashier: string }[]
  >([])
  const [pnl, setPnl] = useState<Pnl | null>(null)
  const [top, setTop] = useState<{ name: string; qty: number; sales: number; profit: number }[]>([])
  const [cashiers, setCashiers] = useState<{ name: string; bills: number; sales: number; discount: number }[]>([])
  const [services, setServices] = useState<{ kind: string; count: number; principal: number; margin: number }[]>([])
  const [low, setLow] = useState<{ name: string; qty: number; low_stock_at: number }[]>([])
  const [dead, setDead] = useState<{ name: string; qty: number }[]>([])

  useEffect(() => {
    const r = { from, to }
    api.pnl(r).then(setPnl).catch(() => setPnl(null))
    api.topProducts({ ...r, dept }).then(setTop).catch(() => setTop([]))
    api.mobileReport(r).then(setMobile).catch(() => setMobile([]))
    api.byCashier(r).then(setCashiers).catch(() => setCashiers([]))
    api.serviceReport(r).then(setServices).catch(() => setServices([]))
    api.lowStock().then(setLow).catch(() => setLow([]))
    api.deadStock().then(setDead).catch(() => setDead([]))
    api.lossMaking(r).then(setLosses).catch(() => setLosses([]))
  }, [from, to, dept])

  useEffect(() => {
    const r = { from, to, group, dept }
    api.byPeriod(r).then(setPeriods).catch(() => setPeriods([]))
    api.productByPeriod({ ...r, name: productName }).then(setProductRows).catch(() => setProductRows([]))
  }, [from, to, group, productName, dept])

  const preset = (days: number): void => {
    const d = new Date()
    d.setDate(d.getDate() - days)
    setFrom(d.toISOString().slice(0, 10))
    setTo(today())
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 1000, margin: '0 auto' }}>
      <div style={{ display: 'flex', gap: 'var(--s-3)', alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="chip-row">
          <button type="button" className="chip" onClick={() => preset(0)}>Today</button>
          <button type="button" className="chip" onClick={() => preset(7)}>7 days</button>
          <button type="button" className="chip" onClick={() => { setFrom(monthStart()); setTo(today()) }}>This Month</button>
        </div>
        <span style={{ flex: 1 }} />
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)}
               style={{ height: 48, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)', font: 'inherit' }} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)}
               style={{ height: 48, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)', font: 'inherit' }} />
      </div>

      <div className="chip-row">
        {([
          { k: 'all', l: 'Everything' },
          { k: 'mobile', l: 'Mobile sets only' },
          { k: 'other', l: 'Other items only' }
        ] as const).map((d) => (
          <button
            key={d.k}
            type="button"
            className={`chip${dept === d.k ? ' on' : ''}`}
            onClick={() => setDept(d.k)}
          >
            {d.l}
          </button>
        ))}
      </div>

      <div className="chip-row">
        {[
          { k: 'day', l: 'Daily' },
          { k: 'week', l: 'Weekly' },
          { k: 'month', l: 'Monthly' }
        ].map((g) => (
          <button
            key={g.k}
            type="button"
            className={`chip${group === g.k ? ' on' : ''}`}
            onClick={() => setGroup(g.k as typeof group)}
          >
            {g.l}
          </button>
        ))}
      </div>

      {pnl ? (
        <>
          <div className="stat-row">
            <div className="stat">
              <span className="label">Sales</span>
              <span className="money-lg">{formatMoney(pnl.sales_total)}</span>
              <span className="label">{pnl.bill_count} bills</span>
            </div>
            <div className="stat">
              <span className="label">Booked Profit</span>
              <span className="money-lg" style={{ color: 'var(--green-600)' }}>{formatMoney(pnl.booked_profit)}</span>
              <span className="label">all sales counted</span>
            </div>
            <div className="stat">
              <span className="label">Cash Profit</span>
              <span className="money-lg" style={{ color: pnl.cash_realized < 0 ? 'var(--red-600)' : undefined }}>
                {formatMoney(pnl.cash_realized)}
              </span>
              <span className="label">minus unpaid credit</span>
            </div>
          </div>

          <div className="card stack" style={{ gap: 0 }}>
            <span className="title" style={{ paddingBottom: 'var(--s-3)' }}>Profit & Loss</span>
            {[
              // Handsets sit on their own line. One phone can carry more margin
              // than a week of accessories, and lumping them together hides
              // which half of the shop actually earned the money.
              ['Mobile Sets', pnl.mobile_margin, 'green'],
              ['Other Items', pnl.other_margin, 'green'],
              ['Service Commission', pnl.service_margin, 'green'],
              ['Expenses', -pnl.expenses, 'red'],
              ['Salaries', -pnl.salaries, 'red']
            ].map(([label, value, tone]) => (
              <div className="row" key={label as string}>
                <span style={{ flex: 1 }}>{label as string}</span>
                <span className="money-md" style={{ color: tone === 'red' ? 'var(--red-600)' : 'var(--green-600)' }}>
                  {formatMoney(value as number)}
                </span>
              </div>
            ))}
            {pnl.returned_total > 0 ? (
              <div className="row">
                <span style={{ flex: 1 }} className="label">
                  Returns in this period, counted on the day they came back
                </span>
                <span className="label">{formatMoney(pnl.returned_total)} refunded</span>
              </div>
            ) : null}
            <div className="total-row">
              <span className="title">BOOKED PROFIT</span>
              <span className="money-lg">{formatMoney(pnl.booked_profit)}</span>
            </div>
            <div className="row">
              <span style={{ flex: 1 }} className="label">
                Credit given {formatMoney(pnl.credit_given)} · recovered {formatMoney(pnl.credit_recovered)}
              </span>
              <span className="label">Owner withdrawals {formatMoney(pnl.withdrawals)}</span>
            </div>
          </div>
        </>
      ) : null}

      {/* A phone is not a product line. Each set has its own IMEI, the price
          actually paid for it and the price it actually went out at, so the
          mobile report is a list of sets rather than a total by model. */}
      <div className="card stack" style={{ gap: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)', paddingBottom: 'var(--s-3)' }}>
          <span className="title" style={{ flex: 1 }}>Mobile Sets Sold</span>
          <span className="label">
            {mobile.length} {mobile.length === 1 ? 'set' : 'sets'} ·{' '}
            {formatMoney(mobile.reduce((n, m) => n + m.sold_for, 0))} ·{' '}
            {formatMoney(mobile.reduce((n, m) => n + m.profit, 0))} profit
          </span>
        </div>
        {mobile.map((m) => (
          <div className="row" key={`${m.imei}-${m.sold_at}`}>
            <span style={{ flex: 1 }}>
              <span style={{ fontWeight: 600, display: 'block' }}>{m.model}</span>
              <span className="label mono" style={{ fontSize: 13 }}>
                {m.imei}
                {m.customer ? ` · ${m.customer}` : ''}
                {m.status === 'on_installment' ? ' · on instalments' : ''}
              </span>
            </span>
            <span className="label" style={{ width: 110, textAlign: 'right' }}>{m.sold_at}</span>
            <span className="label" style={{ width: 110, textAlign: 'right' }}>Cost {formatMoney(m.cost)}</span>
            <span className="money-md" style={{ width: 130, textAlign: 'right' }}>{formatMoney(m.sold_for)}</span>
            <span
              className="money-md"
              style={{ width: 120, textAlign: 'right', color: m.profit < 0 ? 'var(--red-600)' : 'var(--green-600)' }}
            >
              {formatMoney(m.profit)}
            </span>
          </div>
        ))}
        {mobile.length === 0 ? <span className="label">No mobile sets sold in this period</span> : null}
      </div>

      <div className="card stack" style={{ gap: 0 }}>
        <span className="title" style={{ paddingBottom: 'var(--s-3)' }}>
          {group === 'day' ? 'Daily' : group === 'week' ? 'Weekly' : 'Monthly'} Summary
        </span>
        {periods.map((p) => (
          <div className="row" key={p.period}>
            <span style={{ flex: 1, fontWeight: 600 }}>{p.period}</span>
            <span className="label" style={{ width: 80, textAlign: 'right' }}>{p.bills} bills</span>
            <span className="money-md" style={{ width: 140, textAlign: 'right' }}>{formatMoney(p.sales)}</span>
            <span className="money-md" style={{ width: 130, textAlign: 'right', color: p.profit < 0 ? 'var(--red-600)' : 'var(--green-600)' }}>
              {formatMoney(p.profit)}
            </span>
          </div>
        ))}
        {periods.length === 0 ? <span className="label">No sales in this period</span> : null}
      </div>

      <div className="card stack" style={{ gap: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)', paddingBottom: 'var(--s-3)' }}>
          <span className="title" style={{ flex: 1 }}>Item Report</span>
          <input
            value={productName}
            placeholder="Item name — leave blank for all"
            onChange={(e) => setProductName(e.target.value)}
            style={{ width: 320, height: 48, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)', font: 'inherit' }}
          />
        </div>
        {productRows.map((p, i) => (
          <div className="row" key={`${p.period}-${p.name}-${i}`}>
            <span className="label" style={{ width: 110 }}>{p.period}</span>
            <span style={{ flex: 1, fontWeight: 600 }}>{p.name}</span>
            <span className="label" style={{ width: 60, textAlign: 'right' }}>{p.qty}</span>
            <span className="money-md" style={{ width: 130, textAlign: 'right' }}>{formatMoney(p.sales)}</span>
            <span className="money-md" style={{ width: 120, textAlign: 'right', color: p.profit < 0 ? 'var(--red-600)' : 'var(--green-600)' }}>
              {formatMoney(p.profit)}
            </span>
          </div>
        ))}
        {productRows.length === 0 ? <span className="label">No sales in this period</span> : null}
      </div>

      {losses.length > 0 ? (
        <div className="card stack" style={{ gap: 0, borderColor: 'var(--red-600)' }}>
          <span className="title" style={{ paddingBottom: 'var(--s-2)', color: 'var(--red-600)' }}>
            Loss Wali Sale
          </span>
          <span className="hint" style={{ paddingBottom: 'var(--s-3)' }}>
            These sold for less than they cost — they show as a loss in the ledger.
          </span>
          {losses.map((l, i) => (
            <div className="row" key={i}>
              <span className="label" style={{ width: 100 }}>
                {new Date(l.at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
              </span>
              <span style={{ flex: 1, fontWeight: 600 }}>{l.name}</span>
              <span className="label" style={{ width: 60, textAlign: 'right' }}>{l.qty}</span>
              <span className="label" style={{ width: 190, textAlign: 'right' }}>
                Kharid {formatMoney(l.cost)} · Becha {formatMoney(l.sold_for)}
              </span>
              <span className="label" style={{ width: 90, textAlign: 'right' }}>{l.cashier}</span>
              <span className="money-md" style={{ width: 110, textAlign: 'right', color: 'var(--red-600)' }}>
                {formatMoney(l.loss)}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="two-col">
        <div className="card stack" style={{ gap: 0 }}>
          <span className="title" style={{ paddingBottom: 'var(--s-3)' }}>Top Items by Profit</span>
          {top.map((t) => (
            <div className="row" key={t.name}>
              <span style={{ flex: 1 }}>{t.name}</span>
              <span className="label" style={{ width: 60, textAlign: 'right' }}>{t.qty}</span>
              <span className="money-md" style={{ width: 110, textAlign: 'right', color: 'var(--green-600)' }}>{formatMoney(t.profit)}</span>
            </div>
          ))}
          {top.length === 0 ? <span className="label">No sales in this period</span> : null}
        </div>

        <div className="card stack" style={{ gap: 0 }}>
          <span className="title" style={{ paddingBottom: 'var(--s-3)' }}>Sales by Cashier</span>
          {cashiers.map((c) => (
            <div className="row" key={c.name}>
              <span style={{ flex: 1 }}>{c.name}</span>
              <span className="label" style={{ width: 70, textAlign: 'right' }}>{c.bills} bill</span>
              <span className="money-md" style={{ width: 120, textAlign: 'right' }}>{formatMoney(c.sales)}</span>
            </div>
          ))}
          {cashiers.length === 0 ? <span className="label">No sales in this period</span> : null}
        </div>

        <div className="card stack" style={{ gap: 0 }}>
          <span className="title" style={{ paddingBottom: 'var(--s-3)' }}>Services</span>
          {services.map((s) => (
            <div className="row" key={s.kind}>
              <span style={{ flex: 1 }}>
                {s.kind === 'cashout' ? 'Cash out' : s.kind === 'sendmoney' ? 'Send Money' : s.kind === 'load' ? 'Load' : 'Bill'}
              </span>
              <span className="label" style={{ width: 60, textAlign: 'right' }}>{s.count}</span>
              <span className="money-md" style={{ width: 110, textAlign: 'right', color: 'var(--green-600)' }}>{formatMoney(s.margin)}</span>
            </div>
          ))}
          {services.length === 0 ? <span className="label">No transactions</span> : null}
        </div>

        <div className="card stack" style={{ gap: 0 }}>
          <span className="title" style={{ paddingBottom: 'var(--s-3)' }}>Running Low</span>
          {low.map((l) => (
            <div className="row" key={l.name}>
              <span style={{ flex: 1 }}>{l.name}</span>
              <span className="pill bad">{l.qty} bache</span>
            </div>
          ))}
          {low.length === 0 ? <span className="label">Nothing running low</span> : null}
          {dead.length > 0 ? (
            <>
              <span className="title" style={{ padding: 'var(--s-4) 0 var(--s-2)' }}>No Sale in 90 Days</span>
              {dead.slice(0, 8).map((d) => (
                <div className="row" key={d.name}>
                  <span style={{ flex: 1 }}>{d.name}</span>
                  <span className="label">{d.qty}</span>
                </div>
              ))}
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
