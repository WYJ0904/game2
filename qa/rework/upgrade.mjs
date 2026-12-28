// Load records written by the original local ZIP's real UI in an isolated browser.
import {chromium} from 'playwright'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {extname,join,resolve,sep} from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {routes,readScenes} from '../routes.mjs'
import {createStory} from '../../dist/engine/story.js'

const [oldPath,out,url='http://127.0.0.1:4174/']=process.argv.slice(2)
assert(new URL(url).hostname==='127.0.0.1'&&url.endsWith('/'))
const legacy=resolve(oldPath)
const digest=x=>createHash('sha256').update(x).digest('hex')
const hash=(dir,file)=>digest(readFileSync(join(dir,file)))
const oldScenes=await readScenes(legacy),newScenes=await readScenes('dist')
const frames=JSON.parse(readFileSync('dist/illustrations.json'))
const story=createStory(Object.values(newScenes),JSON.parse(readFileSync('dist/contract.json')))
const report={compared:0,oldIndex:hash(legacy,'index.html'),newIndex:hash('dist','index.html'),points:[],errors:[],requests:0}
mkdirSync(out,{recursive:true})
for(const file of ['engine/story.js','engine/storage.js','contract.json'])assert.equal(hash(legacy,file),hash('dist',file))
for(const {id,lines} of Object.values(oldScenes)){
 const route=({seat,choice,when})=>({seat,choice,when})
 assert.deepEqual(lines.map(route),newScenes[id].lines.map(route),id)
 report.compared+=lines.length
}
assert.equal(report.compared,923)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const p=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'})
p.setDefaultTimeout(11000)
const prefix='after-the-bell:v1:'
const storage=name=>p.evaluate(n=>localStorage.getItem(n),prefix+name)
const position=async i=>JSON.parse(await storage('slot:'+i))
const tap=(k,v)=>p.locator('[data-action='+k+']'+(v===undefined?'':'[data-value="'+v+'"]')).first().click()
const dismiss=async()=>{if(await p.locator('[data-action=dismiss]').count())await tap('dismiss')}
const readCue=async()=>{if(await p.locator('.warning').count())await p.locator('.warning [data-action=next]').click();await p.locator('.line:not([aria-busy])').waitFor()}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.json':'application/json','.webp':'image/webp','.mp3':'audio/mpeg','.png':'image/png','.svg':'image/svg+xml'}
p.on('pageerror',e=>report.errors.push(e.message))
p.on('response',r=>{if(r.status()>=400)report.errors.push([r.status(),r.url()])})
try{
 await p.route('**/*',async route=>{
   const path=route.request().url()
   assert(path.startsWith(url),path)
   const file=resolve(legacy,decodeURIComponent(path.slice(url.length).split('?')[0])||'index.html')
   assert(file.startsWith(legacy+sep))
   assert(types[extname(file)],file)
   report.requests++
   await route.fulfill({path:file,contentType:types[extname(file)]})
 })
 assert.equal(digest(await (await p.goto(url)).body()),report.oldIndex)
 await tap('settings');await tap('muted');await tap('speed',0);await tap('hints');await tap('close')
 await tap('start')
 const chosen=routes.E2
 const wanted=process.env.QA_G3?['C01-008','C02-010','C09-032','C10-029','C12-039','C13-056']:['C01-008','C04-021','C05-027','C09-026','C10-055','C13-056']
 let count=0
 const oldSlots=[]
 while(count++<900){
   const pos=await position(0)
   if(pos.screen==='credits')break
   assert(pos.screen==='play')
   const key=pos.scene+'-'+String(pos.line).padStart(3,'0')
   const cue=oldScenes[pos.scene].lines[pos.line]
   const n=wanted.indexOf(key)+1
   if(n&&!oldSlots[n]){
     await readCue()
     await tap('slots');await tap('save',n);await dismiss()
     oldSlots[n]=await storage('slot:'+n)
     assert(oldSlots[n])
     await p.screenshot({path:join(out,key+'-old.jpg')})
   }
   await p.evaluate(({choice,seat})=>{
     const find=k=>document.querySelector('[data-action='+k+']')
     const target=document.querySelector('.warning [data-action=next]')||document.querySelector('.action-frame')&&find('next')||
       (seat?find('seat'):choice?document.querySelector('[data-action=choose][data-value="'+choice+'"]'):document.querySelector('.advance'))
     if(!target)throw Error('missing step')
     target.click()
   },{choice:chosen[cue.choice],seat:cue.seat})
 }
 await p.locator('.credits').waitFor()
 report.oldSteps=count
 const original=JSON.parse(await storage('profile'))
 assert.deepEqual(original.album.E2,chosen)
 assert.equal(oldSlots.filter(Boolean).length,6)
 report.oldRead=original.read.length
 await tap('title')
 await p.screenshot({path:join(out,'old-title.jpg')})
 await p.unroute('**/*')
 assert.equal(digest(await (await p.reload()).body()),report.newIndex)
 assert.deepEqual(JSON.parse(await storage('profile')),original)
 for(const [j,id] of wanted.entries()){
   await tap('slots');await tap('load',j+1)
   await readCue()
   const pos=await position(0),ref=JSON.parse(oldSlots[j+1])
   const {time,...loaded}=pos,{time:then,...expected}=ref
   assert.deepEqual(loaded,expected,id)
   const line=newScenes[pos.scene].lines[pos.line]
   const frame=frames.find(f=>f.scene===pos.scene&&f.from===pos.line&&story.matches(f,pos.choices))
   assert.equal(frame.id,id)
   await p.locator('.backdrop').evaluate(img=>img.decode())
   assert.equal(await p.locator('.backdrop').getAttribute('src'),frame.path)
   assert.equal(await p.locator('.line').textContent(),frame.shot.rewrite||line.text)
   assert.equal(await p.locator('.action-frame').count(),0)
   await p.screenshot({path:join(out,id+'-new.jpg')})
   report.points.push({id,slot:j+1,choices:pos.choices,history:pos.history.length,oldHash:digest(oldSlots[j+1])})
   await tap('next')
   const to=await position(0)
   assert(to.scene!==pos.scene||to.line!==pos.line)
 }
 for(let i=1;i<=6;i++)assert.equal(await storage('slot:'+i),oldSlots[i])
 const after=JSON.parse(await storage('profile'))
 assert.deepEqual(after.album,original.album)
 assert.deepEqual(after.settings,original.settings)
 assert(original.read.every(id=>after.read.includes(id)))
 assert.deepEqual(report.errors,[])
 report.pass=true
 console.log(report.compared,report.points.length,'slots',Object.keys(after.album),after.read.length)
}catch(e){
 report.failure=e.stack
 await p.screenshot({path:join(out,'failed.jpg')}).catch(()=>{})
 throw e
}finally{
 writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
 await browser.close()
}