/**
 * Unwraps the { ok, data, error } envelope the main process returns, so screens
 * can await a value and let a thrown error surface as an error state.
 */
async function unwrap<T>(p: Promise<{ ok: boolean; data?: T; error?: string }>): Promise<T> {
  const res = await p
  if (!res.ok) throw new Error(res.error ?? 'Something went wrong')
  return res.data as T
}

export interface AccountRow {
  id: number
  name: string
  kind: 'cash' | 'wallet' | 'bank'
  provider: string | null
  opening_balance: number
  opening_date: string
  current_balance: number
  is_default_cash: number
  active: number
  sort_order: number
}

/**
 * Cost and profit are the owner's business. A cashier needs the sale price to
 * sell and the floor price to negotiate — never the margin, and never the
 * account balances, which would also defeat the blind day-close count.
 */
export function canSeeMoney(user: { role: string; permissions?: Record<string, boolean> }): boolean {
  return user.role === 'admin' || user.permissions?.view_reports === true
}

/**
 * Whether this user may change what the shop owns — stock levels, item details,
 * categories, handsets. Selling is not the same as deciding what is on the
 * shelf, so a cashier sees the catalogue but cannot alter it.
 */
export function canManageInventory(user: { role: string; permissions?: Record<string, boolean> }): boolean {
  return user.role === 'admin' || user.permissions?.manage_products === true
}

export interface SessionUser {
  id: number
  name: string
  role: string
  permissions: Record<string, boolean>
}

export interface Product {
  id: number
  type: string
  name: string
  alt_name: string | null
  category_id: number | null
  category_name: string | null
  unit: string
  purchase_price: number
  sale_price: number
  min_sale_price: number
  avg_cost: number
  qty: number
  low_stock_at: number
  photo_path: string | null
  barcodes: string | null
}

export interface LicenseStatus {
  state: 'trial' | 'licensed' | 'expired'
  daysLeft: number | null
  shop: string | null
  expires: string | null
  machineId: string
}

export interface InventoryValue {
  items: number
  units: number
  cost_value: number
  retail_value: number
  potential_profit: number
  out_of_stock: number
}

export interface SellableItem {
  kind: 'product' | 'handset'
  id: number
  name: string
  subtitle: string | null
  sale_price: number
  min_sale_price: number
  cost: number
  qty: number
  unit: string
}

export interface SaleResult {
  invoice_id: number
  no: string
  total: number
  profit: number
}

