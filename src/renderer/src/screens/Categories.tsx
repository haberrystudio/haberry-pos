import { useEffect, useState, type JSX } from 'react'
import { Check, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { api } from '../lib/api'

/** Categories are the shop's own words for its shelves, so the shop owns them. */
export function Categories({
  onClose,
  user
}: {
  onClose?: () => void
  user?: { id: number; role: string; permissions?: Record<string, boolean> }
} = {}): JSX.Element {
  const canEdit = !user || user.role === 'admin' || user.permissions?.manage_products === true
  const [items, setItems] = useState<{ id: number; name: string }[]>([])
  const [adding, setAdding] = useState('')
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null)
  const [error, setError] = useState('')

  const reload = (): void => {
    api.categories().then(setItems)
  }
  useEffect(reload, [])

  const uid = user?.id ?? 0

  async function run(fn: () => Promise<unknown>): Promise<void> {
    try {
      setError('')
      await fn()
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const body = (
      <div className={onClose ? 'modal stack' : 'card stack'} style={{ width: onClose ? 520 : undefined, maxWidth: 640 }}>
        <div className="card-head"><h2>Categories</h2></div>

        {canEdit ? (
        <div style={{ display: 'flex', gap: 'var(--s-3)' }}>
          <input
            style={{
              flex: 1,
              minHeight: 'var(--tap)',
              padding: '0 var(--s-4)',
              font: 'inherit',
              fontSize: 17,
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-control)'
            }}
            value={adding}
            placeholder="New category name"
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && adding.trim()) {
                void run(() => api.createCategory(adding, uid)).then(() => setAdding(''))
              }
            }}
            aria-label="New category"
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!adding.trim()}
            onClick={() => void run(() => api.createCategory(adding, uid)).then(() => setAdding(''))}
          >
            <Plus size={22} strokeWidth={2.5} /> Add
          </button>
        </div>
        ) : (
          <span className="hint">Only the owner can add or change categories.</span>
        )}

        {error ? (
          <div className="error-bar" role="alert">
            <TriangleAlert size={20} /> {error}
          </div>
        ) : null}

        <div className="stack" style={{ gap: 0 }}>
          {items.map((c) => (
            <div className="row" key={c.id}>
              {canEdit && editing?.id === c.id ? (
                <>
                  <input
                    style={{
                      flex: 1,
                      minHeight: 44,
                      padding: '0 var(--s-3)',
                      font: 'inherit',
                      border: '1px solid var(--blue-700)',
                      borderRadius: 'var(--r-control)'
                    }}
                    value={editing.name}
                    autoFocus
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        void run(() => api.renameCategory(editing.id, editing.name, uid)).then(() => setEditing(null))
                      }
                      if (e.key === 'Escape') setEditing(null)
                    }}
                    aria-label="Category ka naam"
                  />
                  <button
                    type="button"
                    className="btn btn-confirm"
                    style={{ minHeight: 44, padding: '0 var(--s-3)' }}
                    onClick={() => void run(() => api.renameCategory(editing.id, editing.name, uid)).then(() => setEditing(null))}
                  >
                    <Check size={20} strokeWidth={2.5} />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ flex: 1, justifyContent: 'flex-start', minHeight: 44, border: 'none', background: 'none' }}
                    disabled={!canEdit}
                    onClick={() => canEdit && setEditing({ id: c.id, name: c.name })}
                  >
                    {c.name}
                  </button>
                  {canEdit ? (
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => void run(() => api.deleteCategory(c.id, uid))}
                      aria-label={`Remove ${c.name}`}
                    >
                      <Trash2 size={18} color="var(--red-600)" />
                    </button>
                  ) : null}
                </>
              )}
            </div>
          ))}
        </div>

        {onClose ? (
          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
          </div>
        ) : null}
      </div>
  )

  return onClose ? (
    <div className="scrim" role="dialog" aria-modal="true">{body}</div>
  ) : (
    body
  )
}
