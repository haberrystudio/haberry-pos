import {DatabaseSync} from 'node:sqlite'
import {createPrivateKey,sign,randomUUID} from 'node:crypto'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = process.env.HABERRY_VENDOR_DIR || fileURLToPath(new URL('../licensing/',import.meta.url))
mkdirSync(root,{recursive:true})
const db = new DatabaseSync(join(root,'subscriptions.db'))
db.exec(`CREATE TABLE IF NOT EXISTS licences(
 id TEXT PRIMARY KEY, shop TEXT NOT NULL, machine TEXT NOT NULL, plan TEXT NOT NULL,
 issued TEXT NOT NULL, expires TEXT NOT NULL, payment TEXT UNIQUE NOT NULL, token TEXT NOT NULL)`)
const [cmd,shop,raw,plan,months,payment] = process.argv.slice(2)
const machine = raw?.replaceAll('-','').toUpperCase()
if(cmd==='list'){
 console.table(db.prepare(`SELECT shop,machine,plan,max(expires) AS expires,
 CASE WHEN max(expires)<strftime('%Y-%m-%dT%H:%M:%fZ','now','+15 days') THEN 'review' ELSE 'active' END AS renewal
 FROM licences GROUP BY shop,machine ORDER BY expires`).all())
}else if(cmd==='issue'){
 if(!shop?.trim() || !/^[0-9A-F]{16}$/.test(machine||'') || !['starter','professional','business'].includes(plan) ||
 !['1','12'].includes(months) || !payment?.trim()) throw Error('issue SHOP DEVICE starter|professional|business 1|12 PAYMENT_REFERENCE')
 const key=createPrivateKey(readFileSync(join(root,'private.pem')))
 db.exec('BEGIN IMMEDIATE')
 try{
  const prev=db.prepare('SELECT shop,expires FROM licences WHERE machine=? ORDER BY expires DESC LIMIT 1').get(machine)
  if(prev && prev.shop!==shop) throw Error('Device already assigned to a different shop')
  const now=new Date()
  const end=new Date(Math.max(now.getTime(),Date.parse(prev?.expires)||0))
  const day=end.getUTCDate()
  end.setUTCMonth(end.getUTCMonth()+Number(months),1)
  end.setUTCDate(Math.min(day,new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()))
  const payload={id:randomUUID(),shop,machine,plan,issued:now.toISOString(),expires:end.toISOString()}
  const data=Buffer.from(JSON.stringify(payload))
  const token=['HBR1',data.toString('base64url'),sign(null,data,key).toString('base64url')].join('.')
  db.prepare('INSERT INTO licences VALUES(?,?,?,?,?,?,?,?)').run(payload.id,shop,machine,plan,payload.issued,payload.expires,payment,token)
  db.exec('COMMIT')
  console.log(token)
 }catch(e){db.exec('ROLLBACK');throw e}
}else if(cmd==='reprint'){
 const row=db.prepare('SELECT token FROM licences WHERE payment=?').get(shop)
 if(!row) throw Error('Unknown payment reference')
 console.log(row.token)
}else throw Error('Use list, issue or reprint')
db.close()