export const api = {
  isFirstRun: () => unwrap(window.api.setup.isFirstRun()),
  completeSetup: (p: unknown) => unwrap(window.api.setup.complete(p)),
  listUsers: () => unwrap(window.api.auth.listUsers()),
  verifyPin: (userId: number, pin: string) =>
    unwrap(window.api.auth.verifyPin(userId, pin)) as Promise<SessionUser | null>,
  getBusiness: () =>
    unwrap(window.api.business.get()) as Promise<{
      name: string
      address?: string | null
      phone1?: string | null
      receipt_footer?: string | null
    } | null>,
  listAccounts: () => unwrap(window.api.accounts.list()) as Promise<AccountRow[]>,
  saveBusiness: (p: unknown) => unwrap(window.api.business.save(p)),
  createAccount: (p: unknown) => unwrap(window.api.accounts.create(p)),
  settings: () => unwrap(window.api.settings.all()),
  setSetting: (key: string, value: string) => unwrap(window.api.settings.set(key, value)),

  verifyAdminPin: (pin: string) => unwrap(window.api.auth.verifyAdminPin(pin)),

  products: (search?: string) => unwrap(window.api.catalog.products(search)) as Promise<Product[]>,
  byBarcode: (barcode: string) => unwrap(window.api.catalog.byBarcode(barcode)) as Promise<Product | null>,
  sellable: (search?: string) => unwrap(window.api.catalog.sellable(search)) as Promise<SellableItem[]>,
  byImei: (imei: string) => unwrap(window.api.catalog.byImei(imei)) as Promise<SellableItem | null>,
  inventoryValue: () => unwrap(window.api.catalog.inventoryValue()) as Promise<InventoryValue>,
  categories: () => unwrap(window.api.catalog.categories()),
  createCategory: (name: string, userId: number) => unwrap(window.api.catalog.createCategory(name, userId)),
  renameCategory: (id: number, name: string, userId: number) =>
    unwrap(window.api.catalog.renameCategory(id, name, userId)),
  deleteCategory: (id: number, userId: number) => unwrap(window.api.catalog.deleteCategory(id, userId)),
  saveProduct: (input: unknown, userId: number) => unwrap(window.api.catalog.saveProduct(input, userId)),
  receiveStock: (lines: unknown[], userId: number) => unwrap(window.api.catalog.receiveStock(lines, userId)),

  recordSale: (input: unknown, userId: number) => unwrap(window.api.sales.record(input, userId)) as Promise<SaleResult>,
  holdBill: (label: string, payload: unknown, userId: number) => unwrap(window.api.sales.hold(label, payload, userId)),
  heldBills: () =>
    unwrap(window.api.sales.held()) as Promise<{ id: number; label: string; payload: string; created_at: string }[]>,
  releaseHeld: (id: number) => unwrap(window.api.sales.release(id)),
  todaySummary: () =>
    unwrap(window.api.sales.today()) as Promise<{
      count: number
      sales: number
      profit: number
      // Handsets are counted apart from the rest of the counter.
      mobile_count: number
      mobile_sales: number
      mobile_profit: number
      shop_sales: number
      shop_profit: number
    }>,
  salesHistory: (search?: string) => unwrap(window.api.sales.history(search)) as Promise<HistoryRow[]>,
  invoiceDetail: (id: number) => unwrap(window.api.sales.detail(id)) as Promise<InvoiceDetail>,
  employeeLedger: (id: number) => unwrap(window.api.payroll.ledger(id)),

  currentDay: (userId: number) => unwrap(window.api.day.current(userId)) as Promise<BusinessDay>,
  daySheet: (dayId: number) => unwrap(window.api.day.sheet(dayId)) as Promise<CloseLine[]>,
  closeDay: (dayId: number, counted: unknown[], userId: number, note?: string) =>
    unwrap(window.api.day.close(dayId, counted, userId, note)),
  cashMovement: (input: unknown, userId: number) => unwrap(window.api.day.cashMovement(input, userId)),
  transfer: (input: unknown, userId: number) => unwrap(window.api.day.transfer(input, userId)),

  fee: (accountId: number | null, kind: string, amount: number) => unwrap(window.api.money.fee(accountId, kind, amount)),
  recordService: (input: unknown, userId: number) => unwrap(window.api.money.record(input, userId)),
  feeRules: () => unwrap(window.api.money.rules()) as Promise<FeeRule[]>,
  saveFeeRule: (rule: unknown) => unwrap(window.api.money.saveRule(rule)),
  deleteFeeRule: (id: number) => unwrap(window.api.money.deleteRule(id)),
  networks: () => unwrap(window.api.money.networks()),
  todayServices: () => unwrap(window.api.money.today()),

  expenseCategories: () => unwrap(window.api.expense.categories()) as Promise<ExpenseCategory[]>,
  createExpenseCategory: (name: string, owner?: boolean) => unwrap(window.api.expense.createCategory(name, owner)),
  recordExpense: (input: unknown, userId: number) => unwrap(window.api.expense.record(input, userId)),
  expenses: () => unwrap(window.api.expense.list()) as Promise<ExpenseRow[]>,
  todayExpenses: () => unwrap(window.api.expense.today()),

  customers: (search?: string) => unwrap(window.api.customer.list(search)) as Promise<Customer[]>,
  getCustomer: (id: number) => unwrap(window.api.customer.get(id)) as Promise<Customer | null>,
  createCustomer: (p: unknown) => unwrap(window.api.customer.create(p)),
  updateCustomer: (p: unknown) => unwrap(window.api.customer.update(p)),

  receivables: (status?: string) => unwrap(window.api.credit.list(status)) as Promise<Receivable[]>,
  creditDetail: (id: number) => unwrap(window.api.credit.detail(id)) as Promise<CreditDetail>,
  payCredit: (input: unknown, userId: number) => unwrap(window.api.credit.pay(input, userId)),
  scheduleCredit: (input: unknown, userId: number) => unwrap(window.api.credit.schedule(input, userId)),
  rescheduleCredit: (input: unknown, userId: number) => unwrap(window.api.credit.reschedule(input, userId)),
  addPromise: (input: unknown, userId: number) => unwrap(window.api.credit.promise(input, userId)),
  addFollowUp: (input: unknown, userId: number) => unwrap(window.api.credit.followUp(input, userId)),
  writeOffCredit: (input: unknown, userId: number) => unwrap(window.api.credit.writeOff(input, userId)),
  openManualDebt: (input: ManualDebt, userId: number) =>
    unwrap(window.api.credit.openManual(input, userId)) as Promise<{
      receivable_id: number
      plan_id: number | null
    }>,
  exposure: () => unwrap(window.api.credit.exposure()) as Promise<Exposure>,

  handsets: (search?: string, status?: string) => unwrap(window.api.handset.list(search, status)) as Promise<Handset[]>,
  imeiHistory: (imei: string) => unwrap(window.api.handset.history(imei)),
  saveHandset: (p: unknown, userId: number) => unwrap(window.api.handset.save(p, userId)),
  buyHandset: (input: unknown, userId: number) => unwrap(window.api.handset.buy(input, userId)),

  employees: (includeInactive?: boolean) =>
    unwrap(window.api.payroll.employees(includeInactive)) as Promise<Employee[]>,
  deactivateEmployee: (id: number) => unwrap(window.api.payroll.deactivate(id)),
  reactivateEmployee: (id: number) => unwrap(window.api.payroll.reactivate(id)),
  deleteEmployee: (id: number) => unwrap(window.api.payroll.deleteEmployee(id)),
  advances: () => unwrap(window.api.payroll.advances()) as Promise<AdvanceRow[]>,
  deleteUser: (id: number) => unwrap(window.api.auth.deleteUser(id)),
  saveEmployee: (p: unknown) => unwrap(window.api.payroll.saveEmployee(p)),
  markAttendance: (employeeId: number, date: string, status: string) =>
    unwrap(window.api.payroll.attendance(employeeId, date, status)),
  monthAttendance: (employeeId: number, month: string) => unwrap(window.api.payroll.monthAttendance(employeeId, month)),
  giveAdvance: (input: unknown, userId: number) => unwrap(window.api.payroll.advance(input, userId)),
  previewPayroll: (month: string, days?: Record<number, number>) =>
    unwrap(window.api.payroll.preview(month, days)) as Promise<PayrollLine[]>,
  runPayroll: (month: string, accountId: number, userId: number, days?: Record<number, number>) =>
    unwrap(window.api.payroll.run(month, accountId, userId, days)),

  pnl: (r: { from: string; to: string }) => unwrap(window.api.report.pnl(r)) as Promise<Pnl>,
  topProducts: (r: { from: string; to: string; dept?: Dept }) =>
    unwrap(window.api.report.topProducts(r)) as Promise<{ name: string; qty: number; sales: number; profit: number }[]>,
  byCashier: (r: { from: string; to: string }) =>
    unwrap(window.api.report.byCashier(r)) as Promise<{ name: string; bills: number; sales: number; discount: number }[]>,
  serviceReport: (r: { from: string; to: string }) =>
    unwrap(window.api.report.services(r)) as Promise<{ kind: string; count: number; principal: number; margin: number }[]>,
  byPeriod: (r: { from: string; to: string; group: string; dept?: Dept }) =>
    unwrap(window.api.report.byPeriod(r)) as Promise<{ period: string; bills: number; sales: number; profit: number }[]>,
  mobileReport: (r: { from: string; to: string }) =>
    unwrap(window.api.report.mobile(r)) as Promise<MobileSale[]>,
  productByPeriod: (r: { from: string; to: string; group: string; name?: string; dept?: Dept }) =>
    unwrap(window.api.report.productByPeriod(r)) as Promise<
      { period: string; name: string; qty: number; sales: number; profit: number }[]
    >,
  lossMaking: (r: { from: string; to: string }) =>
    unwrap(window.api.report.loss(r)) as Promise<
      { name: string; qty: number; sold_for: number; cost: number; loss: number; at: string; cashier: string }[]
    >,
  allUsers: () => unwrap(window.api.auth.allUsers()),
  createUser: (name: string, pin: string, roleId: number) => unwrap(window.api.auth.createUser(name, pin, roleId)),
  setUserActive: (id: number, active: boolean) => unwrap(window.api.auth.setActive(id, active)),
  changePin: (id: number, pin: string) => unwrap(window.api.auth.changePin(id, pin)),
  findInvoice: (no: string) => unwrap(window.api.returns.find(no)) as Promise<InvoiceLookup>,
  recordReturn: (input: unknown, userId: number) =>
    unwrap(window.api.returns.record(input, userId)) as Promise<ReturnResult>,
  licenseStatus: () => unwrap(window.api.license.status()) as Promise<LicenseStatus>,
  activateLicense: (key: string) => unwrap(window.api.license.activate(key)) as Promise<LicenseStatus>,
  machineId: () => unwrap(window.api.license.machineId()),
  printers: () => unwrap(window.api.print.printers()),
  printHtml: (html: string, options: unknown) => unwrap(window.api.print.html(html, options)),
  lowStock: () => unwrap(window.api.report.lowStock()) as Promise<{ name: string; qty: number; low_stock_at: number }[]>,
  deadStock: () => unwrap(window.api.report.deadStock()) as Promise<{ name: string; qty: number }[]>,
  backupNow: (extraPath?: string) => unwrap(window.api.backup.now(extraPath)),
  backups: () => unwrap(window.api.backup.list()) as Promise<{ name: string; path: string; size: number; at: string }[]>
}

