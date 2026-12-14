import type { JSX } from 'react'
import {
  ArrowDownLeft, Banknote, BarChart3, CalendarClock, ClipboardList, HandCoins,
  LayoutGrid, LogOut, Package, Receipt, RotateCcw, Settings as SettingsIcon,
  Smartphone, Store, Tags, UserCog, UserRound, Users, Wallet
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { SessionUser } from '../lib/api'

export type Route =
  | 'home' | 'billing' | 'returns' | 'history'
  | 'customers' | 'credit' | 'installments'
  | 'products' | 'categories' | 'receive' | 'handsets'
  | 'money' | 'expenses' | 'accounts' | 'dayclose'
  | 'employees' | 'advances' | 'payroll'
  | 'reports' | 'settings'

interface Item {
  route: Route
  label: string
  icon: LucideIcon
  ownerOnly?: boolean
}

/** One screen, one job. Grouped the way the work is actually grouped. */
export const NAV: { title: string; items: Item[] }[] = [
  {
    title: 'Sell',
    items: [
      { route: 'home', label: 'Dashboard', icon: LayoutGrid },
      { route: 'billing', label: 'New Sale', icon: Receipt },
      { route: 'returns', label: 'Return / Exchange', icon: RotateCcw },
      { route: 'history', label: 'Sales History', icon: ClipboardList }
    ]
  },
  {
    title: 'Customers',
    items: [
      { route: 'customers', label: 'Customers', icon: Users },
      { route: 'credit', label: 'Credit', icon: HandCoins },
      { route: 'installments', label: 'Installments', icon: CalendarClock }
    ]
  },
  {
    title: 'Inventory',
    items: [
      { route: 'products', label: 'Items', icon: Package },
      { route: 'categories', label: 'Categories', icon: Tags },
      { route: 'handsets', label: 'Mobile Sets', icon: Smartphone }
    ]
  },
  {
    title: 'Money',
    items: [
      { route: 'money', label: 'Cash Out / Load', icon: ArrowDownLeft },
      { route: 'expenses', label: 'Expenses', icon: Wallet },
      { route: 'accounts', label: 'Accounts', icon: Banknote, ownerOnly: true },
      { route: 'dayclose', label: 'Day Close', icon: Banknote }
    ]
  },
  {
    title: 'Staff',
    items: [
      { route: 'employees', label: 'Employees', icon: UserCog, ownerOnly: true },
      { route: 'advances', label: 'Advances', icon: HandCoins, ownerOnly: true },
      { route: 'payroll', label: 'Payroll', icon: Receipt, ownerOnly: true }
    ]
  },
  {
    title: 'Admin',
    items: [
      { route: 'reports', label: 'Reports', icon: BarChart3, ownerOnly: true },
      { route: 'settings', label: 'Settings', icon: SettingsIcon, ownerOnly: true }
    ]
  }
]

export function Sidebar({
  route,
  go,
  user,
  shopName,
  owner,
  onLogout
}: {
  route: Route
  go: (r: Route) => void
  user: SessionUser
  shopName: string
  owner: boolean
  onLogout: () => void
}): JSX.Element {
  return (
    <nav className="rail" aria-label="Main menu">
      <div className="rail-brand">
        <span className="rail-logo"><Store size={20} strokeWidth={2.2} /></span>
        <span className="rail-shop">{shopName}</span>
      </div>

      <div className="rail-scroll">
        {NAV.map((g) => {
          const items = g.items.filter((i) => owner || !i.ownerOnly)
          if (items.length === 0) return null
          return (
            <div className="rail-group" key={g.title}>
              <div className="rail-group-title">{g.title}</div>
              {items.map(({ route: r, label, icon: Icon }) => (
                <button
                  key={r}
                  type="button"
                  className={`rail-item${route === r ? ' on' : ''}`}
                  onClick={() => go(r)}
                  aria-current={route === r ? 'page' : undefined}
                >
                  <Icon size={19} strokeWidth={2} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )
        })}
      </div>

      <button type="button" className="rail-user" onClick={onLogout}>
        <span className="rail-avatar"><UserRound size={18} /></span>
        <span className="rail-user-text">
          <span className="rail-user-name">{user.name}</span>
          <span className="rail-user-role">{user.role === 'admin' ? 'Owner' : 'Cashier'}</span>
        </span>
        <LogOut size={18} />
      </button>
    </nav>
  )
}
