import { build } from 'vite'
import { builtinModules } from 'node:module'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
const external = ['electron', ...builtinModules, /^node:/, 'bwip-js']
for (const part of ['main','preload']) {
  await build({ configFile:false, publicDir:false, build:{
    target:'node22', outDir:'out/'+part, minify:false, ssr:true,
    rollupOptions:{input:'src/'+part+'/index.ts', external,
      output:{format:'cjs',entryFileNames:'index.js',inlineDynamicImports:true}}
  }})
}
await build({configFile:false,root:'src/renderer',base:'./',plugins:[react()],
  resolve:{alias:{'@':resolve('src/renderer/src')}},
  build:{outDir:resolve('out/renderer'),emptyOutDir:true}})
