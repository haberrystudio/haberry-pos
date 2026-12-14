import type { JSX } from 'react'
import { Delete } from 'lucide-react'

interface Props {
  onDigit: (d: string) => void
  onBackspace: () => void
}

/**
 * A keypad this size exists because the counter may be a touch monitor and the
 * hands using it are fast. Physical number keys work too — this never replaces
 * the keyboard, it stands beside it.
 */
export function NumPad({ onDigit, onBackspace }: Props): JSX.Element {
  return (
    <div className="numpad">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} type="button" onClick={() => onDigit(d)} aria-label={d}>
          {d}
        </button>
      ))}
      <span />
      <button type="button" onClick={() => onDigit('0')} aria-label="0">
        0
      </button>
      <button type="button" onClick={onBackspace} aria-label="Mitao">
        <Delete size={26} strokeWidth={2} />
      </button>
    </div>
  )
}
