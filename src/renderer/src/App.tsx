import { useCallback, useEffect, useState, type JSX } from 'react'
import { LogOut, Maximize2, Minimize2, ShieldOff } from 'lucide-react'
import { Sidebar, type Route } from './components/Sidebar'
import { Setup } from './screens/Setup'
import { Login } from './screens/Login'
import { Dashboard } from './screens/Dashboard'
import { Accounts } from './screens/Accounts'
import { Customers } from './screens/Customers'
import { SalesHistory } from './screens/SalesHistory'
import { Employees } from './screens/Employees'
import { Advances } from './screens/Advances'
import { Categories } from './screens/Categories'
import { Billing } from './screens/Billing'
import { Products } from './screens/Products'
import { MoneyService } from './screens/MoneyService'
import { DayClose } from './screens/DayClose'
import { Expenses } from './screens/Expenses'
import { Credit } from './screens/Credit'
import { Handsets } from './screens/Handsets'
import { Payroll } from './screens/Payroll'
import { Reports } from './screens/Reports'
import { Settings } from './screens/Settings'
import { Returns } from './screens/Returns'
import { Installments } from './screens/Installments'
import { Activation } from './screens/Activation'
import { api, canSeeMoney, type LicenseStatus, type SessionUser } from './lib/api'
import { readReceiptOptions, setReceiptOptions } from './lib/receipt'

type Stage = 'loading' | 'setup' | 'login' | 'ready'

const TITLES: Record<Route, { title: string; sub: string }> = {
  home: { title: 'Dashboard', sub: 'Today at a glance' },
  billing: { title: 'New Sale', sub: 'Scan or search to add items' },
  returns: { title: 'Return / Exchange', sub: 'Find the bill, pick the items' },
  history: { title: 'Sales History', sub: 'Every bill, searchable' },
  customers: { title: 'Customers', sub: 'People, phone numbers and balances' },
  credit: { title: 'Credit', sub: 'Who owes what, and how late it is' },
  installments: { title: 'Installments', sub: 'Who to collect from, and how much' },
  products: { title: 'Items', sub: 'Products, rates and quantities' },
  categories: { title: 'Categories', sub: 'Your own shelf names' },
  receive: { title: 'Receive Stock', sub: 'Goods arriving into the shop' },
  handsets: { title: 'Mobile Sets', sub: 'Tracked one by one, by IMEI' },
  money: { title: 'Cash Out / Load', sub: 'Wallet transfers and mobile load' },
  expenses: { title: 'Expenses', sub: 'Money spent from the shop' },
  accounts: { title: 'Accounts', sub: 'Cash drawer and wallets' },
  dayclose: { title: 'Day Close', sub: 'Count each account and close the day' },
  employees: { title: 'Employees', sub: 'Staff records and salaries' },
  advances: { title: 'Advances', sub: 'Money given ahead of salary' },
  payroll: { title: 'Payroll', sub: 'Run the month and pay out' },
  reports: { title: 'Reports', sub: 'Sales, profit and stock' },
  settings: { title: 'Settings', sub: 'Shop, rates, printer and users' }
}

const OWNER_ONLY: Route[] = ['reports', 'payroll', 'settings', 'accounts', 'employees', 'advances']

