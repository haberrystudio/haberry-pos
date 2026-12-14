import type { JSX, ReactNode } from 'react'
import { Search } from 'lucide-react'

/** Search on the left, primary action on the right — the same on every screen. */
export function Toolbar({
  search,
  onSearch,
  placeholder,
  children
}: {
  search?: string
  onSearch?: (v: string) => void
  placeholder?: string
  children?: ReactNode
}): JSX.Element {
  return (
    <div className="toolbar">
      {onSearch ? (
        <div className="toolbar-search">
          <Search size={18} />
          <input
            value={search ?? ''}
            placeholder={placeholder ?? 'Search'}
            onChange={(e) => onSearch(e.target.value)}
            aria-label={placeholder ?? 'Search'}
          />
        </div>
      ) : (
        <span style={{ flex: 1 }} />
      )}
      {children}
    </div>
  )
}
