const { _electron } = require('playwright')
const fs = require('node:fs')
const root = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'haberry-ui-'))
async function check() {
 const app=await _electron.launch({...(process.env.POS_EXE ? {executablePath:process.env.POS_EXE} : {}), args:['--disable-gpu','--in-process-gpu','--user-data-dir='+root,...(process.env.POS_EXE ? [] : ['.'])],timeout:15000})
 try {
 const w=await app.firstWindow({timeout:15000})
 w.setDefaultTimeout(7000)
 await w.fill('#shop','Retail Demo')
 await w.selectOption('#profile','grocery')
 await w.getByText('Next',{exact:true}).click()
 await w.fill('#admin','Test Owner')
 for(const key of ['#pin','#pin2']) await w.fill(key,'2917')
 await w.getByText('Next',{exact:true}).click()
 await w.getByText('Start',{exact:true}).click()
 await w.locator('#shop').waitFor({state:'detached'})
 await w.getByText('Test Owner',{exact:true}).click()
 await w.keyboard.type('2917')
 await w.locator('.rail').waitFor()
 await w.locator('.rail').getByText(/New Sale|Billing/).first().click()
 await w.waitForTimeout(500)
 console.log((await w.locator('body').innerText()).slice(0,180))
 } finally {await app.close()}
}
check().catch(e=>{console.error(e.message);process.exitCode=1})