export interface Receivable {
  id: number
  customer_id: number
  customer_name: string
  phone: string | null
  given_by: string | null
  principal: number
  total_due: number
  paid_amount: number
  balance: number
  mode: 'open' | 'scheduled'
  status: string
  opened_at: string
  days_old: number
  next_due: string | null
  overdue_days: number
  promises_broken: number
  reschedules: number
  items: string | null
  note: string | null
  origin_invoice_id: number | null
  /** Interest added to the financed amount on a scheduled plan. */
  markup: number
  dues_total: number
  dues_paid: number
  next_due_amount: number | null
}

export interface CreditDetail {
  receivable: Receivable | null
  dues: { id: number; seq: number; due_date: string; amount: number; paid_amount: number; status: string }[]
  payments: { id: number; amount: number; at: string }[]
  promises: { id: number; promised_date: string; promised_amount: number; status: string }[]
  followUps: { id: number; channel: string; note: string | null; at: string }[]
}

export interface Exposure {
  total: number
  overdue90: number
  written_off: number
  by_user: { name: string; given: number; outstanding: number }[]
}

/** A debt that no bill created: money or goods lent, or a plan from before. */
export interface ManualDebt {
  customer_id: number
  kind: 'lent_cash' | 'lent_goods' | 'legacy'
  note: string
  principal: number
  markup?: number
  opened_at: string
  already_paid?: number
  account_id?: number | null
  plan?: { months: number; due_day: number; start_date: string }
}

