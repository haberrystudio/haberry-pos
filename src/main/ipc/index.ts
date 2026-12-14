import { ipcMain } from 'electron'
import { isFirstRun, completeSetup, type SetupPayload } from '../services/setup'
import { listUsers, verifyPin } from '../services/auth'
import { getBusiness, saveBusiness } from '../services/business'
import { listAccounts, createAccount, renameAccount, deactivateAccount } from '../services/accounts'
import { allSettings, setSetting } from '../services/settings'
import {
  verifyAdminPin, createUser, listAllUsers, setUserActive, changePin, deleteUser,
  assertCanManageInventory
} from '../services/auth'
import {
  listProducts, findByBarcode, listCategories, saveProduct, receiveStock,
  searchSellable, findHandsetByImei, inventoryValue,
  createCategory, renameCategory, deleteCategory, type ProductInput
} from '../services/catalog'
import {
  recordSale, holdBill, listHeldBills, releaseHeldBill, recentInvoices, todaySummary,
  salesHistory, invoiceDetail, type SaleInput
} from '../services/sales'
import {
  currentDay, closeSheet, closeDay, recordCashMovement, transfer, type CountedLine
} from '../services/daybook'
import {
  computeFee, recordService, listFeeRules, saveFeeRule, deleteFeeRule, listNetworks,
  todayServiceSummary, type ServiceInput, type ServiceKind, type FeeRule
} from '../services/money'
import { listPrinters, printHtml, type PrintOptions } from '../services/printing'
import { status as licenseStatus, activate as licenseActivate, machineIdDisplay } from '../services/license'
import { findInvoice, recordReturn, recentReturns, type ReturnInput } from '../services/returns'
import { listCustomers, getCustomer, createCustomer, updateCustomer } from '../services/customers'
import {
  listReceivables, customerReceivables, recordCreditPayment, schedule, reschedule,
  addPromise, addFollowUp, writeOff, receivableDetail, creditExposure, refreshPromisesAndRatings,
  openManualDebt, type ManualDebtInput
} from '../services/credit'
import {
  listHandsets, imeiHistory, saveHandset, buyFromPublic, markSold, repossess, type HandsetInput
} from '../services/handsets'
import {
  listEmployees, saveEmployee, markAttendance, monthAttendance, giveAdvance,
  previewPayroll, runPayroll, employeeLedger, deactivateEmployee, reactivateEmployee,
  deleteEmployee, listAdvances
} from '../services/payroll'
import {
  profitAndLoss, topProducts, byCashier, serviceBreakdown, lowStock, deadStock,
  salesByPeriod, productByPeriod, lossMaking, backupNow, listBackups, mobileReport,
  type Range, type Grouping, type Dept
} from '../services/reports'
import {
  listExpenseCategories, createExpenseCategory, recordExpense, listExpenses,
  todayExpenseSummary, type ExpenseInput
} from '../services/expenses'

/**
 * Every handler is wrapped so a thrown error crosses the bridge as
 * { ok: false, error } instead of an unhandled rejection in the renderer.
 */
