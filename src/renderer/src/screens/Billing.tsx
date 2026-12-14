import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import {
  Banknote, Check, Minus, PauseCircle, Plus, Printer, ScanLine, Trash2, TriangleAlert,
  UserRound, Users, Wallet, X, Clock, Trash, PackageX, CalendarClock
} from 'lucide-react'
import { CustomerPicker } from '../components/CustomerPicker'
import { Receipt, type ReceiptData, type ShopInfo } from '../components/Receipt'
import { printElement } from '../lib/print'
import { PrintPreview } from '../components/PrintPreview'
import { api, canSeeMoney, type AccountRow, type Customer, type SellableItem, type SessionUser } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'
import { PinPrompt } from '../components/PinPrompt'

interface Line {
  key: string
  product_id: number | null
  handset_unit_id: number | null
  /** A handset is one specific unit, so its quantity can never change. */
  serial: boolean
  name: string
  qty: number
  unit_price: number
  original_price: number
  min_price: number
  /** Carried so a below-cost sale can be flagged. Shown to the owner only. */
  cost: number
}

export function Billing({
  user,
  shop,
  onDone
}: {
  user: SessionUser
  shop: ShopInfo
  onDone: () => void
}): JSX.Element {
  const [products, setProducts] = useState<SellableItem[]>([])
  const [search, setSearch] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [paying, setPaying] = useState(false)
  const [pinFor, setPinFor] = useState<{ key: string; price: number } | null>(null)
  const [error, setError] = useState('')
  const [accountNames, setAccountNames] = useState<Record<number, string>>({})
  const [autoPrint, setAutoPrint] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [pickingCustomer, setPickingCustomer] = useState(false)
  const [held, setHeld] = useState<{ id: number; label: string; payload: string; created_at: string }[]>([])
  const [showHeld, setShowHeld] = useState(false)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [done, setDone] = useState<ReceiptData | null>(null)
  const scanRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // One list: catalogue items and handsets still in stock.
    api.sellable(search).then(setProducts).catch(() => setProducts([]))
  }, [search])

  useEffect(() => {
    api
      .listAccounts()
      .then((list) => setAccountNames(Object.fromEntries(list.map((a) => [a.id, a.name]))))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    api.settings().then((s) => setAutoPrint(s.auto_print_receipt === 'true')).catch(() => undefined)
  }, [])

  const loadHeld = useCallback(() => {
    api.heldBills().then(setHeld).catch(() => setHeld([]))
  }, [])
  useEffect(loadHeld, [loadHeld])

  // The scanner is just a keyboard, so the barcode field has to catch what it
  // types — but it must never fight the cashier for focus. Grabbing focus back
  // on blur made every other field unclickable, so instead: only take focus
  // when the user is not already typing somewhere.
  const isTyping = (): boolean => {
    const el = document.activeElement as HTMLElement | null
    return (
      !!el &&
      el !== scanRef.current &&
      (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
    )
  }

  const refocus = useCallback(() => {
    if (!isTyping()) scanRef.current?.focus()
  }, [])

  const owner = canSeeMoney(user)
  const busy = paying || pinFor !== null || done !== null || pickingCustomer || showHeld || blocked !== null

  useEffect(() => {
    if (!busy) refocus()
  }, [busy, refocus])

  // A scan can start while focus sits on a button or nothing at all. The first
  // printable key hands focus to the barcode field, and the character itself
  // still lands there — so scanning works from anywhere on the screen without
  // the field ever holding focus hostage.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (busy || isTyping()) return
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // A scan that starts while focus is elsewhere is a new scan, so the box
        // is emptied first. Otherwise it appends to whatever half-typed search
        // was abandoned earlier and the barcode silently fails to match.
        if (document.activeElement !== scanRef.current) setSearch('')
        scanRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy])

  const addProduct = useCallback((p: SellableItem) => {
    // Nothing with a zero count goes on a bill. Selling stock the system says
    // is finished is how a count drifts and never comes back.
    if (p.kind === 'product' && p.qty <= 0) {
      setBlocked(p.name)
      return
    }
    setLines((ls) => {
      const handset = p.kind === 'handset'
      // The same phone cannot be sold twice on one bill.
      if (handset && ls.some((l) => l.handset_unit_id === p.id)) return ls
      const found = !handset && ls.find((l) => l.product_id === p.id && l.unit_price === p.sale_price)
      if (found) return ls.map((l) => (l === found ? { ...l, qty: l.qty + 1 } : l))
      return [
        ...ls,
        {
          key: `${p.kind}-${p.id}-${Date.now()}`,
          product_id: handset ? null : p.id,
          handset_unit_id: handset ? p.id : null,
          serial: handset,
          name: handset && p.subtitle ? `${p.name} (${p.subtitle})` : p.name,
          qty: 1,
          unit_price: p.sale_price,
          original_price: p.sale_price,
          min_price: p.min_sale_price,
          cost: p.cost
        }
      ]
    })
  }, [])

  async function onScanEnter(): Promise<void> {
    const code = search.trim()
    if (!code) return

    // An IMEI is the barcode on a phone box, so it is checked the same way.
    const phone = await api.byImei(code)
    if (phone) {
      addProduct(phone)
      setSearch('')
      return
    }

    const hit = await api.byBarcode(code)
    if (hit) {
      addProduct({
        kind: 'product',
        id: hit.id,
        name: hit.name,
        subtitle: hit.category_name,
        sale_price: hit.sale_price,
        min_sale_price: hit.min_sale_price,
        cost: hit.avg_cost,
        qty: hit.qty,
        unit: hit.unit
      })
      setSearch('')
      return
    }
    // No barcode match: if the search narrowed to exactly one product, that is
    // almost certainly the one meant.
    if (products.length === 1) {
      addProduct(products[0])
      setSearch('')
    }
  }

  const setQty = (key: string, delta: number): void =>
    setLines((ls) =>
      ls.flatMap((l) => (l.key === key ? (l.qty + delta <= 0 ? [] : [{ ...l, qty: l.qty + delta }]) : [l]))
    )

  function setPrice(key: string, text: string): void {
    const price = parseMoney(text)
    const line = lines.find((l) => l.key === key)
    if (!line) return
    // The floor guard: below min_sale_price the owner has to approve it.
    if (line.min_price > 0 && price < line.min_price && price > 0) {
      setPinFor({ key, price })
      return
    }
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, unit_price: price } : l)))
  }

  const subtotal = useMemo(() => lines.reduce((s, l) => s + l.qty * l.unit_price, 0), [lines])
  const total = subtotal
  // Every rupee of discount is a line price, and every line price is checked
  // against that product's floor. A bill-level discount would go around that
  // guard entirely, so there isn't one.
  const saved = useMemo(
    () => lines.reduce((s, l) => s + Math.max(l.original_price - l.unit_price, 0) * l.qty, 0),
    [lines]
  )

  function reset(): void {
    setLines([])
    setSearch('')
    setError('')
    setCustomer(null)
  }

  async function hold(): Promise<void> {
    if (lines.length === 0) return
    const label = customer ? `${customer.name} · ${formatMoney(total)}` : `${lines.length} items · ${formatMoney(total)}`
    await api.holdBill(label, { lines, customer }, user.id)
    reset()
    loadHeld()
  }

  /**
   * Opens a parked bill. Anything already on the counter is parked first rather
   * than thrown away — the cashier never loses a bill by tapping the wrong row.
   */
  async function recall(h: { id: number; payload: string }): Promise<void> {
    if (lines.length > 0) await hold()
    const data = JSON.parse(h.payload) as { lines: Line[]; customer?: Customer | null }
    setLines(data.lines ?? [])
    setCustomer(data.customer ?? null)
    await api.releaseHeld(h.id)
    setShowHeld(false)
    loadHeld()
  }

  return (
    <div className="counter">
      <div className="counter-left">
        <div style={{ position: 'relative' }}>
          <ScanLine
            size={22}
            style={{ position: 'absolute', left: 14, top: 17, color: 'var(--blue-700)', pointerEvents: 'none' }}
          />
          <input
            ref={scanRef}
            className="scan-input"
            style={{ paddingLeft: 46 }}
            value={search}
            placeholder="Scan barcode or type item name"
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void onScanEnter()
            }}
            aria-label="Barcode or item"
          />
        </div>

        <div className="product-grid">
          {products.map((p) => (
            <button
              key={`${p.kind}-${p.id}`}
              type="button"
              className={`product-card${p.kind === 'handset' ? ' is-handset' : ''}${
                p.kind === 'product' && p.qty <= 0 ? ' is-out' : ''
              }`}
              onClick={() => addProduct(p)}
            >
              <span className="pname">{p.name}</span>
              <span className={`pqty${p.qty <= 0 ? ' out' : ''}`}>
                {p.kind === 'handset' ? p.subtitle : p.qty <= 0 ? 'Out of stock' : `${p.qty} ${p.unit}`}
              </span>
              <span className="pprice">
                {formatMoney(p.sale_price)}
                {/* The floor, on the card. A salesman negotiating needs to know
                    where the line is before the price is typed, not after the
                    PIN prompt tells them they crossed it. */}
                {p.min_sale_price > 0 && p.min_sale_price < p.sale_price ? (
                  <span className="pmin">min {formatMoney(p.min_sale_price)}</span>
                ) : null}
              </span>
            </button>
          ))}
          {products.length === 0 ? (
            <div className="label" style={{ gridColumn: '1 / -1', padding: 'var(--s-8)', textAlign: 'center' }}>
              No items found — add them under Items
            </div>
          ) : null}
        </div>
      </div>

      <div className="counter-right">
        <button
          type="button"
          className="customer-strip"
          onClick={() => setPickingCustomer(true)}
          aria-label="Customer chunein"
        >
          <UserRound size={20} />
          <span style={{ flex: 1, textAlign: 'left', fontWeight: customer ? 600 : 400 }}>
            {customer ? customer.name : 'Customer (optional)'}
          </span>
          {customer?.balance ? (
            <span className="money-md" style={{ color: 'var(--red-600)', fontSize: 17 }}>
              {formatMoney(customer.balance)}
            </span>
          ) : null}
          {customer ? (
            <span
              className="qty-btn"
              style={{ width: 32, height: 32 }}
              onClick={(e) => {
                e.stopPropagation()
                setCustomer(null)
              }}
            >
              <X size={16} />
            </span>
          ) : null}
        </button>

        {lines.length === 0 ? (
          <div className="empty-bill">
            <ScanLine size={40} strokeWidth={1.5} />
            <span>No items yet</span>
          </div>
        ) : (
          <div className="bill-lines">
            {lines.map((l) => (
              <div className="bill-line" key={l.key}>
                <div>
                  <div className="lname">
                    {l.name}
                    {owner && l.cost > 0 && l.unit_price < l.cost ? (
                      <span className="pill bad" style={{ marginLeft: 8 }}>
                        Loss {formatMoney((l.cost - l.unit_price) * l.qty)}
                      </span>
                    ) : null}
                  </div>
                  <div className="lmeta">
                    {l.serial ? (
                      /* A handset is one specific unit. Letting the quantity
                         move would sell the same IMEI twice on one bill. */
                      <span className="pill ok" style={{ marginRight: 4 }}>1 set</span>
                    ) : (
                      <>
                        <button className="qty-btn" type="button" onClick={() => setQty(l.key, -1)} aria-label="Less">
                          <Minus size={18} />
                        </button>
                        <span className="money-md" style={{ minWidth: 32, textAlign: 'center' }}>
                          {l.qty}
                        </span>
                        <button className="qty-btn" type="button" onClick={() => setQty(l.key, 1)} aria-label="More">
                          <Plus size={18} />
                        </button>
                      </>
                    )}
                    <input
                      className={`price-input${l.unit_price !== l.original_price ? ' negotiated' : ''}`}
                      defaultValue={(l.unit_price / 100).toString()}
                      key={`${l.key}-${l.unit_price}`}
                      onBlur={(e) => setPrice(l.key, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      }}
                      aria-label={`${l.name} price`}
                    />
                    {/* The floor stays on the line while the price is being
                        typed — the moment it actually matters. */}
                    {l.min_price > 0 ? (
                      <span className={`line-min${l.unit_price < l.min_price ? ' under' : ''}`}>
                        min {formatMoney(l.min_price)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 'var(--s-2)' }}>
                  <span className="money-md">{formatMoney(l.qty * l.unit_price)}</span>
                  <button
                    className="qty-btn"
                    type="button"
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    aria-label="Remove"
                  >
                    <Trash2 size={18} color="var(--red-600)" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="stack" style={{ gap: 'var(--s-3)' }}>
          {saved > 0 ? (
            <div style={{ color: 'var(--green-600)', fontWeight: 600, textAlign: 'right' }}>
              Saved {formatMoney(saved)}
            </div>
          ) : null}

          <div className="total-row">
            <span className="title">TOTAL</span>
            <span className="money-xl">{formatMoney(total)}</span>
          </div>

          {error ? (
            <div className="error-bar" role="alert">
              <TriangleAlert size={20} /> {error}
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: 'var(--s-3)' }}>
            <button type="button" className="btn btn-ghost" onClick={hold} disabled={lines.length === 0}>
              <PauseCircle size={20} /> Hold
            </button>
            {held.length > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={() => setShowHeld(true)}>
                <Clock size={20} /> Held
                <span className="count-badge">{held.length}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-confirm"
              style={{ flex: 1 }}
              disabled={lines.length === 0}
              onClick={() => setPaying(true)}
            >
              <Check size={22} strokeWidth={2.5} /> Take Payment
            </button>
          </div>
        </div>
      </div>

      {blocked ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 420, alignItems: 'center', textAlign: 'center' }}>
            <span className="kpi-icon tone-red" style={{ width: 64, height: 64 }}>
              <PackageX size={30} strokeWidth={2} />
            </span>
            <span className="title">Out of stock</span>
            <span className="money-md">{blocked}</span>
            <span className="label">
              This item shows zero in stock, so it cannot be added to the bill.
              Correct the count under Items if the shelf says otherwise.
            </span>
            <button type="button" className="btn btn-confirm" style={{ width: '100%' }} onClick={() => setBlocked(null)}>
              OK
            </button>
          </div>
        </div>
      ) : null}

      {showHeld ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 520 }}>
            <span className="title">Held Bills</span>
            <div className="stack" style={{ gap: 0, maxHeight: 380, overflowY: 'auto' }}>
              {held.map((h) => (
                <div className="row" key={h.id}>
                  <span className="tile-icon" style={{ width: 44, height: 44 }}>
                    <Clock size={22} />
                  </span>
                  <span style={{ flex: 1 }}>
                    <span style={{ fontWeight: 600, display: 'block' }}>{h.label}</span>
                    <span className="label">
                      {new Date(h.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </span>
                  <button type="button" className="btn btn-primary" style={{ minHeight: 44 }} onClick={() => void recall(h)}>
                    Open
                  </button>
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={async () => {
                      await api.releaseHeld(h.id)
                      loadHeld()
                    }}
                    aria-label="Remove"
                  >
                    <Trash size={18} color="var(--red-600)" />
                  </button>
                </div>
              ))}
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowHeld(false)}>Close</button>
            </div>
          </div>
        </div>
      ) : null}

      {pickingCustomer ? (
        <CustomerPicker
          onPick={(c) => {
            setCustomer(c)
            setPickingCustomer(false)
          }}
          onClose={() => setPickingCustomer(false)}
        />
      ) : null}

      {pinFor ? (
        <PinPrompt
          reason={`Price is below the minimum (${formatMoney(
            lines.find((l) => l.key === pinFor.key)?.min_price ?? 0
          )})`}
          onOk={() => {
            setLines((ls) => ls.map((l) => (l.key === pinFor.key ? { ...l, unit_price: pinFor.price } : l)))
            setPinFor(null)
          }}
          onCancel={() => setPinFor(null)}
        />
      ) : null}

      {paying ? (
        <PayModal
          total={total}
          customer={customer}
          onPickCustomer={() => setPickingCustomer(true)}
          onCancel={() => setPaying(false)}
          onConfirm={async (payments, cash, installment, creditNote) => {
            try {
              const res = await api.recordSale(
                {
                  lines: lines.map((l) => ({
                    product_id: l.product_id,
                    handset_unit_id: l.handset_unit_id,
                    name: l.name,
                    qty: l.qty,
                    unit_price: l.unit_price,
                    original_price: l.original_price,
                    discount: 0
                  })),
                  payments,
                  bill_discount: 0,
                  round_off: 0,
                  customer_id: customer?.id ?? null,
                  installment: installment ?? null,
                  credit_note: creditNote ?? null
                },
                user.id
              )
              setPaying(false)
              // Captured before the bill is cleared, so the receipt can still
              // be printed after the counter has moved on.
              setDone({
                no: res.no,
                at: new Date(),
                lines: lines.map((l) => ({
                  name: l.name,
                  qty: l.qty,
                  unit_price: l.unit_price,
                  original_price: l.original_price
                })),
                subtotal,
                discount: 0,
                total: res.total,
                payments: payments.map((p) => ({
                  name: p.is_credit ? 'Credit' : (p.account_id ? accountNames[p.account_id] : null) ?? 'Cash',
                  amount: p.amount
                })),
                cashier: user.name,
                customer: customer?.name ?? null,
                tendered: cash?.tendered ?? null,
                change: cash?.change ?? null
              })
              reset()
            } catch (e) {
              setPaying(false)
              setError((e as Error).message)
            }
          }}
        />
      ) : null}

      {done && autoPrint ? <AutoPrint onFail={setError} /> : null}

      {done ? (
        <div className="scrim">
          <div className="modal stack" style={{ alignItems: 'center', width: 380, textAlign: 'center' }}>
            <span className="tile-icon" style={{ background: 'var(--green-50)', color: 'var(--green-600)', width: 64, height: 64 }}>
              <Check size={34} strokeWidth={2.5} />
            </span>
            <span className="money-xl">{formatMoney(done.total)}</span>
            <span className="label">Bill #{done.no} ho gaya</span>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => setPreviewing(true)}
            >
              <Printer size={22} strokeWidth={2.5} /> Print Receipt
            </button>
            <button type="button" className="btn btn-confirm" style={{ width: '100%' }} onClick={() => setDone(null)}>
              Next Customer
            </button>
            <button type="button" className="btn btn-ghost" style={{ width: '100%' }} onClick={onDone}>
              Home
            </button>
          </div>
          <Receipt data={done} shop={shop} />
        </div>
      ) : null}

      {previewing && done ? (
        <PrintPreview
          title="Receipt"
          onPrint={() => printElement('.print-area', { target: 'receipt' })}
          onClose={() => setPreviewing(false)}
        >
          <Receipt data={done} shop={shop} inline />
        </PrintPreview>
      ) : null}
    </div>
  )
}

