import {chromium} from 'playwright'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {readScenes,routes} from './routes.mjs'
import {createStory} from '../dist/engine/story.js'
import spec from '../dist/contract.json' with {type:'json'}
const out=process.argv[2]
const scenes=await readScenes('dist')
const story=createStory(Object.values(scenes),spec)
const catalog=JSON.parse(readFileSync('out/cel-manifest.json','utf8'))
const groups=Object.groupBy(catalog.active,r=>r.scene)
const settings={volume:0,muted:true,hints:true,speed:0}
const version={schemaVersion:1,contentVersion:'1.0.0',settings}
const samples=new Map()
const touched=new Set()
for(const [id,answers] of Object.entries({...routes,alt:{...routes.E1,D06:'some'}})) {
  const s=story.start()
  while(s.screen==='play') {
    const {scene,line}=s
    const {choice,seat,warning}=story.point(s)
    const matches=groups[scene].filter(r=>r.from<=line && r.to>=line && story.matches(r,s.choices))
    assert.equal(matches.length,1,scene+'.'+line)
    const frame=matches[0]
    const name=(frame.sprite||frame.path).split('/').slice(-2).join('-').replace(/\.[a-f0-9]{16}\.webp$/,'')
    const key=choice||seat?scene+'-'+(choice||'seat'):name
    if (!samples.has(key) || (samples.get(key).warning && !warning)) samples.set(key,{
      name:key,scene,line,warning,frame,save:{...version,...structuredClone(s),time:Date.now()}
    })
    touched.add(frame.path)
    if(frame.sprite)touched.add(frame.sprite)
    assert.ok(story.step(s,seat?(id==='E7'?'exit':'seat'):choice?'choose':'next',answers[choice]))
  }
}
const all=[...samples.values()]
const missing=catalog.assets.filter(a=>!touched.has('./'+a.file)).map(a=>a.source)
console.log('Samples',all.length,'unseen',missing)
assert.deepEqual(missing,[])
const url='http://127.0.0.1:4174/'
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const report={browser:browser.version(),shots:[],errors:[],missing}
mkdirSync(out,{recursive:true})
const processed=new Set()
try {
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())})
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.url())})
  await page.goto(url)
  for(let i=0;i<all.length;i+=6){
    const batch=all.slice(i,i+6)
    await page.evaluate(({saves,version})=>{
      const prefix='after-the-bell:v1:'
      localStorage.setItem(prefix+'profile',JSON.stringify({...version,album:{},read:[]}))
      saves.forEach((save,i)=>localStorage.setItem(prefix+'slot:'+(i+1),JSON.stringify(save)))
    },{saves:batch.map(x=>x.save),version})
    await page.reload()
    for (const [j,x] of batch.entries()) {
      await page.locator('[data-action=slots]').click()
      await page.locator('[data-action=load][data-value="'+(j+1)+'"]').click()
      if(await page.locator('[data-action=skipWarning]').count() && !await page.locator('.line').count())await page.locator('[data-action=next]').click()
      await page.waitForFunction(path=>document.querySelector('.backdrop')?.getAttribute('src')===path,x.frame.path,{timeout:10000})
      await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('img.backdrop,img.actor')].map(i=>i.decode()))})
      const actor=await page.locator('img.actor').count()
      assert.equal(actor,Number(!!x.frame.sprite))
      if(actor)assert.equal(await page.locator('img.actor').getAttribute('src'),x.frame.sprite)
      for(const [width,height] of [[1366,768],[360,800],[800,360]]){
        await page.setViewportSize({width,height})
        const data=await page.evaluate(async()=>{
          await new Promise(requestAnimationFrame)
          const img=document.querySelector('.backdrop')
          const actor=document.querySelector('.actor')
          const box=img.getBoundingClientRect()
          const caption=document.querySelector('.caption').getBoundingClientRect()
          const top=document.querySelector('header').getBoundingClientRect().bottom
          const protectedShot=img.closest('.cinema').classList.contains('protected')
          const overflow=document.documentElement.scrollWidth>innerWidth || document.documentElement.scrollHeight>innerHeight ||
           [...document.querySelectorAll('.line,.choices button,.seat')].some(n=>{
             const b=n.getBoundingClientRect()
             return b.x<-.5 || b.y<-.5 || b.right>innerWidth+.5 || b.bottom>innerHeight+.5 || n.scrollHeight>n.clientHeight+1
           })
          return {protectedShot,overflow,fit:getComputedStyle(img).objectFit,box:[box.width,box.height],top,bottom:innerHeight-caption.top,
            unobstructed:box.top>=top-1 && box.bottom<=caption.top+1,width:img.naturalWidth,height:img.naturalHeight,
            fraction:box.width / box.height * img.naturalHeight / img.naturalWidth,
            offset:parseFloat(getComputedStyle(img).objectPosition)/100,
            actor:actor && [actor.naturalWidth,actor.naturalHeight]}
        })
        const file=x.name+'-'+width+'.jpg'
        await page.screenshot({path:out+'/'+file,type:'jpeg',quality:88,animations:'disabled'})
        report.shots.push({file,scene:x.scene,line:x.line,viewport:[width,height],...data})
        if(data.overflow || !data.width || (data.protectedShot && !data.unobstructed))report.errors.push(file)
        if(data.protectedShot && data.fit!=='contain') {
          const [left,right]=x.frame.focus ?? [0,1]
          const start=(1-data.fraction)*data.offset
          if(start>left+.002 || start+data.fraction<right-.002 || data.fraction>1.002)report.errors.push('crop '+file)
        }
      }
      processed.add(x.frame.path)
      if(x.frame.sprite)processed.add(x.frame.sprite)
    }
    console.log(i+batch.length,'/',all.length)
    writeFileSync(out+'/progress.json',JSON.stringify(report))
  }
  report.processed=processed.size
  assert.equal(processed.size,catalog.assets.length)
  assert.deepEqual(report.errors,[])
  report.pass=true
}finally{
  writeFileSync(out+'/report.json',JSON.stringify(report,null,2))
  await browser.close()
}