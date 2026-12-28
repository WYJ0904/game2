// Offline, project-scoped assembly. Consume the previously verified dual-game
// frontend, including all cached-tab assets. Export unmodified Functions from
// the exact production commit instead of building or writing the other game.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,copyFileSync,readdirSync,lstatSync} from 'node:fs'
import {dirname,join,resolve,relative,sep} from 'node:path'
const [baseline,oldRepo,destination]=process.argv.slice(2)
assert(baseline&&oldRepo&&destination,'node deploy/g4.mjs <sealed dual-game candidate> <read-only legacy repo> <new stage parent>')
const root=resolve(import.meta.dirname,'..')
const prod='1587e5a88f3624875525ada7b443941492059c47'
const hash=b=>createHash('sha256').update(b).digest('hex')
const digest=p=>hash(readFileSync(p))
const manifestPath=join(baseline,'receipt.json')
assert.equal(digest(manifestPath),'b5129067ea6d52b706e9a9d5f589fbb240951b1d0270a11bfbefbb4faedfe979')
const {release,files}=JSON.parse(readFileSync(manifestPath))
assert.equal(release,'4c738beb79fcdb68ade880f3bce53c85e4dac77a')
const game=JSON.parse(readFileSync(join(root,'out/game-manifest.json')))
const voice=Object.keys(game).filter(x=>x.startsWith('media/voice/'))
assert.equal(voice.length,446)
assert(!voice.includes('media/voice/C02-010.mp3')&&!voice.includes('media/voice/C02-009.mp3'))
const base=resolve(baseline,'pages')
const stage=mkdtempSync(join(resolve(destination),'dual-'))
const pages=join(stage,'pages')
const out={}
function put(path,src,sha){
  const dest=join(pages,path)
  assert(!path.includes('..')&&/^(?:dist|functions)\/[a-zA-Z0-9._\[\]\/-]+$/.test(path),path)
  assert(!Object.hasOwn(out,path))
  mkdirSync(dirname(dest),{recursive:true})
  if(Buffer.isBuffer(src))writeFileSync(dest,src,{flag:'wx'})
  else {assert(lstatSync(src).isFile());copyFileSync(src,dest)}
  assert.equal(digest(dest),sha,path)
  assert(lstatSync(dest).size<=25*1024*1024)
  out[path]=sha
}
const functions=[]
for(const [path,h] of Object.entries(files)){
 const src=join(base,path)
 assert.equal(digest(src),h,path)
 if(path.startsWith('dist/after-the-bell/')||path==='dist/sunset.webp')continue
 if(path.startsWith('functions/')){
  const body=execFileSync('git',['-C',oldRepo,'show',prod+':'+path],{windowsHide:true})
  if(path!=='functions/_lib/aeris-client.mjs')assert.equal(hash(body),h)
  put(path,body,hash(body))
  functions.push(path)
 }else if(path==='dist/_headers'){
  const prior=readFileSync(src,'utf8')
  assert(!prior.includes('/after-the-bell/media/voice'))
  const updated=Buffer.from(prior.trimEnd()+'\n/after-the-bell/media/voice/*\n  Cache-Control: no-cache\n')
  put(path,updated,hash(updated))
 }else put(path,src,h)
}
const oldNames=execFileSync('git',['-C',oldRepo,'ls-tree','-r','--name-only',prod,'functions'],{encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/)
assert.deepEqual(functions.sort(),oldNames.sort())
for(const file of ['index.html','selection.css'])assert.equal(digest(join(root,'hub',file)),out['dist/'+file])
assert.deepEqual(JSON.parse(readFileSync(join(pages,'dist/_routes.json'))),{version:1,include:['/api','/api/*'],exclude:[]})
for(const [path,h] of Object.entries(game))put('dist/after-the-bell/'+path,join(root,'dist',path),h)
put('dist/sunset.webp',join(root,'dist/sunset.webp'),game['sunset.webp'])
const full=readdirSync(pages,{recursive:true,withFileTypes:true}).filter(x=>!x.isDirectory()).map(x=>relative(pages,join(x.parentPath,x.name)).split(sep).join('/'))
assert.deepEqual(full.sort(),Object.keys(out).sort())
const receipt={legacy:prod,base:release,game:digest(join(root,'out/game-manifest.json')),gameFiles:Object.keys(game).length,functions,files:out}
writeFileSync(join(stage,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')
console.log(stage)