function handle<T>(channel: string, fn: (payload: any) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_e, payload) => {
    try {
      // Awaited, always. Returning a promise inside the envelope sent it across
      // IPC unresolved, where it could not be cloned — so an async handler such
      // as printing never answered and the caller waited for ever.
      return { ok: true, data: await fn(payload) }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[ipc] ${channel} failed:`, message)
      return { ok: false, error: message }
    }
  })
}

export function registerIpc(): void {
  handle('setup:isFirstRun', () => isFirstRun())
  handle('setup:complete', (p: SetupPayload) => completeSetup(p))

  handle('auth:listUsers', () => listUsers())
  handle('auth:verifyPin', (p: { userId: number; pin: string }) => verifyPin(p.userId, p.pin))

  handle('business:get', () => getBusiness())
  handle('business:save', (p) => saveBusiness(p))

  handle('accounts:list', () => listAccounts())
  handle('accounts:create', (p) => createAccount(p))
  handle('accounts:rename', (p: { id: number; name: string }) => renameAccount(p.id, p.name))
  handle('accounts:deactivate', (p: { id: number }) => deactivateAccount(p.id))

  handle('auth:verifyAdminPin', (p: { pin: string }) => verifyAdminPin(p.pin))
  handle('auth:allUsers', () => listAllUsers())
  handle('auth:createUser', (p: { name: string; pin: string; roleId: number }) =>
    createUser(p.name, p.pin, p.roleId)
  )
  handle('auth:setActive', (p: { id: number; active: boolean }) => setUserActive(p.id, p.active))
  handle('auth:changePin', (p: { id: number; pin: string }) => changePin(p.id, p.pin))
  handle('auth:deleteUser', (p: { id: number }) => deleteUser(p.id))

  handle('catalog:products', (p: { search?: string }) => listProducts(p?.search ?? ''))
  handle('catalog:byBarcode', (p: { barcode: string }) => findByBarcode(p.barcode))
  handle('catalog:sellable', (p: { search?: string }) => searchSellable(p?.search ?? ''))
  handle('catalog:byImei', (p: { imei: string }) => findHandsetByImei(p.imei))
  handle('catalog:inventoryValue', () => inventoryValue())
  handle('catalog:categories', () => listCategories())
  handle('catalog:createCategory', (p: { name: string; userId: number }) => {
    assertCanManageInventory(p.userId)
    return createCategory(p.name)
  })
  handle('catalog:renameCategory', (p: { id: number; name: string; userId: number }) => {
    assertCanManageInventory(p.userId)
    return renameCategory(p.id, p.name)
  })
  handle('catalog:deleteCategory', (p: { id: number; userId: number }) => {
    assertCanManageInventory(p.userId)
    return deleteCategory(p.id)
  })
  handle('catalog:saveProduct', (p: { input: ProductInput; userId: number }) => {
    assertCanManageInventory(p.userId)
    return saveProduct(p.input, p.userId)
  })
  handle('catalog:receiveStock', (p: { lines: { product_id: number; qty: number; cost: number }[]; userId: number }) => {
    assertCanManageInventory(p.userId)
    return receiveStock(p.lines, p.userId)
  })

  handle('sales:record', (p: { input: SaleInput; userId: number }) => {
    if (licenseStatus().state === 'expired') throw new Error('Activate Haberry POS to resume billing.')
    return recordSale(p.input, p.userId)
  })
  handle('sales:hold', (p: { label: string; payload: unknown; userId: number }) => holdBill(p.label, p.payload, p.userId))
  handle('sales:held', () => listHeldBills())
  handle('sales:release', (p: { id: number }) => releaseHeldBill(p.id))
  handle('sales:recent', () => recentInvoices())
  handle('sales:history', (p: { search?: string }) => salesHistory(p?.search ?? ''))
  handle('sales:detail', (p: { id: number }) => invoiceDetail(p.id))
  handle('sales:today', () => todaySummary())

  handle('day:current', (p: { userId: number }) => currentDay(p.userId))
  handle('day:sheet', (p: { dayId: number }) => closeSheet(p.dayId))
  handle('day:close', (p: { dayId: number; counted: CountedLine[]; userId: number; note?: string }) =>
    closeDay(p.dayId, p.counted, p.userId, p.note)
  )
  handle('day:cashMovement', (p: { input: Parameters<typeof recordCashMovement>[0]; userId: number }) =>
    recordCashMovement(p.input, p.userId)
  )
  handle('day:transfer', (p: { input: Parameters<typeof transfer>[0]; userId: number }) => transfer(p.input, p.userId))

  handle('money:fee', (p: { accountId: number | null; kind: ServiceKind; amount: number }) =>
    computeFee(p.accountId, p.kind, p.amount)
  )
  handle('money:record', (p: { input: ServiceInput; userId: number }) => recordService(p.input, p.userId))
  handle('money:rules', () => listFeeRules())
  handle('money:saveRule', (p: Partial<FeeRule> & { kind: ServiceKind }) => saveFeeRule(p))
  handle('money:deleteRule', (p: { id: number }) => deleteFeeRule(p.id))
  handle('money:networks', () => listNetworks())
  handle('money:today', () => todayServiceSummary())

  handle('expense:categories', () => listExpenseCategories())
  handle('expense:createCategory', (p: { name: string; owner?: boolean }) => createExpenseCategory(p.name, p.owner))
  handle('expense:record', (p: { input: ExpenseInput; userId: number }) => recordExpense(p.input, p.userId))
  handle('expense:list', () => listExpenses())
  handle('expense:today', () => todayExpenseSummary())

  handle('customer:list', (p: { search?: string }) => listCustomers(p?.search ?? ''))
  handle('customer:get', (p: { id: number }) => getCustomer(p.id))
  handle('customer:create', (p: { name: string; phone?: string; cnic?: string }) => createCustomer(p))
  handle('customer:update', (p: { id: number; name: string; phone?: string; cnic?: string }) =>
    updateCustomer(p.id, p)
  )

  handle('credit:list', (p: { status?: 'open' | 'all' }) => listReceivables(p?.status ?? 'open'))
  handle('credit:forCustomer', (p: { customerId: number }) => customerReceivables(p.customerId))
  handle('credit:detail', (p: { id: number }) => receivableDetail(p.id))
  handle('credit:pay', (p: { input: Parameters<typeof recordCreditPayment>[0]; userId: number }) =>
    recordCreditPayment(p.input, p.userId)
  )
  handle('credit:schedule', (p: { input: Parameters<typeof schedule>[0]; userId: number }) =>
    schedule(p.input, p.userId)
  )
  handle('credit:reschedule', (p: { input: Parameters<typeof reschedule>[0]; userId: number }) =>
    reschedule(p.input, p.userId)
  )
  handle('credit:promise', (p: { input: Parameters<typeof addPromise>[0]; userId: number }) =>
    addPromise(p.input, p.userId)
  )
  handle('credit:followUp', (p: { input: Parameters<typeof addFollowUp>[0]; userId: number }) =>
    addFollowUp(p.input, p.userId)
  )
  // Lending, and old debts that predate the software. Owner only: it creates a
  // balance out of nothing, which is exactly what a cashier must not do.
  handle('credit:openManual', (p: { input: ManualDebtInput; userId: number }) => {
    assertCanManageInventory(p.userId)
    return openManualDebt(p.input, p.userId)
  })
  handle('credit:writeOff', (p: { input: Parameters<typeof writeOff>[0]; userId: number }) =>
    writeOff(p.input, p.userId)
  )
  handle('credit:exposure', () => creditExposure())
  handle('credit:refresh', () => refreshPromisesAndRatings())

  handle('handset:list', (p: { search?: string; status?: string }) => listHandsets(p?.search ?? '', p?.status ?? 'in_stock'))
  handle('handset:history', (p: { imei: string }) => imeiHistory(p.imei))
  handle('handset:save', (p: HandsetInput & { userId: number }) => {
    assertCanManageInventory(p.userId)
    return saveHandset(p)
  })
  handle('handset:buy', (p: { input: Parameters<typeof buyFromPublic>[0]; userId: number }) => {
    assertCanManageInventory(p.userId)
    return buyFromPublic(p.input, p.userId)
  })
  handle('handset:markSold', (p: { unitId: number; invoiceId: number | null; receivableId: number | null }) =>
    markSold(p.unitId, p.invoiceId, p.receivableId)
  )
  handle('handset:repossess', (p: { unitId: number; backToStock: boolean; userId: number }) => {
    assertCanManageInventory(p.userId)
    return repossess(p.unitId, p.backToStock)
  })

  handle('payroll:employees', (p: { includeInactive?: boolean }) => listEmployees(p?.includeInactive))
  handle('payroll:deactivate', (p: { id: number }) => deactivateEmployee(p.id))
  handle('payroll:reactivate', (p: { id: number }) => reactivateEmployee(p.id))
  handle('payroll:deleteEmployee', (p: { id: number }) => deleteEmployee(p.id))
  handle('payroll:advances', () => listAdvances())
  handle('payroll:saveEmployee', (p: Parameters<typeof saveEmployee>[0]) => saveEmployee(p))
  handle('payroll:attendance', (p: { employeeId: number; date: string; status: string }) =>
    markAttendance(p.employeeId, p.date, p.status)
  )
  handle('payroll:monthAttendance', (p: { employeeId: number; month: string }) =>
    monthAttendance(p.employeeId, p.month)
  )
  handle('payroll:advance', (p: { input: Parameters<typeof giveAdvance>[0]; userId: number }) =>
    giveAdvance(p.input, p.userId)
  )
  handle('payroll:preview', (p: { month: string; days?: Record<number, number> }) =>
    previewPayroll(p.month, p.days ?? {})
  )
  handle('payroll:run', (p: { month: string; accountId: number; userId: number; days?: Record<number, number> }) =>
    runPayroll(p.month, p.accountId, p.userId, p.days ?? {})
  )
  handle('payroll:ledger', (p: { employeeId: number }) => employeeLedger(p.employeeId))

  handle('report:pnl', (p: Range) => profitAndLoss(p))
  handle('report:topProducts', (p: Range & { dept?: Dept }) => topProducts(p, 15, p.dept ?? 'all'))
  handle('report:byCashier', (p: Range) => byCashier(p))
  handle('report:services', (p: Range) => serviceBreakdown(p))
  handle('report:byPeriod', (p: Range & { group: Grouping; dept?: Dept }) =>
    salesByPeriod(p, p.group, p.dept ?? 'all')
  )
  handle('report:mobile', (p: Range) => mobileReport(p))
  handle('report:productByPeriod', (p: Range & { group: Grouping; name?: string; dept?: Dept }) =>
    productByPeriod(p, p.group, p.name, p.dept ?? 'all')
  )
  handle('report:loss', (p: Range) => lossMaking(p))
  handle('report:lowStock', () => lowStock())
  handle('report:deadStock', () => deadStock())
  handle('backup:now', (p: { extraPath?: string }) => backupNow(p?.extraPath))
  handle('backup:list', () => listBackups())

  handle('return:find', (p: { no: string }) => findInvoice(p.no))
  handle('return:record', (p: { input: ReturnInput; userId: number }) => recordReturn(p.input, p.userId))
  handle('return:recent', () => recentReturns())

  handle('license:status', () => licenseStatus())
  handle('license:activate', (p: { key: string }) => licenseActivate(p.key))
  handle('license:machineId', () => machineIdDisplay())

  handle('print:printers', () => listPrinters())
  handle('print:html', (p: { html: string; options: PrintOptions }) => printHtml(p.html, p.options))

  handle('settings:all', () => allSettings())
  handle('settings:set', (p: { key: string; value: string }) => setSetting(p.key, p.value))
}
