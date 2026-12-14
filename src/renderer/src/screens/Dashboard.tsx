import { useEffect, useState, type JSX } from 'react'
import {
  AlertTriangle, ArrowDownLeft, Banknote, CircleDollarSign, Package, Receipt,
  RotateCcw, Smartphone, TrendingUp, Users, Wallet
} from 'lucide-react'
import type { Route } from '../components/Sidebar'
import { api, canSeeMoney, type AccountRow, type SessionUser } from '../lib/api'
import { formatMoney } from '../lib/money'

/**
 * The screen the shop lands on. It answers "how is today going" before anyone
 * clicks anything, then gets out of the way of the three things done most.
 */
export function Dashboard({ go, user }: { go: (r: Route) => void; user: SessionUser }): JSX.Element {
  const owner = canSeeMoney(user)
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [today, setToday] = useState({
    count: 0, sales: 0, profit: 0,
    mobile_count: 0, mobile_sales: 0, mobile_profit: 0,
    shop_sales: 0, shop_profit: 0
  })
  const [services, setServices] = useState({ count: 0, margin: 0 })
  const [spend, setSpend] = useState({ expenses: 0, withdrawals: 0 })
  const [owed, setOwed] = useState({ total: 0, overdue90: 0 })
  const [low, setLow] = useState<{ name: string; qty: number }[]>([])

  useEffect(() => {
    api.todaySummary().then(setToday).catch(() => undefined)
    api.todayServices().then(setServices).catch(() => undefined)
    api.exposure().then((e) => setOwed({ total: e.total, overdue90: e.overdue90 })).catch(() => undefined)
    if (owner) {
      api.listAccounts().then(setAccounts).catch(() => undefined)
      api.todayExpenses().then(setSpend).catch(() => undefined)
      api.lowStock().then((l) => setLow(l.slice(0, 6))).catch(() => undefined)
    }
  }, [owner])

  // Handsets are left out of this figure and given their own tile. One phone can
  // out-earn a week of accessories, so mixing them hides how the counter did.
  const profit = today.shop_profit + services.margin - spend.expenses

  return (
    <div className="stack-lg">
      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-green"><Receipt size={18} /></span>
            <span className="kpi-label">Today's Sales</span>
          </div>
          <span className="kpi-value">{formatMoney(today.shop_sales)}</span>
          <span className="kpi-note">
            {today.count} {today.count === 1 ? 'bill' : 'bills'} · mobile sets counted separately
          </span>
        </div>

        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-blue"><Smartphone size={18} /></span>
            <span className="kpi-label">Mobile Sets</span>
          </div>
          <span className="kpi-value">{formatMoney(today.mobile_sales)}</span>
          <span className="kpi-note" style={owner && today.mobile_profit !== 0
            ? { color: today.mobile_profit < 0 ? 'var(--red-600)' : 'var(--green-600)' }
            : undefined}>
            {owner
              ? `${today.mobile_count} sold · ${formatMoney(today.mobile_profit)} profit`
              : `${today.mobile_count} sold today`}
          </span>
        </div>

        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-blue"><ArrowDownLeft size={18} /></span>
            <span className="kpi-label">Services</span>
          </div>
          <span className="kpi-value">{services.count}</span>
          <span className="kpi-note">{owner ? `${formatMoney(services.margin)} earned` : 'cash out, load'}</span>
        </div>

        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-icon tone-amber"><Users size={18} /></span>
            <span className="kpi-label">Credit Out</span>
          </div>
          <span className="kpi-value">{formatMoney(owed.total)}</span>
          <span className="kpi-note" style={owed.overdue90 > 0 ? { color: 'var(--red-600)' } : undefined}>
            {owed.overdue90 > 0 ? `${formatMoney(owed.overdue90)} over 90 days` : 'nothing overdue'}
          </span>
        </div>

        {owner ? (
          <div className="kpi">
            <div className="kpi-top">
              <span className="kpi-icon tone-green"><TrendingUp size={18} /></span>
              <span className="kpi-label">Shop Profit</span>
            </div>
            <span className="kpi-value" style={{ color: profit < 0 ? 'var(--red-600)' : 'var(--green-600)' }}>
              {formatMoney(profit)}
            </span>
            <span className="kpi-note">
              after {formatMoney(spend.expenses)} expenses · without mobile sets
            </span>
          </div>
        ) : null}
      </div>

      <div className="quick-grid">
        <button type="button" className="quick" onClick={() => go('billing')}>
          <span className="quick-icon tone-green"><Receipt size={24} /></span>
          <span>
            <span className="quick-title">New Sale</span>
            <span className="quick-sub">Scan or search items</span>
          </span>
        </button>
        <button type="button" className="quick" onClick={() => go('money')}>
          <span className="quick-icon tone-blue"><CircleDollarSign size={24} /></span>
          <span>
            <span className="quick-title">Cash Out / Load</span>
            <span className="quick-sub">EasyPaisa, JazzCash, mobile load</span>
          </span>
        </button>
        <button type="button" className="quick" onClick={() => go('returns')}>
          <span className="quick-icon tone-amber"><RotateCcw size={24} /></span>
          <span>
            <span className="quick-title">Return / Exchange</span>
            <span className="quick-sub">Find a bill by number</span>
          </span>
        </button>
        <button type="button" className="quick" onClick={() => go('dayclose')}>
          <span className="quick-icon tone-slate"><Banknote size={24} /></span>
          <span>
            <span className="quick-title">Day Close</span>
            <span className="quick-sub">Count cash and wallets</span>
          </span>
        </button>
      </div>

      {owner ? (
        <div className="two-col">
          <div className="card stack">
            <div className="card-head">
              <Wallet size={18} />
              <h2>Where the Money Is</h2>
            </div>
            <table className="dt">
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <span className={`kpi-icon tone-${a.kind === 'cash' ? 'green' : 'blue'}`} style={{ display: 'inline-grid', verticalAlign: -10, marginRight: 10 }}>
                        {a.kind === 'cash' ? <Banknote size={16} /> : <Wallet size={16} />}
                      </span>
                      <strong>{a.name}</strong>
                    </td>
                    <td className="num money-md">{formatMoney(a.current_balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {accounts.length === 0 ? <div className="empty"><Wallet size={32} strokeWidth={1.5} /><span>No accounts yet</span></div> : null}
          </div>

          <div className="card stack">
            <div className="card-head">
              <AlertTriangle size={18} />
              <h2>Needs Attention</h2>
            </div>
            {low.length === 0 && owed.overdue90 === 0 ? (
              <div className="empty">
                <Package size={32} strokeWidth={1.5} />
                <span>Nothing needs attention</span>
              </div>
            ) : (
              <table className="dt">
                <tbody>
                  {owed.overdue90 > 0 ? (
                    <tr>
                      <td><strong>Credit over 90 days old</strong></td>
                      <td className="num">
                        <span className="pill bad">{formatMoney(owed.overdue90)}</span>
                      </td>
                    </tr>
                  ) : null}
                  {low.map((l) => (
                    <tr key={l.name}>
                      <td>{l.name}</td>
                      <td className="num"><span className="pill warn">{l.qty} left</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
