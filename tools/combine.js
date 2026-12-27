import {cpSync,copyFileSync,mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,appendFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
const rev=readFileSync('out/legacy/release.txt','utf8')
const manifest=JSON.parse(readFileSync('out/game-manifest.json'))
const old='out/legacy/dist'
const stage='out/site-'+Date.now()
mkdirSync(stage+'/fracture-files',{recursive:true})
// Positive lists only. Neither game can supply the hub, redirects, nor the other's entry point.
for (const file of ['assets','favicon.svg','licenses','_headers']) cpSync(old+'/'+file,stage+'/'+file,{recursive:true})
copyFileSync(old+'/index.html',stage+'/fracture-files/index.html')
for (const file of ['NOTICE','LICENSE','ATTRIBUTION.md','ASSET_LICENSE.md','THIRD_PARTY_NOTICES.md'])
  copyFileSync('out/legacy/'+file,stage+'/licenses/'+file)
for (const file of ['index.html','selection.css','sunset.png']) copyFileSync('hub/'+file,stage+'/'+file)
for (const file of Object.keys(manifest)) {
  assert.ok(!file.includes('..') && /^[A-Za-z0-9_./-]+$/.test(file))
  const dest=stage+'/after-the-bell/'+file
  cpSync('dist/'+file,dest)
  assert.equal(hash(dest),manifest[file],file)
}
assert.equal(hash(stage+'/fracture-files/index.html'),hash(old+'/index.html'))
assert.ok(readFileSync(stage+'/index.html','utf8').includes('/after-the-bell/'))
const paths=['play','prototype','forensics','workbench']
const redirects=paths.flatMap(p=>['/'+p,'/'+p+'/']).map(p=>p+' /fracture-files/index.html 200').join('\n')
writeFileSync(stage+'/_redirects',redirects+'\n')
writeFileSync(stage+'/404.html','<!doctype html><meta charset="utf-8"><title>404</title><a href="/">返回选游页</a>')
appendFileSync(stage+'/_headers','\n/after-the-bell/*\n  Cache-Control: no-cache\n/fracture-files/*\n  Cache-Control: no-cache\n')
if (existsSync('out/site')) renameSync('out/site','out/site-previous-'+Date.now())
renameSync(stage,'out/site')
console.log('Local preview only: out/site, legacy '+rev)