import { spawn } from 'node:child_process'
import { watch } from 'node:fs'
import electron from 'electron'

function compile() {
  return new Promise((resolve,reject) => {
    const child = spawn(process.execPath,['scripts/build.mjs'],{stdio:'inherit'})
    child.on('error',reject)
    child.on('exit',code=>code===0 ? resolve() : reject(new Error('Build failed')))
  })
}
await compile()
const env = {...process.env, HABERRY_DEV:'1'}
delete env.ELECTRON_RUN_AS_NODE
const app = spawn(electron,['--disable-gpu','--in-process-gpu','.'],{env,stdio:'inherit'})
app.on('exit',code=>process.exit(code ?? 1))
let busy=false, pending=false, timer
async function rebuild() {
  pending=true
  if (busy) return
  busy=true
  while(pending) {
    pending=false
    try { await compile() } catch (err) { console.error(err.message) }
  }
  busy=false
}
watch('src',{recursive:true},(_,name)=>{
  if (!name) return
  if (!name.startsWith('renderer')) return console.log('Restart npm run dev for backend changes')
  clearTimeout(timer)
  timer=setTimeout(rebuild,350)
})
