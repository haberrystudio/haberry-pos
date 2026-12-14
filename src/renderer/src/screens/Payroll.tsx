import { useCallback, useEffect, useState, type JSX } from 'react'
import { Check, Printer, TriangleAlert, Wallet } from 'lucide-react'
import { api, type AccountRow, type PayrollLine, type SessionUser } from '../lib/api'
import { formatMoney } from '../lib/money'
import { printElement } from '../lib/print'

const thisMonth = (): string => new Date().toISOString().slice(0, 7)

/**
 * A monthly review-then-commit flow, and nothing else. Staff records live in
 * Employees; advances live in Advances. All this screen does is work out what
 * each person is owed this month and pay it.
 */
export function Payroll({ user }: { user: SessionUser }): JSX.Element {
  const [month, setMonth] = useState(thisMonth())
  const [days, setDays] = useState<Record<number, number>>({})
  const [lines, setLines] = useState<PayrollLine[]>([])
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [accountId, setAccountId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [slip, setSlip] = useState<PayrollLine | null>(null)
  const [printing, setPrinting] = useState(false)

  const refresh = useCallback(() => {
    api.previewPayroll(month, days).then(setLines).catch(() => setLines([]))
  }, [month, days])
  useEffect(refresh, [refresh])

  useEffect(() => {
    api.listAccounts().then((a) => {
      setAccounts(a)
      const cash = a.find((x) => x.is_default_cash === 1) ?? a[0]
      if (cash) setAccountId(cash.id)
    })
  }, [])

  const totals = lines.reduce(
    (t, l) => ({
      gross: t.gross + l.gross,
      absent: t.absent + l.absent_deduction,
      advance: t.advance + l.advance_deduction,
      net: t.net + l.net
    }),
    { gross: 0, absent: 0, advance: 0, net: 0 }
  )
  const fullDays = lines[0]?.full_days ?? 30

  return (
    <div className="stack-lg">
      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}

      <div className="card stack">
        <div className="card-head">
          <h2>Payroll for</h2>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            style={{ height: 44, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-3)', font: 'inherit' }}
          />
          <span className="grow" />
          <span className="sub">A full month is {fullDays} days</span>
        </div>

        <table className="dt">
          <thead>
            <tr>
              <th>Employee</th>
              <th className="num">Salary</th>
              <th className="num">Days Worked</th>
              <th className="num">Absent</th>
              <th className="num">Advance</th>
              <th className="num">Net Pay</th>
              <th style={{ width: 56 }} />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.employee_id}>
                <td><strong>{l.name}</strong></td>
                <td className="num">{formatMoney(l.gross)}</td>
                <td className="num">
                  <input
                    className="price-input"
                    style={{ width: 74, textAlign: 'center' }}
                    value={days[l.employee_id] ?? l.full_days}
                    inputMode="numeric"
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(Number(e.target.value.replace(/\D/g, '')) || 0, l.full_days))
                      setDays((d) => ({ ...d, [l.employee_id]: v }))
                    }}
                    aria-label={`Days worked by ${l.name}`}
                  />
                  <span className="sub"> / {l.full_days}</span>
                </td>
                <td className="num" style={{ color: l.absent_deduction ? 'var(--red-600)' : undefined }}>
                  {l.absent_days > 0 ? `${l.absent_days}d · −${formatMoney(l.absent_deduction)}` : '—'}
                </td>
                <td className="num" style={{ color: l.advance_deduction ? 'var(--red-600)' : undefined }}>
                  {l.advance_deduction > 0 ? `−${formatMoney(l.advance_deduction)}` : '—'}
                  {l.carried_forward > 0 ? (
                    <span className="sub" style={{ display: 'block' }}>
                      {formatMoney(l.carried_forward)} carried over
                    </span>
                  ) : null}
                </td>
                <td className="num money-md">{formatMoney(l.net)}</td>
                <td>
                  <button type="button" className="qty-btn" onClick={() => setSlip(l)} aria-label={`Payslip for ${l.name}`}>
                    <Printer size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          {lines.length > 0 ? (
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--navy-900)' }}>
                <td style={{ paddingTop: 14, fontWeight: 700 }}>Total</td>
                <td className="num" style={{ paddingTop: 14 }}>{formatMoney(totals.gross)}</td>
                <td />
                <td className="num" style={{ paddingTop: 14 }}>−{formatMoney(totals.absent)}</td>
                <td className="num" style={{ paddingTop: 14 }}>−{formatMoney(totals.advance)}</td>
                <td className="num money-lg" style={{ paddingTop: 14 }}>{formatMoney(totals.net)}</td>
                <td />
              </tr>
            </tfoot>
          ) : null}
        </table>

        {lines.length === 0 ? (
          <div className="empty"><Wallet size={36} strokeWidth={1.5} /><span>No active staff to pay</span></div>
        ) : null}

        {totals.advance > 0 ? (
          <span className="hint">
            Net pay never goes below zero. Anything an advance cannot take this month is carried into the next.
          </span>
        ) : null}
      </div>

      {lines.length > 0 ? (
        <div className="card stack">
          <div className="card-head"><h2>Pay Out</h2></div>
          <div className="field">
            <label>Paid from</label>
            <div className="chip-row">
              {accounts.map((a) => (
                <button key={a.id} type="button" className={`chip${accountId === a.id ? ' on' : ''}`} onClick={() => setAccountId(a.id)}>
                  <Wallet size={16} /> {a.name}
                </button>
              ))}
            </div>
          </div>
          <div className="total-row">
            <span className="title">TOTAL PAYABLE</span>
            <span className="money-xl">{formatMoney(totals.net)}</span>
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn btn-confirm"
              disabled={totals.net <= 0 || !accountId}
              onClick={async () => {
                try {
                  setError('')
                  await api.runPayroll(month, accountId!, user.id, days)
                  setDone(`Payroll for ${month} has been paid`)
                  refresh()
                } catch (e) {
                  setError((e as Error).message)
                }
              }}
            >
              <Check size={20} strokeWidth={2.5} /> Run Payroll
            </button>
          </div>
        </div>
      ) : null}

      {slip ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 420, alignItems: 'center' }}>
            <span className="title">Payslip</span>
            <div className="print-area receipt" style={{ border: '1px solid var(--border)', padding: '4mm' }}>
              <div className="rc-head">
                <div className="rc-shop">Payslip</div>
                <div className="rc-sub">{month}</div>
              </div>
              <div className="rc-rule" />
              <div className="rc-line"><span>Name</span><span>{slip.name}</span></div>
              <div className="rc-line"><span>Salary</span><span>{formatMoney(slip.gross, false)}</span></div>
              <div className="rc-line"><span>Days worked</span><span>{slip.days_worked} / {slip.full_days}</span></div>
              <div className="rc-line"><span>Absent</span><span>−{formatMoney(slip.absent_deduction, false)}</span></div>
              <div className="rc-line"><span>Advance</span><span>−{formatMoney(slip.advance_deduction, false)}</span></div>
              <div className="rc-rule" />
              <div className="rc-total"><span>NET PAY</span><span>{formatMoney(slip.net)}</span></div>
              {slip.advance_outstanding > 0 ? (
                <div className="rc-line"><span>Advance remaining</span><span>{formatMoney(slip.advance_outstanding, false)}</span></div>
              ) : null}
              <div className="rc-foot">Signature ____________</div>
            </div>
            <div className="actions" style={{ width: '100%' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setSlip(null)}>Close</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={printing}
                onClick={async () => {
                  try {
                    setPrinting(true)
                    setError('')
                    await printElement('.print-area', { target: 'receipt' })
                  } catch (e) {
                    setError((e as Error).message)
                  } finally {
                    setPrinting(false)
                  }
                }}
              >
                <Printer size={18} /> {printing ? 'Printing…' : 'Print'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {done ? (
        <div className="scrim" onClick={() => setDone('')}>
          <div className="modal stack" style={{ width: 380, alignItems: 'center', textAlign: 'center' }}>
            <span className="kpi-icon tone-green" style={{ width: 64, height: 64 }}><Check size={30} strokeWidth={2.5} /></span>
            <span className="title">{done}</span>
            <button type="button" className="btn btn-confirm" style={{ width: '100%' }} onClick={() => setDone('')}>OK</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
