import { useEffect, useRef, useState, type JSX } from 'react'
import { Check } from 'lucide-react'

/**
 * Replaces window.prompt(), which Electron does not implement — it returns
 * nothing and the action silently does not happen, with no error anywhere.
 */
export function AskDialog({
  title,
  label,
  hint,
  placeholder,
  initial = '',
  confirmText = 'Save',
  numeric = false,
  maxLength,
  onSubmit,
  onCancel
}: {
  title: string
  label: string
  hint?: string
  placeholder?: string
  initial?: string
  confirmText?: string
  numeric?: boolean
  maxLength?: number
  onSubmit: (value: string) => void
  onCancel: () => void
}): JSX.Element {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])

  const ok = numeric ? value.length === (maxLength ?? 4) : value.trim().length > 0

  return (
    <div className="scrim on-top" role="dialog" aria-modal="true">
      <div className="modal stack" style={{ width: 460 }}>
        <span className="title">{title}</span>
        <div className="field">
          <label htmlFor="ask">{label}</label>
          <input
            id="ask"
            ref={ref}
            className={numeric ? 'money' : undefined}
            value={value}
            placeholder={placeholder}
            maxLength={maxLength}
            inputMode={numeric ? 'numeric' : undefined}
            onChange={(e) => setValue(numeric ? e.target.value.replace(/\D/g, '') : e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && ok) onSubmit(value)
              if (e.key === 'Escape') onCancel()
            }}
          />
          {hint ? <span className="hint">{hint}</span> : null}
        </div>
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-confirm" disabled={!ok} onClick={() => onSubmit(value)}>
            <Check size={20} strokeWidth={2.5} /> {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
