// Local only. Never invoke Wrangler, the Cloudflare API or a remote npm registry.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, renameSync, writeFileSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {patchLegacyRoutes} from '../tools/legacy-routes.js'

const root=resolve(import.meta.dirname,'..')
const local=join(import.meta.dirname,'.local')
const rev='651d3f7ce2e1bbc40d91dce878e1c481a1fd06b4'
const read=file=>readFileSync(file,'utf8')
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
function inventory(dir, prefix='') {
  const result={}
  for (const name of readdirSync(dir).sort()) {
    const file=join(dir,name)
    const info=lstatSync(file)
    assert.ok(!info.isSymbolicLink(),file)
    if (info.isDirectory()) Object.assign(result,inventory(file,prefix+name+'/'))
    else {
      assert.ok(info.isFile() && info.size<=25*1024*1024,file)
      result[prefix+name]=sha(file)
    }
  }
  return result
}
function check(stage) {
  const receipt=JSON.parse(read(join(stage,'receipt.json')))
  assert.equal(receipt.legacy,rev)
  assert.deepEqual(inventory(join(stage,'pages')),receipt.files)
  console.log('Offline verification passed:',stage,Object.keys(receipt.files).length,'files')
}

async function assemble() {
  const manifest=JSON.parse(read(join(root,'out/game-manifest.json')))
  assert.ok(manifest['sunset.webp'] && manifest['index.html'] && manifest['start.js'],
    'Build the WebP release first (npm run build)')
  const cels=Object.keys(manifest).filter(file=>file.startsWith('media/cel/'))
  assert.ok(cels.length)
  for (const file of cels) assert.ok(file.endsWith('.'+manifest[file].slice(0,16)+'.webp'),file)
  mkdirSync(local,{recursive:true})
  assert.ok(!lstatSync(local).isSymbolicLink())
  const stage=mkdtempSync(join(local,'candidate-'))
  const legacy=join(stage,'out/legacy')
  mkdirSync(legacy,{recursive:true})
  // Pass only local tool paths and OS settings. No inherited VITE_*, tokens or npm hooks.
  const env={}
  for (const key of ['PATH','SystemRoot','ComSpec','PATHEXT','TEMP','TMP','HOME','USERPROFILE','APPDATA','LOCALAPPDATA']) {
    if (process.env[key]) env[key]=process.env[key]
  }
  const empty=join(stage,'empty.npmrc')
  writeFileSync(empty,'')
  Object.assign(env,{npm_config_offline:'true',npm_config_userconfig:empty,
    npm_config_globalconfig:join(stage,'unused.npmrc'),npm_config_ignore_scripts:'true'})
  const run=(cmd,args,cwd=legacy)=>execFileSync(cmd,args,{cwd,env,stdio:'inherit'})
  const tar=join(stage,'legacy.tar')
  run('git',['-C',resolve(root,'../game1'),'archive','--format=tar','--output='+tar,rev,
    'src','douyin/core','public','functions','package.json','package-lock.json','index.html',
    'vite.config.ts','tsconfig.json','tsconfig.app.json','tsconfig.node.json','LICENSE','NOTICE',
    'ATTRIBUTION.md','ASSET_LICENSE.md','THIRD_PARTY_NOTICES.md','tests','vitest.config.ts',
    '.env.production','wrangler.toml'])
  run('tar',['-xf',tar])
  const config=read(join(legacy,'wrangler.toml'))
  for (const line of ['name = "game-thewyj-uk"','compatibility_date = "2026-12-01"',
    'compatibility_flags = ["fetch_redirect_error"]','binding = "DB"','pages_build_output_dir = "dist"']) {
    assert.ok(config.includes(line),line)
  }
  const vite=read(join(legacy,'.env.production')).split(/\r?\n/)
  for (const entry of ['APP_ENV=production','APP_ORIGIN=https://game.thewyj.uk','ENABLE_AERIS_AUTH=true',
    'ENABLE_CLOUD_SAVE=true','ENABLE_TELEMETRY=true','AERIS_AUTH_BASE_URL=same-origin',
    'SAVE_API_BASE_URL=same-origin','TELEMETRY_ENDPOINT=/api/telemetry/events']) {
    assert.ok(vite.includes('VITE_'+entry),entry)
  }
  patchLegacyRoutes(legacy)
  const npm=process.env.npm_execpath || join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
  assert.ok(existsSync(npm),'Use Node with bundled npm')
  run(process.execPath,[npm,'ci','--offline','--ignore-scripts','--no-audit','--no-fund'])
  run(process.execPath,[npm,'run','build'])
  const assets=join(legacy,'dist/assets')
  const app=read(join(assets,readdirSync(assets).find(f=>/^index-.*\.js$/.test(f))))
  assert.ok(app.includes('https://game.thewyj.uk') && app.includes('/api/telemetry/events'))
  assert.ok(!app.includes('http://127.0.0.1:4173'))
  writeFileSync(join(legacy,'release.txt'),rev)

  // The shared combiner writes out/active.txt only under the candidate's private cwd.
  writeFileSync(join(stage,'out/game-manifest.json'),JSON.stringify(manifest))
  for (const file of ['hub/index.html','hub/selection.css',...Object.keys(manifest).map(f=>'dist/'+f)]) {
    assert.match(file,/^(?:hub|dist)\/(?:[\w-]+\/)*[\w.-]+\.(?:html|css|js|json|svg|webp|mp3)$/)
    mkdirSync(dirname(join(stage,file)),{recursive:true})
    copyFileSync(join(root,file),join(stage,file))
  }
  run(process.execPath,[join(root,'tools/combine.js')],stage)
  const site=read(join(stage,'out/active.txt')).trim()
  assert.match(site,/^out\/site-\d+$/)
  const pages=join(stage,'pages')
  const dist=join(pages,'dist')
  mkdirSync(pages)
  renameSync(join(stage,site),dist)
  renameSync(join(legacy,'functions'),join(pages,'functions'))
  writeFileSync(join(dist,'_routes.json'),JSON.stringify({version:1,include:['/api','/api/*'],exclude:[]})+'\n')
  assert.ok(existsSync(join(pages,'functions/api/[[path]].js')))
  const {handleGameApiRequest}=await import(pathToFileURL(join(pages,'functions/_lib/handlers.mjs')))
  for (const [path,code] of [['/api/auth/session',200],['/api/unknown',404]]) {
    const request=new Request('https://offline.invalid'+path)
    const response=await handleGameApiRequest({request,env:{}},{fetchImpl:assert.fail})
    assert.equal(response.status,code)
    assert.equal(response.headers.get('cache-control'),'no-store')
    assert.equal(response.headers.get('referrer-policy'),'no-referrer')
    if (code===200) assert.equal((await response.json()).status,'unconfigured')
  }
  assert.ok(existsSync(join(dist,'404.html')))
  const hub=read(join(dist,'index.html'))
  for (const path of ['/fracture-files/','/after-the-bell/','/after-the-bell/sunset.webp','/assets/hero-opening.webp']) {
    assert.ok(hub.includes(path),path)
    assert.ok(existsSync(join(dist,path)),path)
  }
  assert.equal(sha(join(dist,'sunset.webp')),manifest['sunset.webp'])
  assert.deepEqual(inventory(join(dist,'after-the-bell')),manifest)
  const headers=read(join(dist,'_headers'))
  assert.ok(headers.startsWith(read(join(legacy,'public/_headers')).trimEnd()))
  assert.match(headers,/\/after-the-bell\/media\/cel\/\*\s+Cache-Control: [^\n]*immutable/)
  const routes=read(join(dist,'_redirects')).trim().split(/\r?\n/)
  assert.equal(routes.length,8)
  for (const path of ['play','prototype','forensics','workbench']) {
    for (const suffix of ['','/']) assert.ok(routes.includes('/'+path+suffix+' /fracture-files/ 200'))
  }
  const files=inventory(pages)
  for (const file of Object.keys(files)) {
    assert.doesNotMatch(file,/(?:^|\/)(?:\.env|\.git|node_modules|wrangler\.|_worker\.js)|\.map$/i)
    assert.match(file,/^(?:functions\/|dist\/(?:assets\/|licenses\/|after-the-bell\/|fracture-files\/index\.html$|(?:index\.html|selection\.css|404\.html|sunset\.webp|favicon\.svg|_headers|_routes\.json|_redirects)$))/)
  }
  writeFileSync(join(stage,'receipt.json'),JSON.stringify({legacy:rev,files},null,2))
  check(stage)
}

if (process.argv.length===2) await assemble()
else {
  assert.equal(process.argv.length,4)
  assert.equal(process.argv[2],'--verify')
  assert.match(process.argv[3],/^candidate-[A-Za-z0-9]+$/)
  check(join(local,process.argv[3]))
}