/** Which half of the shop a report is about. */
export type Dept = 'all' | 'mobile' | 'other'

/** One handset that went out, as the mobile report lists it. */
export interface MobileSale {
  model: string
  imei: string
  condition: string
  sold_at: string
  cost: number
  sold_for: number
  profit: number
  customer: string | null
  status: string
}

export interface Handset {
  id: number
  model: string
  imei1: string
  imei2: string | null
  variant: string | null
  colour: string | null
  condition: 'new' | 'used' | 'open_box'
  pta_approved: number
  box_included: number
  cost: number
  sale_price: number
  warranty_months: number
  status: string
  note: string | null
}

export interface Employee {
  id: number
  name: string
  cnic: string | null
  phone: string | null
  designation: string | null
  salary_type: 'monthly' | 'daily'
  salary_amount: number
  active: number
  outstanding_advance: number
}

export interface AdvanceRow {
  id: number
  employee_id: number
  employee_name: string
  amount: number
  kind: string
  months: number
  per_month_amount: number
  outstanding: number
  taken_at: string
  note: string | null
}

export interface PayrollLine {
  employee_id: number
  name: string
  gross: number
  full_days: number
  days_worked: number
  per_day: number
  absent_days: number
  absent_deduction: number
  advance_deduction: number
  advance_outstanding: number
  net: number
  carried_forward: number
}