/**
 * Fires the receipt once the confirmation is on screen, so the printed copy is
 * already coming out while the cashier hands over the change.
 */
function AutoPrint({ onFail }: { onFail: (message: string) => void }): null {
  useEffect(() => {
    const t = setTimeout(() => {
      printElement('.print-area', { target: 'receipt' }).catch((e: Error) => {
        // Silent failure is worse than none: the cashier would hand over
        // change believing a receipt had printed.
        console.error('[print] auto print failed', e.message)
        onFail(e.message)
      })
    }, 60)
    return () => clearTimeout(t)
  }, [onFail])
  return null
}

/**
 * Payment. One tap in the common case: cash is already selected, the amount is
 * already the whole bill, so the cashier only types what the customer handed
 * over. Splitting across accounts is there when needed, but it is not the
 * shape of the everyday sale and should not look like it.
 */
function PayModal({
  total,
  customer,
  onPickCustomer,
  onConfirm,
  onCancel
}: {
  total: number
  customer: Customer | null
  onPickCustomer: () => void
  onConfirm: (
    payments: { account_id: number | null; amount: number; is_credit?: boolean }[],
    cash?: { tendered: number; change: number },
    installment?: { months: number; markup: number; due_day: number },
    creditNote?: string
  ) => void
  onCancel: () => void
}): JSX.Element {
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [selected, setSelected] = useState<number | 'credit' | 'installment' | null>(null)
  const [advance, setAdvance] = useState('')
  const [months, setMonths] = useState('6')
  const [interest, setInterest] = useState('')
  const [dueDay, setDueDay] = useState(String(new Date().getDate()))
  const [creditNote, setCreditNote] = useState('')
  const [splitting, setSplitting] = useState(false)
  const [split, setSplit] = useState<Record<number, number>>({})
  const [credit, setCredit] = useState(0)
  const [tendered, setTendered] = useState('')

  useEffect(() => {
    api.listAccounts().then((list) => {
      setAccounts(list)
      const cash = list.find((a) => a.is_default_cash === 1) ?? list.find((a) => a.kind === 'cash') ?? list[0]
      if (cash) setSelected(cash.id)
    })
  }, [])

  const cashAccount = accounts.find((a) => a.is_default_cash === 1) ?? accounts.find((a) => a.kind === 'cash')
  const selectedAccount = typeof selected === 'number' ? accounts.find((a) => a.id === selected) : undefined

  const onPlan = selected === 'installment'
  const advanceAmount = onPlan ? Math.min(parseMoney(advance), total) : 0
  const financed = onPlan ? total - advanceAmount : 0
  const interestAmount = onPlan ? parseMoney(interest) : 0
  const planTotal = financed + interestAmount
  const planMonths = Math.max(1, Number(months || 1))
  // Rounded up to whole rupees — nobody pays an instalment in paisa. The last
  // due absorbs the difference so the plan still totals exactly.
  const monthly = onPlan && planMonths > 0 ? Math.ceil(planTotal / planMonths / 100) * 100 : 0

  // In the simple case the whole bill goes to the selected method. On a plan,
  // only the advance is taken now.
  const cashAmount = splitting
    ? cashAccount
      ? (split[cashAccount.id] ?? 0)
      : 0
    : onPlan
      ? advanceAmount
      : selectedAccount?.kind === 'cash'
        ? total
        : 0

  // An instalment plan is credit too — it needs a customer for the same reason.
  const creditAmount = splitting ? credit : selected === 'credit' ? total : onPlan ? financed : 0

  const assigned = splitting ? Object.values(split).reduce((s, v) => s + v, 0) + credit : total
  const remaining = total - assigned

  const given = parseMoney(tendered)
  const change = given > 0 ? given - cashAmount : 0
  const notEnough = given > 0 && change < 0

  // Round up to the notes a customer would actually hand over. Fixed amounts
  // are useless above a few thousand — on a Rs 41,000 phone the only option
  // offered was the exact figure.
  const roundUp = (v: number, step: number): number => Math.ceil(v / step) * step
  const quick = [...new Set([
    cashAmount,
    roundUp(cashAmount, 100_00),
    roundUp(cashAmount, 500_00),
    roundUp(cashAmount, 1000_00),
    roundUp(cashAmount, 5000_00)
  ])]
    .filter((v) => v >= cashAmount)
    .slice(0, 4)
  const canConfirm =
    remaining === 0 &&
    !notEnough &&
    (creditAmount === 0 || !!customer) &&
    selected !== null &&
    (!onPlan || (planMonths >= 1 && financed > 0))

  const payments = (): { account_id: number | null; amount: number; is_credit?: boolean }[] =>
    onPlan
      ? [
          ...(advanceAmount > 0 && cashAccount ? [{ account_id: cashAccount.id, amount: advanceAmount }] : []),
          { account_id: null, amount: financed, is_credit: true }
        ]
      : splitting
      ? [
          ...Object.entries(split)
            .filter(([, amt]) => amt > 0)
            .map(([id, amount]) => ({ account_id: Number(id), amount })),
          ...(credit > 0 ? [{ account_id: null, amount: credit, is_credit: true }] : [])
        ]
      : selected === 'credit'
        ? [{ account_id: null, amount: total, is_credit: true }]
        : [{ account_id: selected as number, amount: total }]

  return (
    <div className="scrim" role="dialog" aria-modal="true">
      <div className="modal stack" style={{ width: 560, gap: 'var(--s-3)' }}>
        <div className="total-row" style={{ borderTop: 'none', paddingTop: 0 }}>
          <span className="title">TOTAL</span>
          <span className="money-xl">{formatMoney(total)}</span>
        </div>

        {!splitting ? (
          <>
            <div className="pay-grid">
              {accounts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`pay-option${selected === a.id ? ' on' : ''}`}
                  onClick={() => setSelected(a.id)}
                >
                  {a.kind === 'cash' ? <Banknote size={22} /> : <Wallet size={22} />}
                  {a.name}
                </button>
              ))}
              <button
                type="button"
                className={`pay-option dashed${selected === 'credit' ? ' on' : ''}`}
                onClick={() => setSelected('credit')}
              >
                <Users size={22} /> Credit
              </button>
              <button
                type="button"
                className={`pay-option dashed${selected === 'installment' ? ' on' : ''}`}
                onClick={() => setSelected('installment')}
              >
                <CalendarClock size={22} /> Installments
              </button>
            </div>
            <button type="button" className="link-btn" onClick={() => setSplitting(true)}>
              Split across accounts?
            </button>
          </>
        ) : (
          <>
            {accounts.map((a) => (
              <div className="row" key={a.id} style={{ paddingTop: 'var(--s-2)', paddingBottom: 'var(--s-2)' }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flex: 1, justifyContent: 'flex-start' }}
                  onClick={() => setSplit((s) => ({ ...s, [a.id]: (s[a.id] ?? 0) + remaining }))}
                >
                  {a.name}
                </button>
                <input
                  className="price-input"
                  value={split[a.id] ? (split[a.id] / 100).toString() : ''}
                  placeholder="0"
                  inputMode="decimal"
                  onChange={(e) => setSplit((s) => ({ ...s, [a.id]: parseMoney(e.target.value) }))}
                  aria-label={`${a.name} amount`}
                />
              </div>
            ))}
            <div className="row" style={{ paddingTop: 'var(--s-2)', paddingBottom: 'var(--s-2)' }}>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ flex: 1, justifyContent: 'flex-start', borderStyle: 'dashed' }}
                onClick={() => setCredit((c) => c + remaining)}
              >
                <Users size={20} /> Credit
              </button>
              <input
                className="price-input"
                value={credit ? (credit / 100).toString() : ''}
                placeholder="0"
                inputMode="decimal"
                onChange={(e) => setCredit(parseMoney(e.target.value))}
                aria-label="Credit amount"
              />
            </div>
            <div className="total-row">
              <span className="label">{remaining === 0 ? 'Settled' : 'Remaining'}</span>
              <span className="money-lg" style={{ color: remaining === 0 ? 'var(--green-600)' : 'var(--red-600)' }}>
                {formatMoney(remaining)}
              </span>
            </div>
            <button type="button" className="link-btn" onClick={() => { setSplitting(false); setSplit({}); setCredit(0) }}>
              No, single payment
            </button>
          </>
        )}

        {/* Credit needs a customer: an anonymous debt is one nobody can collect. */}
        {creditAmount > 0 ? (
          <div className="field">
            <label htmlFor="cnote">What is this for?</label>
            <input
              id="cnote"
              value={creditNote}
              placeholder="e.g. phone for his son, will pay after Eid"
              onChange={(e) => setCreditNote(e.target.value)}
            />
            <span className="hint">
              The items are recorded automatically — this is the reminder you will actually recognise later.
            </span>
          </div>
        ) : null}

        {creditAmount > 0 ? (
          <button
            type="button"
            className={customer ? 'btn btn-ghost' : 'btn btn-primary'}
            onClick={onPickCustomer}
            style={{ width: '100%', justifyContent: 'flex-start' }}
          >
            <Users size={20} />
            {customer
              ? `${customer.name}${customer.balance > 0 ? ` · already owes ${formatMoney(customer.balance)}` : ''}`
              : 'Pick a customer — required for credit'}
          </button>
        ) : null}

        {onPlan ? (
          <div className="card stack" style={{ gap: 'var(--s-3)', background: 'var(--bg)', boxShadow: 'none' }}>
            <div className="money-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              <div className="field">
                <label htmlFor="adv">Advance</label>
                <input id="adv" className="money" value={advance} placeholder="0" inputMode="decimal"
                       onChange={(e) => setAdvance(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="mon">Months</label>
                <input id="mon" className="money" value={months} inputMode="numeric"
                       onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))} />
              </div>
              <div className="field">
                <label htmlFor="int">Interest</label>
                <input id="int" className="money" value={interest} placeholder="0" inputMode="decimal"
                       onChange={(e) => setInterest(e.target.value)} />
              </div>
            </div>

            <div className="field">
              <label htmlFor="dd">Due on day</label>
              <input id="dd" className="money" style={{ width: 110 }} value={dueDay} inputMode="numeric"
                     onChange={(e) => setDueDay(String(Math.min(28, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1))))} />
              <span className="hint">Capped at 28 so every month has that date.</span>
            </div>

            <table className="dt">
              <tbody>
                <tr>
                  <td>Price</td>
                  <td className="num">{formatMoney(total)}</td>
                </tr>
                <tr>
                  <td>Advance taken now</td>
                  <td className="num">− {formatMoney(advanceAmount)}</td>
                </tr>
                <tr>
                  <td>Financed</td>
                  <td className="num">{formatMoney(financed)}</td>
                </tr>
                <tr>
                  <td>Interest</td>
                  <td className="num">+ {formatMoney(interestAmount)}</td>
                </tr>
              </tbody>
            </table>

            <div className="total-row">
              <span className="title">{planMonths} × MONTHLY</span>
              <span className="money-xl">{formatMoney(monthly)}</span>
            </div>
            <span className="hint">
              Total payable {formatMoney(planTotal)} over {planMonths} months, first due next month.
            </span>
          </div>
        ) : null}

        {cashAmount > 0 ? (
          <div className="card stack" style={{ gap: 'var(--s-2)', background: 'var(--bg)', boxShadow: 'none', padding: 'var(--s-4)' }}>
            <label className="label" htmlFor="tend">Amount Received</label>
            <div className="chip-row">
              {quick.map((v) => (
                <button key={v} type="button" className="chip" onClick={() => setTendered((v / 100).toString())}>
                  {formatMoney(v)}
                </button>
              ))}
            </div>
            <input
              id="tend"
              className="money"
              style={{ fontSize: 26, height: 60, width: '100%', border: '1px solid var(--border)', borderRadius: 'var(--r-control)', padding: '0 var(--s-4)' }}
              value={tendered}
              placeholder={(cashAmount / 100).toString()}
              inputMode="decimal"
              onChange={(e) => setTendered(e.target.value)}
            />
            {given > 0 ? (
              <div className="total-row">
                <span className="title">{notEnough ? 'Not enough' : 'CHANGE DUE'}</span>
                <span className="money-xl" style={{ color: notEnough ? 'var(--red-600)' : 'var(--green-600)' }}>
                  {formatMoney(Math.abs(change))}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button
            type="button"
            className="btn btn-confirm"
            disabled={!canConfirm}
            onClick={() =>
              onConfirm(
                payments(),
                given > 0 ? { tendered: given, change } : undefined,
                onPlan ? { months: planMonths, markup: interestAmount, due_day: Number(dueDay || 1) } : undefined,
                creditAmount > 0 ? creditNote : undefined
              )
            }
          >
            <Check size={22} strokeWidth={2.5} /> Done
          </button>
        </div>
      </div>
    </div>
  )
}
