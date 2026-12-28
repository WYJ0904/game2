import {chromium} from 'playwright'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {frames,lead,storage,observe,control} from './g4-qa.mjs'
import {routes} from '../routes.mjs'
const [origin,output,receiptPath,scope='all']=process.argv.slice(2)
const production=origin==='https://game.thewyj.uk'
assert(production||/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
const receipt=JSON.parse(readFileSync(receiptPath,'utf8'))
const report={origin,mode:production?'production':'isolated',at:new Date().toISOString(),assets:[],api:[],pages:[],interactions:[],errors:[],dropped:[],pass:false}
mkdirSync(output,{recursive:true})
const save=()=>writeFileSync(join(output,'report.json'),JSON.stringify(report,null,2))
const digest=b=>createHash('sha256').update(b).digest('hex')
const paths=['/fracture-files/','/play','/prototype','/forensics','/workbench']
const request=async(path,extra={})=>fetch(origin+path,{signal:AbortSignal.timeout(20000),redirect:'manual',...extra})
async function resource(path,k,expected=200){
 const response=await request(path)
 const b=Buffer.from(await response.arrayBuffer())
 const hash=digest(b)
 const meta={path,expected,code:response.status,bytes:b.length,hash,cache:response.headers.get('Cache-Control'),type:response.headers.get('content-type'),framing:response.headers.get('x-frame-options'),cf:response.headers.get('cf-cache-status')}
 report.assets.push(meta)
 assert.equal(response.status,expected,path)
 if(k){assert.equal(hash,receipt.files['dist/'+k],path+' hash');if(k.endsWith('html')&&production)assert.equal(meta.framing,'DENY',path)}
 else assert(!b.toString('utf8').includes('id="root"'),path)
 return b
}
const stem='/after-the-bell/'
async function pages(){
 for(const [p,k] of [['/','index.html'],['/selection.css','selection.css'],[stem,'after-the-bell/index.html'],['/fracture-files/','fracture-files/index.html']])await resource(p,k)
 for(const p of paths.slice(1)) for(const ending of ['','/'])await resource(p+ending+'?qa=g4','fracture-files/index.html')
 for(const p of ['/api/auth/session','/api/qa-unknown']){
  const r=await request(p)
  const j=await r.json()
  const data={path:p,status:r.status,mode:j.status||j.code||j.error?.code,cache:r.headers.get('cache-control'),referrer:r.headers.get('referrer-policy'),nosniff:r.headers.get('x-content-type-options')}
  report.api.push(data)
  assert.equal(r.status,p.endsWith('session')?200:404)
  if(p.endsWith('session'))assert.equal(j.status,production?'guest':'unconfigured')
  if(production){assert.match(data.cache||'',/no-store/);assert.equal(data.nosniff,'nosniff')}
 }
 save()
 const keys=['start.js','ui/index.js','ui/style.css','engine/story.js','engine/storage.js','engine/app.js','engine/illustrations.js','media/sound.js','illustrations.json','contract.json','story/y1/scenes.json','story/y2/scenes.json','story/y3/scenes.json','sunset.webp']
 for(const k of ['C02-010','C15-026','E1-010','E7-012','E3-007','E5-001'])keys.push(frames.find(f=>f.id===k).path.slice(2))
 for(const id of ['C01-008','C02-009A','C06-018','C06-043B','C07-041A','C08-014','C09-031A','C09-032','C10-029','C12-039','E2-008'])keys.push('media/voice/'+id+'.mp3')
 for(let i=0;i<keys.length;i+=4)await Promise.all(keys.slice(i,i+4).map(k=>resource(stem+k,'after-the-bell/'+k)))
 const old=Object.keys(receipt.files).filter(k=>/^dist\/assets\/.*\.(js|css)$/.test(k))
 for(let i=0;i<old.length;i+=4)await Promise.all(old.slice(i,i+4).map(k=>resource(k.slice(4),k.slice(5))))
 await resource('/assets/hero-opening.webp','assets/hero-opening.webp')
 for(const path of ['/assets/g4-absent.js','/after-the-bell/media/g4-absent.webp','/after-the-bell/media/voice/C02-010.mp3'])await resource(path,null,404)
 for(const key of [Object.keys(receipt.files).find(k=>k.endsWith('.mp4')),'dist/after-the-bell/media/voice/C09-031A.mp3']){
  const r=await request(key.slice(4),{headers:{Range:'bytes=32-255'}})
  const b=Buffer.from(await r.arrayBuffer())
  const local=readFileSync(join(receiptPath,'..','pages',key))
  report.assets.push({path:key.slice(4),code:r.status,range:r.headers.get('content-range'),bytes:b.length})
  assert(r.status===206||r.status===200)
  if(r.status===206){assert(b.equals(local.subarray(32,256)));assert.equal(r.headers.get('content-range'),'bytes 32-255/'+local.length)}
  else assert.equal(digest(b),receipt.files[key])
 }
}
async function ui(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||chromium.executablePath()})
 report.browser=browser.version()
 try{
  const fixture=['C02-010','C09-032','C12-039'].map(k=>lead(frames.find(f=>f.id===k),false,routes.E1))
  const state=storage(fixture)
  state.origins[0].origin=origin
  for(const mobile of [false,true]){
   const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},isMobile:mobile,hasTouch:mobile,...(mobile?{storageState:state}:{})})
   await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url())
    if((u.origin===origin&&['GET','HEAD'].includes(req.method()))||['data:','blob:'].includes(u.protocol))return route.continue()
    report.dropped.push([u.origin===origin?'same-site':'external',req.method(),u.pathname.slice(0,70)])
    return route.abort()
   })
   const p=await ctx.newPage()
   p.setDefaultTimeout(22000)
   p.on('pageerror',e=>report.errors.push(e.message.slice(0,180)))
   p.on('response',r=>{if(r.status()>=400&&new URL(r.url()).pathname.startsWith(stem))report.errors.push([r.status(),new URL(r.url()).pathname])})
   await p.addInitScript(observe)
   const click=async(k,v)=>mobile?control(p,k,v).tap():control(p,k,v).click()
   const capture=async name=>p.screenshot({path:join(output,(mobile?'phone-':'pc-')+name+'.jpg'),quality:89})
   const here=id=>p.waitForFunction(k=>document.querySelector('img.backdrop')?.dataset.asset===k,id)
   const waitForAudio=async(ids,from=0)=>{
    await p.waitForFunction(({ids,from})=>ids.every(id=>hear.records.slice(from).some(r=>r.id===id&&r.end))&&document.documentElement.dataset.voice==='idle',{ids,from})
    const records=await p.evaluate(({ids,from})=>hear.records.slice(from).filter(r=>ids.includes(r.id)),{ids,from})
    assert.deepEqual(records.map(r=>r.id),ids)
    for(const r of records)assert(!r.stop&&!r.overlap&&r.peak>.003&&r.peak<1&&r.end-r.when>=r.duration-.045&&r.playing==='running',r.id)
    report.interactions.push({device:mobile?'mobile':'desktop',voice:records.map(r=>[r.id,r.asset,r.duration,r.peak,r.text])})
   }
   await p.goto(origin+'/')
   await p.locator('.bell').waitFor()
   assert.equal(await p.locator('main a').count(),2)
   await capture('hub')
   await p.locator('.bell').click()
   await control(p,'start').waitFor()
   assert.equal(p.url(),origin+stem)
   if(!mobile){
    await click('start')
    await here('P00-000')
    await p.locator('.line:not([aria-busy])').waitFor()
    await click('next');await here('P00-001')
    await waitForAudio(['P00-001'])
    await click('slots');await click('save',1)
    await p.reload();await click('load',0);await here('P00-001')
    await waitForAudio(['P00-001'])
    const slot1=await p.evaluate(()=>JSON.parse(localStorage.getItem('after-the-bell:v1:slot:1')))
    assert.equal(slot1.line,1);assert.equal(slot1.scene,'P00')
    await click('next');await here('P00-002')
    await click('slots');await click('load',1);await here('P00-001')
    await capture('restored')
    report.interactions.push({saved:true,reload:true,loaded:1})
   }else{
    await click('slots');await click('load',1);await here('C02-010')
    await p.locator('.backdrop').evaluate(el=>el.decode())
    await capture('duty')
    await click('slots');await click('load',2);await here('C09-032')
    await waitForAudio(['C09-031A','C09-032']);await capture('speaking')
    const n=await p.evaluate(()=>hear.records.length)
    await click('voice');await waitForAudio(['C09-031A','C09-032'],n)
    await click('slots');await click('load',3);await here('C12-039');await waitForAudio(['C12-039'])
   }
   const prior=await p.evaluate(()=>localStorage.getItem('after-the-bell:v1:slot:1'))
   await p.goto(origin+'/');await p.locator('main .case').click();await p.locator('#home-title').waitFor();await capture('legacy')
   for(const [path,selector] of (mobile?[]:[['/play','[data-testid=fh-opening-scene]'],['/workbench','[data-testid=case-opening-sequence]'],['/forensics','main.fx .fx-view'],['/prototype','[data-testid=vs-elevator-scene]']])){
    await p.goto(origin+path);await p.locator(selector).waitFor()
    report.pages.push(path)
   }
   assert.equal(await p.evaluate(()=>localStorage.getItem('after-the-bell:v1:slot:1')),prior)
   await ctx.close();save()
  }
  assert.deepEqual(report.errors,[])
 }finally{await browser.close()}
}
try{
 if(scope!=='ui')await pages()
 if(scope!=='http')await ui()
 report.pass=true
 console.log('OK',origin,report.assets.length,report.pages.length,report.interactions.length,report.api)
}catch(e){report.failure=e.stack;throw e}finally{save()}