export function App(): JSX.Element {
  const [stage, setStage] = useState<Stage>('loading')
  const [route, setRoute] = useState<Route>('home')
  const [user, setUser] = useState<SessionUser | null>(null)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [immersive, setImmersive] = useState(false)
  const [license, setLicense] = useState<LicenseStatus | null>(null)
  const [showActivation, setShowActivation] = useState(false)
  const [shop, setShop] = useState<{
    name: string
    address?: string | null
    phone1?: string | null
    receipt_footer?: string | null
  }>({ name: 'Haberry POS' })

  const boot = useCallback(async () => {
    setLicense(await api.licenseStatus().catch(() => null))
    const first = await api.isFirstRun()
    if (first) {
      setStage('setup')
      return
    }
    const b = await api.getBusiness()
    if (b?.name) setShop(b)
    // Loaded once, up front: every preview and every print job reads these, and
    // they have to be the same numbers in both places.
    await api
      .settings()
      .then((s) => setReceiptOptions(readReceiptOptions(s as Record<string, string>)))
      .catch(() => undefined)
    setStage('login')
  }, [])

  useEffect(() => {
    boot().catch(() => setStage('setup'))
  }, [boot])

  const setFull = useCallback((on: boolean) => {
    setImmersive(on)
    window.api.window.setFullScreen(on).catch(() => undefined)
  }, [])

  // F11 anywhere, Escape to come back — the shortcuts people already expect.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'F11') {
        e.preventDefault()
        setFull(!immersive)
      } else if (e.key === 'Escape' && immersive) {
        setFull(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [immersive, setFull])

  // Leaving the sales screen drops out of full screen: the other screens are
  // read across, not worked at speed, and they need the menu.
  useEffect(() => {
    if (immersive && route !== 'billing') setFull(false)
  }, [route, immersive, setFull])

  if (stage === 'loading') return <div className="screen" style={{ background: 'var(--bg)' }} />
  if (stage === 'setup') return <Setup onDone={() => boot()} />
  if (stage === 'login' || !user)
    return <Login onLogin={(u) => { setUser(u); setStage('ready') }} />

  const owner = canSeeMoney(user)
  const blocked = OWNER_ONLY.includes(route) && !owner
  const head = TITLES[route]

  return (
    <div className={`shell${immersive ? ' immersive' : ''}`}>
      <Sidebar
        route={route}
        go={setRoute}
        user={user}
        shopName={shop.name}
        owner={owner}
        onLogout={() => setConfirmLogout(true)}
      />

      <div className="main">
        <header className="page-head">
          <div>
            <h1>{head.title}</h1>
            <div className="sub">{head.sub}</div>
          </div>
          <span className="grow" />
          {license && license.state !== 'licensed' ? (
            /* The pill is the button. Someone who buys on day one must not have
               to wait for the trial to run out before they can activate. */
            <button
              type="button"
              className={`pill ${(license.daysLeft ?? 0) <= 3 ? 'bad' : 'warn'}`}
              style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              onClick={() => setShowActivation(true)}
            >
              Trial · {license.daysLeft} {license.daysLeft === 1 ? 'day' : 'days'} left · Activate
            </button>
          ) : null}
          {route === 'billing' ? (
            <button type="button" className="btn btn-ghost" style={{ minHeight: 44 }} onClick={() => setFull(true)}>
              <Maximize2 size={18} /> Full Screen
            </button>
          ) : null}
          <span className="sub">
            {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        </header>

        <div className={`page-body${route === 'billing' ? ' flush' : ''}`}>
          {blocked ? (
            <div className="empty">
              <ShieldOff size={40} strokeWidth={1.5} />
              <span className="title">Owner only</span>
              <span className="label">This section is not available on a cashier login.</span>
            </div>
          ) : route === 'home' ? (
            <Dashboard go={setRoute} user={user} />
          ) : route === 'billing' ? (
            <Billing user={user} shop={shop} onDone={() => setRoute('home')} />
          ) : route === 'returns' ? (
            <Returns user={user} />
          ) : route === 'history' ? (
            <SalesHistory user={user} />
          ) : route === 'customers' ? (
            <Customers />
          ) : route === 'installments' ? (
            <Installments user={user} />
          ) : route === 'credit' ? (
            <Credit user={user} />
          ) : route === 'categories' ? (
            <Categories user={user} />
          ) : route === 'employees' ? (
            <Employees />
          ) : route === 'advances' ? (
            <Advances user={user} />
          ) : route === 'money' ? (
            <MoneyService user={user} onDone={() => setRoute('home')} />
          ) : route === 'dayclose' ? (
            <DayClose user={user} onDone={() => setRoute('home')} />
          ) : route === 'expenses' ? (
            <Expenses user={user} />
          ) : route === 'accounts' ? (
            <Accounts />
          ) : route === 'products' ? (
            <Products user={user} shopName={shop.name} />
          ) : route === 'handsets' ? (
            <Handsets user={user} />
          ) : route === 'reports' ? (
            <Reports />
          ) : route === 'payroll' ? (
            <Payroll user={user} />
          ) : (
            <Settings user={user} />
          )}
        </div>
      </div>

      {showActivation ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <Activation
            status={license}
            onActivated={(s) => {
              setLicense(s)
              setShowActivation(false)
            }}
            onClose={() => setShowActivation(false)}
          />
        </div>
      ) : null}

      {immersive ? (
        <button type="button" className="exit-full" onClick={() => setFull(false)}>
          <Minimize2 size={18} /> Exit Full Screen
          <kbd>Esc</kbd>
        </button>
      ) : null}

      {confirmLogout ? (
        <div className="scrim" role="dialog" aria-modal="true">
          <div className="modal stack" style={{ width: 400, alignItems: 'center', textAlign: 'center' }}>
            <span className="tile-icon tone-amber" style={{ width: 64, height: 64 }}>
              <LogOut size={30} strokeWidth={2} />
            </span>
            <span className="title">Log out?</span>
            <span className="label">
              {route === 'billing'
                ? 'The sale on screen will be lost — put it on hold first.'
                : 'Someone else can sign in with their own PIN.'}
            </span>
            <button
              type="button"
              className="btn btn-confirm"
              style={{ width: '100%' }}
              onClick={() => {
                setConfirmLogout(false)
                setUser(null)
                setRoute('home')
                setStage('login')
              }}
            >
              <LogOut size={20} /> Log Out
            </button>
            <button type="button" className="btn btn-ghost" style={{ width: '100%' }} onClick={() => setConfirmLogout(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
