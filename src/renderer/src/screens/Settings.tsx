import { useEffect, useState, type JSX } from 'react'
import {
  Check, DatabaseBackup, KeyRound, Percent, Plus, Printer, Receipt as ReceiptIcon, Store, Trash2,
  TriangleAlert, UserRound
} from 'lucide-react'
import { api, type AccountRow, type FeeRule, type LicenseStatus, type SessionUser } from '../lib/api'
import { Activation } from './Activation'
import { AskDialog } from '../components/AskDialog'
import { formatMoney, parseMoney } from '../lib/money'
import {
  DEFAULT_RECEIPT, paperStyle, readReceiptOptions, receiptSettingKeys, setReceiptOptions,
  type ReceiptOptions
} from '../lib/receipt'
import { printElement } from '../lib/print'

const KIND_LABEL: Record<string, string> = {
  cashout: 'Cash Out',
  sendmoney: 'Send Money',
  billpay: 'Bill',
  load: 'Load'
}

const PAGE_MODES = [
  {
    id: 'measured' as const,
    label: 'Cut to the receipt',
    hint: 'Asks the printer for a page exactly as long as the receipt. Nothing is wasted, and this is what most printers want.'
  },
  {
    id: 'printer' as const,
    label: "Printer's own size",
    hint: 'Sends no page size at all and lets the driver use whatever it is set to. Wastes a little paper, but works on drivers that refuse a custom size.'
  },
  {
    id: 'fixed' as const,
    label: 'Fixed length',
    hint: 'Asks for a long fixed page. For drivers that want a real size but will not take an unusual one.'
  },
  {
    id: 'escpos' as const,
    label: 'Direct to printer',
    hint: "Skips the driver and speaks the printer's own language. Cannot clip an edge, wastes no paper, and cuts by itself. Use this when a printer refuses every page size."
  }
]

/** A two-button choice. Bigger targets than a checkbox, and it says what it does. */
function YesNo({
  value,
  onChange,
  yes = 'Show',
  no = 'Hide'
}: {
  value: boolean
  onChange: (v: boolean) => void
  yes?: string
  no?: string
}): JSX.Element {
  return (
    <div className="chip-row">
      <button type="button" className={`chip${value ? ' on' : ''}`} onClick={() => onChange(true)}>
        {yes}
      </button>
      <button type="button" className={`chip${!value ? ' on' : ''}`} onClick={() => onChange(false)}>
        {no}
      </button>
    </div>
  )
}

/**
 * The calibration slip.
 *
 * The ruler is deliberately laid out across the whole roll from x = 0, outside
 * the printable window the rest of the slip respects. Whatever survives on the
 * paper is the printer's real printable strip, readable in millimetres. That is
 * a measurement; everything else about thermal printers is guesswork.
 */
