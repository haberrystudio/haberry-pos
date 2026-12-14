const assert = require('node:assert/strict')
const fs = require('node:fs')

const Module = require('node:module')
const root = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'haberry-test-'))
const load = Module._load
Module._load = function (name, parent, ...rest) {
  if (name === 'electron') return {app:{getPath:()=>root}}
  if (name.endsWith('.sql?raw')) return fs.readFileSync(require('node:path').resolve(require('node:path').dirname(parent.filename), name.slice(0,-4)), 'utf8')
  return load.call(this, name, parent, ...rest)
}
require.extensions['.ts'] = (mod,file) => mod._compile(require('esbuild').transformSync(fs.readFileSync(file,'utf8'),{loader:'ts',format:'cjs'}).code,file)
const db = require('../src/main/db').getDb()
const {recordSale} = require('../src/main/services/sales')
const {recordReturn} = require('../src/main/services/returns')
db.exec(`INSERT INTO users(name,pin_hash,pin_salt,role_id,created_at) VALUES('Test','x','y',1,'now');
INSERT INTO accounts(name,kind,opening_date,created_at) VALUES('Cash','cash','today','now');
INSERT INTO products(name,qty,created_at) VALUES('Tea',1,'now');`)
const line = {product_id:1,name:'Tea',qty:1,unit_price:8000,original_price:10000,discount:0}
const bill = {lines:[line],payments:[{account_id:1,amount:8000}],bill_discount:0,round_off:0}
const check = (qty,cash,n) => {
  assert.equal(db.prepare('SELECT qty FROM products').get().qty,qty)
  assert.equal(db.prepare('SELECT current_balance FROM accounts').get().current_balance,cash)
  assert.equal(db.prepare('SELECT count(*) n FROM invoices').get().n,n)
}
assert.throws(()=>recordSale({...bill,lines:[line,line],payments:[{account_id:1,amount:16000}]},1),/insufficient stock/)
check(1,0,0)
assert.throws(()=>recordSale({...bill,payments:[{account_id:1,amount:50}]},1),/match/)
check(1,0,0)
const sale = recordSale(bill,1)
check(0,8000,1)
const ret = {invoice_id:sale.invoice_id,lines:[{invoice_item_id:1,qty:1}],account_id:1}
assert.throws(()=>recordReturn({...ret,lines:ret.lines.concat(ret.lines)},1),/Duplicate/)
assert.equal(recordReturn(ret,1).refunded,8000)
assert.throws(()=>recordReturn(ret,1),/only 0/)
check(1,0,1)
assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
const licensing = require('../src/main/services/license')
assert.equal(licensing.status().daysLeft,14)
assert.equal(licensing.inspect('DKN1.invalid.invalid').ok,false)
if(fs.existsSync('licensing/private.pem')) {
  const issue = machine => require('node:child_process').execFileSync(process.execPath,
    ['scripts/make-license.mjs','--shop','Test','--machine',machine,'--months','12'],{encoding:'utf8'}).trim().split('\n').pop()
  assert.equal(licensing.inspect(issue('0123456789ABCDEF')).ok,false)
  assert.equal(licensing.activate(issue(licensing.machineId())).state,'licensed')
}
const {privateKey}=require('node:crypto').generateKeyPairSync('ed25519')
fs.writeFileSync(require('node:path').join(root,'private.pem'),privateKey.export({type:'pkcs8',format:'pem'}))
const vendor=(...args)=>require('node:child_process').execFileSync(process.execPath,['scripts/vendor.mjs',...args],{
 env:{...process.env,HABERRY_VENDOR_DIR:root},encoding:'utf8',stdio:'pipe'}).trim()
const renew=ref=>vendor('issue','Retail','0123456789ABCDEF','professional','12',ref)
const first=renew('A')
assert.equal(vendor('reprint','A'),first)
assert.throws(()=>renew('A'))
const expiry=t=>Date.parse(JSON.parse(Buffer.from(t.split('.')[1],'base64url')).expires)
assert.ok(expiry(renew('B'))-expiry(first)>=365*86400000)
assert.ok(vendor('list').includes('Retail'))
db.close()
fs.rmSync(root,{recursive:true})
console.log('Retail transaction checks passed')

