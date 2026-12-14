import { contextBridge, ipcRenderer } from 'electron'

export interface IpcResult<T> {
  ok: boolean
  data?: T
  error?: string
}

const invoke = <T>(channel: string, payload?: unknown): Promise<IpcResult<T>> =>
  ipcRenderer.invoke(channel, payload)

const api = {
  setup: {
    isFirstRun: () => invoke<boolean>('setup:isFirstRun'),
    complete: (p: unknown) => invoke<void>('setup:complete', p)
  },
  auth: {
    listUsers: () => invoke<{ id: number; name: string; role: string }[]>('auth:listUsers'),
    verifyPin: (userId: number, pin: string) => invoke<unknown>('auth:verifyPin', { userId, pin }),
    verifyAdminPin: (pin: string) => invoke<boolean>('auth:verifyAdminPin', { pin }),
    allUsers: () => invoke<{ id: number; name: string; role: string; active: number }[]>('auth:allUsers'),
    createUser: (name: string, pin: string, roleId: number) =>
      invoke<number>('auth:createUser', { name, pin, roleId }),
    setActive: (id: number, active: boolean) => invoke<void>('auth:setActive', { id, active }),
    changePin: (id: number, pin: string) => invoke<void>('auth:changePin', { id, pin }),
    deleteUser: (id: number) => invoke<void>('auth:deleteUser', { id })
  },
  business: {
    get: () => invoke<unknown>('business:get'),
    save: (p: unknown) => invoke<void>('business:save', p)
  },
  accounts: {
    list: () => invoke<unknown[]>('accounts:list'),
    create: (p: unknown) => invoke<number>('accounts:create', p),
    rename: (id: number, name: string) => invoke<void>('accounts:rename', { id, name }),
    deactivate: (id: number) => invoke<void>('accounts:deactivate', { id })
  },
  catalog: {
    products: (search?: string) => invoke<unknown[]>('catalog:products', { search }),
    byBarcode: (barcode: string) => invoke<unknown>('catalog:byBarcode', { barcode }),
    sellable: (search?: string) => invoke<unknown[]>('catalog:sellable', { search }),
    byImei: (imei: string) => invoke<unknown>('catalog:byImei', { imei }),
    inventoryValue: () => invoke<unknown>('catalog:inventoryValue'),
    categories: () => invoke<{ id: number; name: string }[]>('catalog:categories'),
    createCategory: (name: string, userId: number) => invoke<number>('catalog:createCategory', { name, userId }),
    renameCategory: (id: number, name: string, userId: number) =>
      invoke<void>('catalog:renameCategory', { id, name, userId }),
    deleteCategory: (id: number, userId: number) => invoke<void>('catalog:deleteCategory', { id, userId }),
    saveProduct: (input: unknown, userId: number) => invoke<number>('catalog:saveProduct', { input, userId }),
    receiveStock: (lines: unknown[], userId: number) => invoke<number>('catalog:receiveStock', { lines, userId })
  },
  sales: {
    record: (input: unknown, userId: number) => invoke<unknown>('sales:record', { input, userId }),
    hold: (label: string, payload: unknown, userId: number) => invoke<number>('sales:hold', { label, payload, userId }),
    held: () => invoke<unknown[]>('sales:held'),
    release: (id: number) => invoke<void>('sales:release', { id }),
    recent: () => invoke<unknown[]>('sales:recent'),
    history: (search?: string) => invoke<unknown[]>('sales:history', { search }),
    detail: (id: number) => invoke<unknown>('sales:detail', { id }),
    today: () => invoke<{ count: number; sales: number; profit: number }>('sales:today')
  },
  day: {
    current: (userId: number) => invoke<unknown>('day:current', { userId }),
    sheet: (dayId: number) => invoke<unknown[]>('day:sheet', { dayId }),
    close: (dayId: number, counted: unknown[], userId: number, note?: string) =>
      invoke<void>('day:close', { dayId, counted, userId, note }),
    cashMovement: (input: unknown, userId: number) => invoke<void>('day:cashMovement', { input, userId }),
    transfer: (input: unknown, userId: number) => invoke<void>('day:transfer', { input, userId })
  },
  money: {
    fee: (accountId: number | null, kind: string, amount: number) =>
      invoke<number>('money:fee', { accountId, kind, amount }),
    record: (input: unknown, userId: number) => invoke<unknown>('money:record', { input, userId }),
    rules: () => invoke<unknown[]>('money:rules'),
    saveRule: (rule: unknown) => invoke<number>('money:saveRule', rule),
    deleteRule: (id: number) => invoke<void>('money:deleteRule', { id }),
    networks: () => invoke<{ id: number; name: string }[]>('money:networks'),
    today: () => invoke<{ count: number; margin: number }>('money:today')
  },
  expense: {
    categories: () => invoke<unknown[]>('expense:categories'),
    createCategory: (name: string, owner?: boolean) => invoke<number>('expense:createCategory', { name, owner }),
    record: (input: unknown, userId: number) => invoke<number>('expense:record', { input, userId }),
    list: () => invoke<unknown[]>('expense:list'),
    today: () => invoke<{ expenses: number; withdrawals: number }>('expense:today')
  },
  customer: {
    list: (search?: string) => invoke<unknown[]>('customer:list', { search }),
    get: (id: number) => invoke<unknown>('customer:get', { id }),
    create: (p: unknown) => invoke<number>('customer:create', p),
    update: (p: unknown) => invoke<void>('customer:update', p)
  },
  credit: {
    list: (status?: string) => invoke<unknown[]>('credit:list', { status }),
    forCustomer: (customerId: number) => invoke<unknown[]>('credit:forCustomer', { customerId }),
    detail: (id: number) => invoke<unknown>('credit:detail', { id }),
    pay: (input: unknown, userId: number) => invoke<void>('credit:pay', { input, userId }),
    schedule: (input: unknown, userId: number) => invoke<number>('credit:schedule', { input, userId }),
    reschedule: (input: unknown, userId: number) => invoke<void>('credit:reschedule', { input, userId }),
    promise: (input: unknown, userId: number) => invoke<void>('credit:promise', { input, userId }),
    followUp: (input: unknown, userId: number) => invoke<void>('credit:followUp', { input, userId }),
    writeOff: (input: unknown, userId: number) => invoke<void>('credit:writeOff', { input, userId }),
    openManual: (input: unknown, userId: number) =>
      invoke<{ receivable_id: number; plan_id: number | null }>('credit:openManual', { input, userId }),
    exposure: () => invoke<unknown>('credit:exposure')
  },
  handset: {
    list: (search?: string, status?: string) => invoke<unknown[]>('handset:list', { search, status }),
    history: (imei: string) => invoke<unknown>('handset:history', { imei }),
    save: (p: unknown, userId: number) => invoke<number>('handset:save', { ...(p as object), userId }),
    buy: (input: unknown, userId: number) => invoke<number>('handset:buy', { input, userId }),
    repossess: (unitId: number, backToStock: boolean, userId: number) =>
      invoke<void>('handset:repossess', { unitId, backToStock, userId })
  },
  payroll: {
    employees: (includeInactive?: boolean) => invoke<unknown[]>('payroll:employees', { includeInactive }),
    deactivate: (id: number) => invoke<void>('payroll:deactivate', { id }),
    reactivate: (id: number) => invoke<void>('payroll:reactivate', { id }),
    deleteEmployee: (id: number) => invoke<void>('payroll:deleteEmployee', { id }),
    advances: () => invoke<unknown[]>('payroll:advances'),
    saveEmployee: (p: unknown) => invoke<number>('payroll:saveEmployee', p),
    attendance: (employeeId: number, date: string, status: string) =>
      invoke<void>('payroll:attendance', { employeeId, date, status }),
    monthAttendance: (employeeId: number, month: string) =>
      invoke<{ date: string; status: string }[]>('payroll:monthAttendance', { employeeId, month }),
    advance: (input: unknown, userId: number) => invoke<number>('payroll:advance', { input, userId }),
    preview: (month: string, days?: Record<number, number>) => invoke<unknown[]>('payroll:preview', { month, days }),
    run: (month: string, accountId: number, userId: number, days?: Record<number, number>) =>
      invoke<number>('payroll:run', { month, accountId, userId, days }),
    ledger: (employeeId: number) => invoke<unknown[]>('payroll:ledger', { employeeId })
  },
  report: {
    pnl: (r: unknown) => invoke<unknown>('report:pnl', r),
    topProducts: (r: unknown) => invoke<unknown[]>('report:topProducts', r),
    byCashier: (r: unknown) => invoke<unknown[]>('report:byCashier', r),
    services: (r: unknown) => invoke<unknown[]>('report:services', r),
    byPeriod: (r: unknown) => invoke<unknown[]>('report:byPeriod', r),
    mobile: (r: unknown) => invoke<unknown[]>('report:mobile', r),
    productByPeriod: (r: unknown) => invoke<unknown[]>('report:productByPeriod', r),
    loss: (r: unknown) => invoke<unknown[]>('report:loss', r),
    lowStock: () => invoke<unknown[]>('report:lowStock'),
    deadStock: () => invoke<unknown[]>('report:deadStock')
  },
  backup: {
    now: (extraPath?: string) => invoke<string>('backup:now', { extraPath }),
    list: () => invoke<unknown[]>('backup:list')
  },
  returns: {
    find: (no: string) => invoke<unknown>('return:find', { no }),
    record: (input: unknown, userId: number) => invoke<unknown>('return:record', { input, userId }),
    recent: () => invoke<unknown[]>('return:recent')
  },
  license: {
    status: () => invoke<unknown>('license:status'),
    activate: (key: string) => invoke<unknown>('license:activate', { key }),
    machineId: () => invoke<string>('license:machineId')
  },
  window: {
    setFullScreen: (on: boolean) => ipcRenderer.invoke('window:fullscreen', on) as Promise<boolean>
  },
  print: {
    printers: () => invoke<{ name: string; displayName: string; isDefault: boolean }[]>('print:printers'),
    html: (html: string, options: unknown) => invoke<void>('print:html', { html, options })
  },
  settings: {
    all: () => invoke<Record<string, string>>('settings:all'),
    set: (key: string, value: string) => invoke<void>('settings:set', { key, value })
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