function TestSlip({
  mode,
  rc,
  shopName
}: {
  mode: (typeof PAGE_MODES)[number]
  rc: ReceiptOptions
  shopName: string
}): JSX.Element {
  return (
    <div id={`test-slip-${mode.id}`}>
      <div className="receipt" style={{ ...paperStyle(rc), paddingBottom: '2mm' }}>
        <div className="rc-shop">PRINTER TEST</div>
        <div className="rc-center rc-sm">{shopName}</div>

        <div className="rc-rule" />
        <div className="rc-kv"><span>Roll</span><span>{rc.paperMm} mm</span></div>
        <div className="rc-kv">
          <span>Printing</span>
          <span>{rc.leftMm} to {rc.leftMm + rc.printWidthMm} mm</span>
        </div>
        <div className="rc-kv rc-strong"><span>Page setting</span><span>{mode.label}</span></div>
        <div className="rc-kv">
          <span>Printed</span>
          <span>{new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span>
        </div>

        <div className="rc-rule" />
        <div style={{ border: '1px solid #000', textAlign: 'center', fontWeight: 700, padding: '1mm 0' }}>
          BOTH EDGES MUST SHOW
        </div>
      </div>

      <div style={{ width: `${rc.paperMm}mm`, marginLeft: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            height: '8mm',
            borderBottom: '1px solid #000',
            fontFamily: 'monospace',
            fontSize: '6pt'
          }}
        >
          {Array.from({ length: Math.floor(rc.paperMm / 5) }, (_, i) => i * 5).map((m) => (
            <div
              key={m}
              style={{
                flex: '0 0 5mm',
                height: m % 10 === 0 ? '8mm' : '4mm',
                borderLeft: '1px solid #000',
                position: 'relative'
              }}
            >
              {m % 10 === 0 ? (
                <span style={{ position: 'absolute', left: '0.4mm', top: '0.2mm' }}>{m}</span>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="receipt" style={{ ...paperStyle(rc), paddingTop: '2mm' }}>
        <div className="rc-center rc-sm rc-foot">
          <div className="rc-strong">Read the ruler above</div>
          <div>First number on the paper goes in &quot;Starts at&quot;.</div>
          <div>Last number minus the first goes in &quot;Width&quot;.</div>
          <div style={{ marginTop: '1.5mm' }}>
            This slip printed with: <strong>{mode.label}</strong>
          </div>
        </div>
      </div>
    </div>
  )
}

export function Settings({ user }: { user: SessionUser }): JSX.Element {
  const [shop, setShop] = useState({ name: '', address: '', phone1: '', receipt_footer: '' })
  const [rules, setRules] = useState<FeeRule[]>([])
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [backups, setBackups] = useState<{ name: string; at: string; size: number }[]>([])
  const [users, setUsers] = useState<{ id: number; name: string; role: string; active: number }[]>([])
  const [newUser, setNewUser] = useState<{ name: string; pin: string; role: 'admin' | 'cashier' } | null>(null)
  const [printers, setPrinters] = useState<{ name: string; displayName: string; isDefault: boolean }[]>([])
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [rc, setRc] = useState<ReceiptOptions>(DEFAULT_RECEIPT)
  const [license, setLicense] = useState<LicenseStatus | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [pinFor, setPinFor] = useState<{ id: number; name: string } | null>(null)
  const [newRule, setNewRule] = useState<{
    account_id: number | null
    kind: 'cashout' | 'sendmoney' | 'billpay'
    rate: string
  } | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  const reload = (): void => {
    api.feeRules().then(setRules).catch(() => setRules([]))
    api.backups().then(setBackups).catch(() => setBackups([]))
    api.allUsers().then(setUsers).catch(() => setUsers([]))
    api.printers().then(setPrinters).catch(() => setPrinters([]))
    api
      .settings()
      .then((s) => {
        const map = s as Record<string, string>
        setSettings(map)
        setRc(readReceiptOptions(map))
      })
      .catch(() => undefined)
    api.licenseStatus().then(setLicense).catch(() => undefined)
  }

  useEffect(() => {
    api.getBusiness().then((b) => {
      if (b) setShop({ name: b.name, address: b.address ?? '', phone1: b.phone1 ?? '', receipt_footer: b.receipt_footer ?? '' })
    })
    api.listAccounts().then(setAccounts)
    reload()
  }, [])

  async function act(fn: () => Promise<unknown>, msg: string): Promise<void> {
    try {
      setError('')
      await fn()
      setSaved(msg)
      reload()
      setTimeout(() => setSaved(''), 2500)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const isAdmin = user.role === 'admin'

  // The page setting is remembered per printer: a shop with a Speed-X and a
  // Black Copper on the same counter can need a different answer for each.
  const rcPrinter = settings.receipt_printer ?? ''
  const modeKey = rcPrinter ? `print_page_mode:${rcPrinter}` : 'print_page_mode'
  const pageMode = settings[modeKey] ?? 'measured'

  return (
    <div className="stack-lg" style={{ maxWidth: 900, margin: '0 auto' }}>
      {error ? <div className="error-bar" role="alert"><TriangleAlert size={20} /> {error}</div> : null}
      {saved ? (
        <div className="error-bar" style={{ background: 'var(--green-50)', borderColor: 'var(--green-600)', color: 'var(--green-600)' }}>
          <Check size={20} /> {saved}
        </div>
      ) : null}

      <div className="card stack">
        <span className="title"><Store size={20} style={{ verticalAlign: -3 }} /> Shop</span>
        <div className="field">
          <label htmlFor="sn">Name</label>
          <input id="sn" value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} />
        </div>
        <div className="money-grid" style={{ gridTemplateColumns: '2fr 1fr' }}>
          <div className="field">
            <label htmlFor="sa">Address</label>
            <input id="sa" value={shop.address} onChange={(e) => setShop({ ...shop, address: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="sp">Phone</label>
            <input id="sp" value={shop.phone1} onChange={(e) => setShop({ ...shop, phone1: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="sf">Receipt footer</label>
          <input id="sf" value={shop.receipt_footer} onChange={(e) => setShop({ ...shop, receipt_footer: e.target.value })} placeholder="Thank you!" />
        </div>
        <div className="actions">
          <button type="button" className="btn btn-confirm" onClick={() => act(() => api.saveBusiness(shop), 'Shop details saved')}>
            <Check size={22} strokeWidth={2.5} /> Save
          </button>
        </div>
      </div>

      <div className="card stack">
        <span className="title"><ReceiptIcon size={20} style={{ verticalAlign: -3 }} /> Receipt</span>
        <span className="hint">
          What prints on the paper slip. Press Print on any bill afterwards to see it in the preview.
        </span>

        <div className="field">
          <label>Shop name on the receipt</label>
          <YesNo value={rc.showName} onChange={(v) => setRc({ ...rc, showName: v })} />
        </div>
        <div className="field">
          <label>Address</label>
          <YesNo value={rc.showAddress} onChange={(v) => setRc({ ...rc, showAddress: v })} />
        </div>
        <div className="field">
          <label>Phone number</label>
          <YesNo value={rc.showPhone} onChange={(v) => setRc({ ...rc, showPhone: v })} />
        </div>

        <div className="field">
          <label>Return and exchange note</label>
          <YesNo value={rc.showPolicy} onChange={(v) => setRc({ ...rc, showPolicy: v })} />
        </div>
        {rc.showPolicy ? (
          <>
            <div className="field">
              <label htmlFor="rp1">First line</label>
              <input
                id="rp1"
                value={rc.policy1}
                onChange={(e) => setRc({ ...rc, policy1: e.target.value })}
                placeholder="Exchange within 7 days with this receipt"
              />
            </div>
            <div className="field">
              <label htmlFor="rp2">Second line</label>
              <input
                id="rp2"
                value={rc.policy2}
                onChange={(e) => setRc({ ...rc, policy2: e.target.value })}
                placeholder="Sale items and used sets are not returnable"
              />
            </div>
          </>
        ) : null}

        <div className="field">
          <label>Paper width</label>
          <div className="chip-row">
            {[80, 58].map((w) => (
              <button
                key={w}
                type="button"
                className={`chip${rc.paperMm === w ? ' on' : ''}`}
                onClick={() => setRc({ ...rc, paperMm: w })}
              >
                {w} mm{w === 80 ? ' (3 inch)' : ' (2 inch)'}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Printable area</label>
          <span className="hint" style={{ marginBottom: 'var(--s-2)' }}>
            A thermal printer cannot burn the full width of the roll, and the strip it can reach is
            not in the same place on every model. Press <strong>Test Print</strong> under Printer
            below: it prints a ruler. Read the first and last numbers that came out on the paper and
            enter them here.
          </span>
          <div className="money-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="field">
              <label htmlFor="rcl">Starts at</label>
              <div className="row" style={{ gap: 'var(--s-2)', padding: 0, border: 'none' }}>
                <input
                  id="rcl"
                  className="price-input"
                  style={{ width: 100 }}
                  inputMode="decimal"
                  value={String(rc.leftMm)}
                  onChange={(e) => setRc({ ...rc, leftMm: Math.max(0, Number(e.target.value) || 0) })}
                />
                <span className="label">mm</span>
              </div>
              <span className="hint">First number you can read on the ruler.</span>
            </div>
            <div className="field">
              <label htmlFor="rcw">Width</label>
              <div className="row" style={{ gap: 'var(--s-2)', padding: 0, border: 'none' }}>
                <input
                  id="rcw"
                  className="price-input"
                  style={{ width: 100 }}
                  inputMode="decimal"
                  value={String(rc.printWidthMm)}
                  onChange={(e) =>
                    setRc({ ...rc, printWidthMm: Math.max(20, Number(e.target.value) || 20) })
                  }
                />
                <span className="label">mm</span>
              </div>
              <span className="hint">Last number, minus the first.</span>
            </div>
          </div>
          <span className="hint">
            Prints from {rc.leftMm} mm to {rc.leftMm + rc.printWidthMm} mm across a {rc.paperMm} mm
            roll. Cut off on the left? Raise <em>Starts at</em>. Cut off on the right? Lower{' '}
            <em>Width</em>.
          </span>
        </div>

        <div className="actions">
          <button
            type="button"
            className="btn btn-confirm"
            onClick={() =>
              act(async () => {
                for (const [key, value] of Object.entries(receiptSettingKeys(rc))) {
                  await api.setSetting(key, value)
                }
                // The live copy every preview and print job reads.
                setReceiptOptions(rc)
              }, 'Receipt settings saved')
            }
          >
            <Check size={22} strokeWidth={2.5} /> Save
          </button>
        </div>
      </div>

      <div className="card stack" style={{ gap: 0 }}>
        <span className="title" style={{ paddingBottom: 'var(--s-2)' }}>
          <Percent size={20} style={{ verticalAlign: -3 }} /> Commission Rates
        </span>
        <span className="hint" style={{ paddingBottom: 'var(--s-3)' }}>
          Charged per thousand. On Rs 3,500, "round up" charges for 4 thousand.
        </span>
        {rules.length === 0 ? (
          <div className="empty">
            <Percent size={32} strokeWidth={1.5} />
            <span>No commission rates yet</span>
            <span className="label">Add one for each wallet you take cash out from.</span>
          </div>
        ) : null}
        {rules.map((r) => (
          <div className="row" key={r.id}>
            <span style={{ flex: 1, fontWeight: 600 }}>
              {accounts.find((a) => a.id === r.account_id)?.name ?? 'Sab'} · {KIND_LABEL[r.kind] ?? r.kind}
            </span>
            <span className="label">Rs</span>
            <input
              className="price-input"
              style={{ width: 110 }}
              defaultValue={(r.rate / 100).toString()}
              disabled={!isAdmin}
              onBlur={(e) =>
                act(() => api.saveFeeRule({ ...r, rate: parseMoney(e.target.value) }), 'Rate updated')
              }
              aria-label="Rate"
            />
            <span className="label" style={{ width: 90 }}>per 1000</span>
            <select
              value={r.rounding}
              disabled={!isAdmin}
              onChange={(e) => act(() => api.saveFeeRule({ ...r, rounding: e.target.value as FeeRule['rounding'] }), 'Rate updated')}
              style={{ height: 44, border: '1px solid var(--border)', borderRadius: 'var(--r-control)', font: 'inherit', padding: '0 var(--s-2)' }}
            >
              <option value="block_up">Round up</option>
              <option value="exact">Exact amount</option>
              <option value="block_down">Round down</option>
            </select>
            {isAdmin ? (
              <button
                type="button"
                className="qty-btn"
                aria-label="Remove rate"
                onClick={() => act(() => api.deleteFeeRule(r.id), 'Rate removed')}
              >
                <Trash2 size={16} color="var(--red-600)" />
              </button>
            ) : null}
          </div>
        ))}
        {!isAdmin ? <span className="hint">Only the owner can change these rates.</span> : null}
      </div>

      <div className="card stack">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)' }}>
          <span className="title" style={{ flex: 1 }}>
            <UserRound size={20} style={{ verticalAlign: -3 }} /> Users & Access
          </span>
          {isAdmin ? (
            <button type="button" className="btn btn-primary" onClick={() => setNewUser({ name: '', pin: '', role: 'cashier' })}>
              <Plus size={22} strokeWidth={2.5} /> New User
            </button>
          ) : null}
        </div>
        <span className="hint">
          Give each member of staff their own PIN. A cashier can only sell. Cost prices, profit and reports are the owner’s alone.
        </span>
        {users.map((u) => (
          <div className="row" key={u.id}>
            <span className={`tile-icon tone-${u.role === 'admin' ? 'amber' : 'blue'}`} style={{ width: 44, height: 44 }}>
              <UserRound size={22} />
            </span>
            <span style={{ flex: 1, fontWeight: 600 }}>{u.name}</span>
            <span className="pill ok">{u.role === 'admin' ? 'Owner' : 'Cashier'}</span>
            {isAdmin ? (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 44 }}
                  onClick={() => setPinFor({ id: u.id, name: u.name })}
                >
                  <KeyRound size={18} /> PIN
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 44, color: u.active ? 'var(--red-600)' : 'var(--green-600)' }}
                  onClick={() => act(() => api.setUserActive(u.id, u.active !== 1), u.active ? 'Suspended' : 'Restored')}
                >
                  {u.active ? 'Close' : 'Restore'}
                </button>
              </>
            ) : null}
          </div>
        ))}
      </div>

      {newUser ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 480 }}>
            <span className="title">New User</span>
            <div className="field">
              <label htmlFor="un">Name</label>
              <input id="un" value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} autoFocus />
            </div>
            <div className="field">
              <label htmlFor="up">4-Digit PIN</label>
              <input
                id="up"
                className="money"
                maxLength={4}
                inputMode="numeric"
                value={newUser.pin}
                onChange={(e) => setNewUser({ ...newUser, pin: e.target.value.replace(/\D/g, '') })}
              />
            </div>
            <div className="field">
              <label>Role</label>
              <div className="chip-row">
                <button type="button" className={`chip${newUser.role === 'cashier' ? ' on' : ''}`} onClick={() => setNewUser({ ...newUser, role: 'cashier' })}>
                  Cashier — only bechna
                </button>
                <button type="button" className={`chip${newUser.role === 'admin' ? ' on' : ''}`} onClick={() => setNewUser({ ...newUser, role: 'admin' })}>
                  Owner — full access
                </button>
              </div>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setNewUser(null)}>Cancel</button>
              <button
                type="button"
                className="btn btn-confirm"
                disabled={!newUser.name.trim() || newUser.pin.length !== 4}
                onClick={() =>
                  act(async () => {
                    await api.createUser(newUser.name, newUser.pin, newUser.role === 'admin' ? 1 : 2)
                    setNewUser(null)
                  }, 'User created')
                }
              >
                <Check size={22} strokeWidth={2.5} /> Save
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="card stack">
        <div className="card-head">
          <KeyRound size={18} />
          <h2>Licence</h2>
          <span className="grow" />
          <span className={`pill ${license?.state === 'licensed' ? 'ok' : license?.state === 'trial' ? 'warn' : 'bad'}`}>
            {license?.state === 'licensed'
              ? 'Activated'
              : license?.state === 'trial'
                ? `Trial · ${license.daysLeft} ${license.daysLeft === 1 ? 'day' : 'days'} left`
                : 'Not activated'}
          </span>
        </div>
        <table className="dt">
          <tbody>
            <tr>
              <td>Licensed to</td>
              <td className="num">{license?.shop ?? '—'}</td>
            </tr>
            <tr>
              <td>Expires</td>
              <td className="num">{license?.expires ?? (license?.state === 'licensed' ? 'Never' : '—')}</td>
            </tr>
            <tr>
              <td>Computer ID</td>
              <td className="num mono">{license?.machineId ?? '—'}</td>
            </tr>
          </tbody>
        </table>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => setShowKey(true)}>
            <KeyRound size={18} /> {license?.state === 'licensed' ? 'Change Product Key' : 'Enter Product Key'}
          </button>
        </div>
      </div>

      {pinFor ? (
        <AskDialog
          title={`New PIN for ${pinFor.name}`}
          label="4-digit PIN"
          hint="They will use this to sign in from now on."
          numeric
          maxLength={4}
          confirmText="Change PIN"
          onCancel={() => setPinFor(null)}
          onSubmit={(pin) => {
            void act(() => api.changePin(pinFor.id, pin), 'PIN changed')
            setPinFor(null)
          }}
        />
      ) : null}

      {showKey ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <Activation
            status={license}
            onActivated={(s) => {
              setLicense(s)
              setShowKey(false)
              setSaved('Software activated')
            }}
            onClose={() => setShowKey(false)}
          />
        </div>
      ) : null}

      <div className="card stack">
        <span className="title"><Printer size={20} style={{ verticalAlign: -3 }} /> Printer</span>
        <span className="hint">
          Every printer installed on this computer is listed. Pick one for receipts and one for
          labels, and printing goes straight to it with no dialog. They can be the same machine.
        </span>

        {(['receipt_printer', 'label_printer'] as const).map((key) => (
          <div className="field" key={key}>
            <label>{key === 'receipt_printer' ? 'Receipt printer' : 'Label printer'}</label>
            <div className="chip-row">
              {printers.map((pr) => (
                <button
                  key={pr.name}
                  type="button"
                  className={`chip${settings[key] === pr.name ? ' on' : ''}`}
                  onClick={() =>
                    act(async () => {
                      await api.setSetting(key, pr.name)
                      setSettings((s) => ({ ...s, [key]: pr.name }))
                    }, 'Printer set')
                  }
                >
                  {pr.displayName}
                  {pr.isDefault ? ' (Windows default)' : ''}
                </button>
              ))}
              {printers.length === 0 ? (
                <span className="label">
                  No printers found. Connect one and install its driver, then reopen Settings.
                </span>
              ) : null}
            </div>
            {settings[key] && !printers.some((p) => p.name === settings[key]) ? (
              <span className="hint" style={{ color: 'var(--red-600)' }}>
                The saved printer &quot;{settings[key]}&quot; is not connected right now. Pick another
                one, or plug it back in.
              </span>
            ) : null}
          </div>
        ))}

        <div className="field">
          <label>How the page is sent{rcPrinter ? ` to ${rcPrinter}` : ''}</label>
          <div className="chip-row">
            {PAGE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chip${pageMode === m.id ? ' on' : ''}`}
                onClick={() =>
                  act(async () => {
                    await api.setSetting(modeKey, m.id)
                    setSettings((s) => ({ ...s, [modeKey]: m.id }))
                  }, `Page setting: ${m.label}`)
                }
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="hint">
            {PAGE_MODES.find((m) => m.id === pageMode)?.hint}
            {rcPrinter
              ? ' This is remembered for each printer, so two printers can be set differently.'
              : ' Pick a receipt printer above to set this for it.'}
          </span>
        </div>

        <div className="field">
          <label>Check a printer</label>
          <div className="actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                act(
                  () => printElement(`#test-slip-${pageMode}`, { target: 'receipt' }),
                  'Test slip sent to the printer'
                )
              }
            >
              <Printer size={20} /> Test Print
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                act(async () => {
                  // One slip per mode, each stamped with the mode that produced
                  // it. Whichever comes out readable is the one to select, which
                  // beats changing a setting and reprinting once per guess.
                  //
                  // A mode that errors does not stop the rest: the whole point
                  // is to find the one that works, and the ones that fail are
                  // the expected half of the answer.
                  const failed: string[] = []
                  for (const m of PAGE_MODES) {
                    try {
                      await printElement(`#test-slip-${m.id}`, {
                        target: 'receipt',
                        pageMode: m.id
                      })
                    } catch (e) {
                      failed.push(`${m.label} — ${(e as Error).message}`)
                    }
                  }
                  if (failed.length === PAGE_MODES.length) throw new Error(failed[0])
                }, 'A slip sent for every setting')
              }
            >
              Try Every Setting
            </button>
          </div>
          <span className="hint">
            The slip carries a ruler for setting the printable area, and says which page setting
            printed it. If a printer feeds a short blank strip and cuts, use
            <strong> Try Every Setting</strong> and keep whichever one comes out readable.
          </span>
        </div>

        <div className="field">
          <label>Print the receipt automatically?</label>
          <div className="chip-row">
            <button
              type="button"
              className={`chip${settings.auto_print_receipt === 'true' ? ' on' : ''}`}
              onClick={() =>
                act(async () => {
                  await api.setSetting('auto_print_receipt', 'true')
                  setSettings((s) => ({ ...s, auto_print_receipt: 'true' }))
                }, 'Auto-print on')
              }
            >
              Yes
            </button>
            <button
              type="button"
              className={`chip${settings.auto_print_receipt !== 'true' ? ' on' : ''}`}
              onClick={() =>
                act(async () => {
                  await api.setSetting('auto_print_receipt', 'false')
                  setSettings((s) => ({ ...s, auto_print_receipt: 'false' }))
                }, 'Auto-print off')
              }
            >
              No — I'll press print
            </button>
          </div>
        </div>
      </div>

      <div className="card stack">
        <span className="title"><DatabaseBackup size={20} style={{ verticalAlign: -3 }} /> Backup</span>
        <span className="hint">
          A backup is taken automatically each day.
        </span>
        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="btn btn-primary" onClick={() => act(() => api.backupNow(), 'Backup created')}>
            <DatabaseBackup size={20} /> Back Up Now
          </button>
        </div>
        <div className="stack" style={{ gap: 0 }}>
          {backups.slice(0, 6).map((b) => (
            <div className="row" key={b.name}>
              <span style={{ flex: 1 }} className="mono" >{b.name}</span>
              <span className="label">{new Date(b.at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span>
              <span className="label" style={{ width: 90, textAlign: 'right' }}>{Math.round(b.size / 1024)} KB</span>
            </div>
          ))}
          {backups.length === 0 ? <span className="label">No backups yet</span> : null}
        </div>
      </div>

      {/* The test slip. Parked off-screen rather than hidden, because a display:
          none element has no layout and the printer would be handed nothing.
          The wrapper does the hiding so the slip's own inline style carries
          only the paper geometry into the print window. */}
      {/* One calibration slip per page setting. Parked off-screen rather than
          hidden, because a display:none element has no layout and the printer
          would be handed nothing. The wrapper does the hiding, so each slip's
          own inline style carries only the paper geometry into the print
          window. */}
      <div style={{ position: 'fixed', left: -10000, top: 0 }} aria-hidden="true">
        {PAGE_MODES.map((m) => (
          <TestSlip key={m.id} mode={m} rc={rc} shopName={shop.name || 'Haberry POS'} />
        ))}
      </div>
    </div>
  )
}