export interface Pnl {
  goods_margin: number
  /** Refunds given in this period, on the day they were given. */
  returned_total: number
  /** The handset share of goods_margin, and the rest of the shop's. */
  mobile_margin: number
  mobile_sales: number
  other_margin: number
  other_sales: number
  service_margin: number
  expenses: number
  withdrawals: number
  salaries: number
  booked_profit: number
  credit_given: number
  credit_recovered: number
  cash_realized: number
  sales_total: number
  bill_count: number
}

export interface InvoiceLookup {
  invoice: { id: number; no: string; total: number; at: string; customer_name: string | null } | null
  items: {
    id: number
    product_id: number | null
    name_snapshot: string
    qty: number
    returned_qty: number
    unit_price: number
    cost_snapshot: number
  }[]
  payments: { account_id: number | null; is_credit: number; amount: number }[]
}

export interface ReturnResult {
  return_id: number
  refunded: number
  exchanged: number
  difference: number
  new_invoice_no: string | null
}

export interface HistoryRow {
  id: number
  no: string
  total: number
  profit: number
  at: string
  items: number
  status: string
  customer_name: string | null
  cashier: string | null
  returned: number
}

export interface InvoiceDetail {
  invoice: {
    no: string
    total: number
    subtotal: number
    discount: number
    at: string
    customer_name: string | null
    cashier: string | null
    status: string
  } | null
  items: { id: number; name_snapshot: string; qty: number; unit_price: number; line_total: number; returned_qty: number }[]
  payments: { amount: number; account_name: string | null; is_credit: number }[]
}

export interface Customer {
  id: number
  name: string
  phone: string | null
  cnic: string | null
  balance: number
  rating: string
  credit_limit: number | null
}

export interface BusinessDay {
  id: number
  day: string
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
}

export interface CloseLine {
  account_id: number
  name: string
  kind: string
  opening: number
  total_in: number
  total_out: number
  expected: number
}

export interface FeeRule {
  id: number
  account_id: number | null
  kind: 'cashout' | 'sendmoney' | 'billpay' | 'load'
  from_amount: number
  to_amount: number | null
  fee_mode: 'per_thousand' | 'flat' | 'percent'
  rate: number
  rounding: 'exact' | 'block_up' | 'block_down'
  active: number
}

export interface ExpenseCategory {
  id: number
  name: string
  is_owner_withdrawal: number
}

export interface ExpenseRow {
  id: number
  amount: number
  payee: string | null
  note: string | null
  category_name: string | null
  account_name: string
  at: string
}
