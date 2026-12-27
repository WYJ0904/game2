import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {copyFileSync,cpSync,mkdirSync,readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {collectArt} from './art.js'
import {readScenes,routes} from '../qa/routes.mjs'
import {createStory} from '../engine/story.js'
import spec from '../contract.json' with {type:'json'}
const out=resolve(process.argv[2])
mkdirSync(out,{recursive:true})
const scenes=await readScenes('dist')
const manifest=JSON.parse(readFileSync('media/art-manifest.json'))
const story=createStory(Object.values(scenes),spec)
const state=story.start()
while(state.scene!=='C08' || state.line!==24) {
  const {seat,choice}=story.point(state)
  assert.ok(story.step(state,seat?'seat':choice?'choose':'next',routes.E1[choice]))
}
const save={...state,time:Date.now(),settings:{volume:0,muted:true,speed:0,hints:false},schemaVersion:1,contentVersion:'1.0.0'}
const root=mkdtempSync(resolve('out/check-art-'))
const originals=join(root,'originals')
mkdirSync(originals)
const ids=['C08-01','C08-02','C08-03']
const base=join(root,'dist')
cpSync('dist',base,{recursive:true})
const files=ids.map(id=>'art-source/approved/'+id+'.png')
for (const [i,id] of ids.entries()) copyFileSync(files[i],join(originals,id+'.png'))
const result=collectArt(manifest,scenes,base,originals)
assert.deepEqual(result.errors,[])
const shots=result.active.filter(s=>ids.includes(s.id))
assert.deepEqual(shots.map(s=>s.id),ids)
for(const [i,shot] of shots.entries()) assert.ok(readFileSync(join(base,shot.path)).equals(readFileSync(files[i])))
const web=JSON.parse(readFileSync(join(base,'illustrations.json')))
const urlFor=id=>web.find(x=>x.id===id && x.path.includes('/approved/'+id+'.')).path.slice(1)
const links=ids.map(urlFor)
const report={source:'Isolated copies of pre-existing local files. No new art, no approval.',shots:[],requests:[],errors:[]}
let omit=false
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(!/^\/[\w./-]*$/.test(path) || path.includes('..'))return res.writeHead(400).end()
  if(links.includes(path)) report.requests.push(path)
  const type={js:'text/javascript',svg:'image/svg+xml',webp:'image/webp',css:'text/css',json:'application/json'}[path.split('.').at(-1)] || 'text/html'
  try{
    const bytes=await readFile(join(base,path==='/'?'index.html':path))
    if(omit && path===links[1]) return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'max-age=60'}).end(bytes)
  }catch {res.writeHead(404).end()}
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
try {
  for (omit of [false,true]) {
    const p=await browser.newPage({viewport:{width:1366,height:768}})
    p.setDefaultTimeout(5000)
    p.on('pageerror',e=>report.errors.push(e.message))
    await p.addInitScript(s=>{
      localStorage.setItem('after-the-bell:v1:slot:0',JSON.stringify(s))
      localStorage.setItem('after-the-bell:v1:profile',JSON.stringify({schemaVersion:1,contentVersion:s.contentVersion,settings:s.settings,album:{},read:[]}))
    },save)
    const offset=report.requests.length
    await p.goto('http://127.0.0.1:'+server.address().port+'/')
    await p.locator('[data-action=load][data-value="0"]').click()
    await p.locator('.play[data-scene=C08]').waitFor()
    await p.locator('img.backdrop').evaluate(img=>img.decode())
    await p.waitForLoadState('networkidle')
    assert.ok(report.requests.slice(offset).some(r=>r===links[0]))
    await p.evaluate(()=>{
      window.framesWithoutPicture=0
      const tick=()=>{
        if(![...document.querySelectorAll('.cinema img')].some(i=>i.naturalWidth && i.isConnected && Number(getComputedStyle(i).opacity)>0)) framesWithoutPicture++
        requestAnimationFrame(tick)
      }
      tick()
    })
    for (let i=25;i<=36;i++) {
      await p.locator('[data-action=next]').last().click()
      if (![26,27,35,36].includes(i)) continue
      const id=i===26?ids[0]:i===27?ids[1]:ids[2]
      const target=omit && i===27?'/sunset.webp':urlFor(id)
      await p.waitForFunction(x=>[...document.querySelectorAll('img.backdrop')].some(el=>el.naturalWidth && el.src.includes(x)),target)
      await p.waitForTimeout(480)
      const actual=await p.locator('.backdrop').getAttribute('src')
      report.shots.push({line:i,omit,actual})
    }
    const gaps=await p.evaluate(()=>framesWithoutPicture)
    assert.equal(gaps,0)
    assert.equal(report.requests.slice(offset).filter(p=>p===links[1]).length,1)
    await p.close()
  }
  assert.deepEqual(report.errors,[])
  report.pass=true
} finally {
  await browser.close()
  server.close()
  console.log(report)
  writeFileSync(join(out,'import.json'),JSON.stringify(report,null,2))
}