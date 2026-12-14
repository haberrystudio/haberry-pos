import { useEffect, useState, type JSX } from 'react'
import { Boxes, Check, FolderCog, Package, PackagePlus, Plus, Search, Tag, TrendingUp } from 'lucide-react'
import { LabelPrint } from './LabelPrint'
import { Categories } from './Categories'
import { AskDialog } from '../components/AskDialog'
import { api, canManageInventory, canSeeMoney, type InventoryValue, type Product, type SessionUser } from '../lib/api'
import { formatMoney, parseMoney } from '../lib/money'

const BLANK = {
  id: 0,
  name: '',
  category_id: null as number | null,
  purchase: '',
  sale: '',
  min: '',
  qty: '',
  barcode: ''
}

export function Products({ user, shopName }: { user: SessionUser; shopName: string }): JSX.Element {
  const owner = canSeeMoney(user)
  const canEdit = canManageInventory(user)
  const [items, setItems] = useState<Product[]>([])
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([])
  const [search, setSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'out'>('all')
  const [form, setForm] = useState<typeof BLANK | null>(null)
  const [stockFor, setStockFor] = useState<Product | null>(null)
  const [labelFor, setLabelFor] = useState<Product | null>(null)
  const [managingCats, setManagingCats] = useState(false)
  const [askCategory, setAskCategory] = useState(false)
  const [value, setValue] = useState<InventoryValue | null>(null)
  const [stockQty, setStockQty] = useState('')
  const [stockCost, setStockCost] = useState('')

  const reload = (): void => {
    api.products(search).then(setItems).catch(() => setItems([]))
    if (owner) api.inventoryValue().then(setValue).catch(() => setValue(null))
  }
  useEffect(reload, [search])
  useEffect(() => {
    api.categories().then(setCategories)
  }, [])

  async function save(): Promise<void> {
    if (!form?.name.trim()) return
    const isNew = !form.id
    const id = await api.saveProduct(
      {
        id: form.id || undefined,
        name: form.name.trim(),
        category_id: form.category_id,
        purchase_price: parseMoney(form.purchase),
        sale_price: parseMoney(form.sale),
        min_sale_price: parseMoney(form.min),
        // Sent on edit too — the service records the difference as a stock
        // adjustment rather than silently overwriting the count.
        qty: Math.max(Number(form.qty || 0), 0),
        barcodes: form.barcode.trim() ? [form.barcode.trim()] : []
      },
      user.id
    )
    setForm(null)
    const list = await api.products(search)
    setItems(list)
    // A product typed in by hand has just been given its own code. Offer the
    // sticker straight away — that code is useless until it is on the packet.
    const saved = list.find((p) => p.id === id)
    if (isNew && saved) setLabelFor(saved)
  }

  async function addStock(): Promise<void> {
    if (!stockFor) return
    await api.receiveStock(
      [{ product_id: stockFor.id, qty: Number(stockQty || 0), cost: parseMoney(stockCost) }],
      user.id
    )
    setStockFor(null)
    setStockQty('')
    setStockCost('')
    reload()
  }

  const shown =
    stockFilter === 'in'
      ? items.filter((p) => p.qty > 0)
      : stockFilter === 'out'
        ? items.filter((p) => p.qty <= 0)
        : items

  return (
    <div className="stack-lg">
      {owner && value ? (
        <div className="kpi-grid" style={{ gridTemplateColumns: 'minmax(260px, 380px)' }}>
          <div className="kpi">
            <div className="kpi-top">
              <span className="kpi-icon tone-blue"><Package size={18} /></span>
              <span className="kpi-label">Total Stock Value</span>
            </div>
            <span className="kpi-value" style={{ color: 'var(--blue-700)' }}>
              {formatMoney(value.cost_value)}
            </span>
            <span className="kpi-note">
              {value.units.toLocaleString()} units · {value.items} items
              {value.out_of_stock > 0 ? ` · ${value.out_of_stock} out of stock` : ''}
            </span>
          </div>
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 'var(--s-3)', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={20} style={{ position: 'absolute', left: 14, top: 18, color: 'var(--slate-500)' }} />
          <input
            className="scan-input"
            style={{ paddingLeft: 44, borderColor: 'var(--border)', borderWidth: 1 }}
            value={search}
            placeholder="Search items"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {canEdit ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setManagingCats(true)}>
              <FolderCog size={20} /> Categories
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setForm({ ...BLANK })}>
              <Plus size={22} strokeWidth={2.5} /> New Item
            </button>
          </>
        ) : null}
      </div>

      <div className="chip-row">
        {([
          { k: 'all', l: 'All items', n: items.length },
          { k: 'in', l: 'Available', n: items.filter((p) => p.qty > 0).length },
          { k: 'out', l: 'Out of stock', n: items.filter((p) => p.qty <= 0).length }
        ] as const).map((f) => (
          <button
            key={f.k}
            type="button"
            className={`chip${stockFilter === f.k ? ' on' : ''}`}
            onClick={() => setStockFilter(f.k)}
          >
            {f.l} <span className="label" style={{ marginLeft: 6 }}>{f.n}</span>
          </button>
        ))}
      </div>

      <div className="card stack" style={{ gap: 0 }}>
        {shown.map((p) => (
          <div className="row" key={p.id}>
            <span style={{ flex: 1 }}>
              <span style={{ fontWeight: 600, display: 'block' }}>{p.name}</span>
              <span className="label">
                {p.category_name ?? 'No category'}
                {p.barcodes ? <> · <span className="mono" style={{ fontSize: 13 }}>{p.barcodes.split(',')[0]}</span></> : null}
              </span>
            </span>
            {p.qty <= 0 ? (
              <span className="pill bad">Out of stock</span>
            ) : p.qty <= p.low_stock_at ? (
              <span className="pill warn">{p.qty} {p.unit} left</span>
            ) : (
              <span className="label">{p.qty} {p.unit}</span>
            )}
            {owner ? (
              <>
                <span className="label" style={{ width: 110, textAlign: 'right' }}>
                  Cost {formatMoney(p.avg_cost)}
                </span>
                <span
                  className="money-md"
                  style={{ width: 130, textAlign: 'right', color: 'var(--blue-700)' }}
                  title="Cost price × quantity in stock"
                >
                  {formatMoney(p.avg_cost * Math.max(p.qty, 0))}
                </span>
              </>
            ) : null}
            <span className="money-md" style={{ width: 120, textAlign: 'right' }}>
              {formatMoney(p.sale_price)}
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ minHeight: 44, padding: '0 var(--s-3)' }}
              onClick={() => setLabelFor(p)}
            >
              <Tag size={20} /> Label
            </button>
            {canEdit ? (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ minHeight: 44, padding: '0 var(--s-3)' }}
              onClick={() => {
                setStockFor(p)
                setStockCost((p.purchase_price / 100).toString())
              }}
            >
              <PackagePlus size={20} /> Stock
            </button>
            ) : null}
            {canEdit ? (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ minHeight: 44, padding: '0 var(--s-3)' }}
              onClick={() =>
                setForm({
                  id: p.id,
                  name: p.name,
                  category_id: p.category_id,
                  purchase: (p.purchase_price / 100).toString(),
                  sale: (p.sale_price / 100).toString(),
                  min: (p.min_sale_price / 100).toString(),
                  qty: String(Math.max(p.qty, 0)),
                  barcode: p.barcodes?.split(',')[0] ?? ''
                })
              }
            >
              Edit
            </button>
            ) : null}
          </div>
        ))}
        {shown.length === 0 ? (
          <div className="label" style={{ padding: 'var(--s-6)' }}>
            {items.length === 0
              ? 'No items yet'
              : stockFilter === 'out'
                ? 'Nothing is out of stock'
                : 'No items match this filter'}
          </div>
        ) : null}
      </div>

      {form ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 760, gap: 'var(--s-3)' }}>
            <span className="title">{form.id ? 'Item Edit' : 'New Item'}</span>

            <div className="field">
              <label htmlFor="pn">Name</label>
              <input id="pn" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </div>

            <div className="field">
              <label>Category</label>
              <div className="chip-row">
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`chip${form.category_id === c.id ? ' on' : ''}`}
                    onClick={() => setForm({ ...form, category_id: c.id })}
                  >
                    {c.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="chip dashed"
                  onClick={() => setAskCategory(true)}
                >
                  <Plus size={16} /> New
                </button>
              </div>
            </div>

            {/* Four money fields on one row: the form fits the window instead of
                forcing a scroll past the Save button. */}
            <div className="money-grid">
              {owner ? (
                <div className="field">
                  <label htmlFor="pp">Cost Price</label>
                  <input id="pp" className="money" value={form.purchase} placeholder="0"
                         onChange={(e) => setForm({ ...form, purchase: e.target.value })} />
                </div>
              ) : null}
              <div className="field">
                <label htmlFor="sp">Sale Price</label>
                <input id="sp" className="money" value={form.sale} placeholder="0"
                       onChange={(e) => setForm({ ...form, sale: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="mp">Minimum Price</label>
                <input id="mp" className="money" value={form.min} placeholder="0"
                       onChange={(e) => setForm({ ...form, min: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="qt">Stock</label>
                <input
                  id="qt"
                  className="money"
                  value={form.qty}
                  placeholder="0"
                  inputMode="numeric"
                  onChange={(e) => setForm({ ...form, qty: e.target.value.replace(/[^0-9]/g, '') })}
                />
                {form.id ? <span className="hint">Change this to correct the count.</span> : null}
              </div>
            </div>
            <span className="hint">Minimum Price rate se neeche bechne par malik ka PIN lagega.</span>

            <div className="field">
              <label htmlFor="bc">Barcode</label>
              <input
                id="bc"
                className="mono"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                placeholder="Scan the barcode on the packet — or leave blank"
              />
              <span className="hint">Leave blank and a code is generated — then print a label for it.</span>
            </div>

            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button type="button" className="btn btn-confirm" onClick={save} disabled={!form.name.trim()}>
                <Check size={22} strokeWidth={2.5} /> Save
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {askCategory ? (
        <AskDialog
          title="New Category"
          label="Category name"
          placeholder="Power Bank"
          confirmText="Add"
          onCancel={() => setAskCategory(false)}
          onSubmit={async (name) => {
            const id = await api.createCategory(name, user.id)
            setCategories(await api.categories())
            setForm((f) => (f ? { ...f, category_id: id } : f))
            setAskCategory(false)
          }}
        />
      ) : null}

      {managingCats ? (
        <Categories
          user={user}
          onClose={() => {
            setManagingCats(false)
            api.categories().then(setCategories)
            reload()
          }}
        />
      ) : null}

      {labelFor ? <LabelPrint product={labelFor} shopName={shopName} onClose={() => setLabelFor(null)} /> : null}

      {stockFor ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 420 }}>
            <span className="title">Receive Stock — {stockFor.name}</span>
            <span className="label">In stock: {stockFor.qty} {stockFor.unit} hain, cost {formatMoney(stockFor.avg_cost)}</span>
            <div className="field">
              <label htmlFor="sq">Quantity received</label>
              <input id="sq" className="money" value={stockQty} onChange={(e) => setStockQty(e.target.value)} autoFocus />
            </div>
            <div className="field">
              <label htmlFor="sc">Ek ka Cost Price</label>
              <input id="sc" className="money" value={stockCost} onChange={(e) => setStockCost(e.target.value)} />
              <span className="hint">The average cost updates automatically.</span>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => setStockFor(null)}>Cancel</button>
              <button type="button" className="btn btn-confirm" onClick={addStock} disabled={!Number(stockQty)}>
                <Check size={22} strokeWidth={2.5} /> Add
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
