// All modifications apply to a local archive. The adjacent repository is read-only.
import {execFileSync as run} from 'node:child_process'
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const rev='651d3f7ce2e1bbc40d91dce878e1c481a1fd06b4'
const cwd=resolve('out/legacy')
mkdirSync(cwd,{recursive:true})
const tar=resolve('out/old.tar')
run('git',['-C','../game1','archive','--format=tar','--output='+tar,rev,'src','douyin/core','public','functions','package.json','package-lock.json','index.html','vite.config.ts','tsconfig.json','tsconfig.app.json','tsconfig.node.json','LICENSE','NOTICE','ATTRIBUTION.md','ASSET_LICENSE.md','THIRD_PARTY_NOTICES.md','tests','vitest.config.ts'])
run('tar',['-xf',tar,'-C',cwd])
function patch(file,from,to) {
  const path=resolve(cwd,file)
  const text=readFileSync(path,'utf8')
  if (!text.includes(from)) throw Error('Check legacy routing in '+file)
  writeFileSync(path,text.replaceAll(from,to))
}
patch('src/app/router.tsx','{ index: true, element: <HomePage /> },',
  "{ index: true, element: <HomePage /> },\n        { path: 'fracture-files', element: <HomePage /> },")
for (const file of ['src/components/HeaderBar.tsx','src/app/WorkbenchShell.tsx']) {
  patch(file,"pathname === '/'","(pathname === '/' || pathname === '/fracture-files/' || pathname === '/fracture-files')")
}
for (const file of ['src/components/HeaderBar.tsx','src/app/ErrorBoundary.tsx','src/pages/NotFoundPage.tsx']) {
  patch(file,'to="/"','to="/fracture-files/"')
}
patch('src/app/ErrorBoundary.tsx','href="./"','href="/fracture-files/"')
patch('index.html','./favicon.svg','/favicon.svg')
const env={...process.env,VITE_APP_ENV:'preview',VITE_APP_ORIGIN:'http://127.0.0.1:4173',
 VITE_ENABLE_AERIS_AUTH:'true',VITE_AERIS_AUTH_BASE_URL:'same-origin',
 VITE_ENABLE_CLOUD_SAVE:'true',VITE_SAVE_API_BASE_URL:'same-origin',VITE_ENABLE_TELEMETRY:'false'}
const npm=args=>run(process.execPath,[process.env.npm_execpath,...args],{cwd,env,stdio:'inherit'})
if (!existsSync(resolve(cwd,'node_modules/.package-lock.json'))) npm(['ci','--ignore-scripts','--no-audit','--no-fund'])
npm(['run','build:preview'])
writeFileSync(resolve(cwd,'release.txt'),rev)
