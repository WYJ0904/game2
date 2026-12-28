import {chromium} from 'playwright'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {frames,lead,enter,storage,observe,scenes,json,url} from './g4-qa.mjs'
const [dir,pattern='.',shard='0',parts='1']=process.argv.slice(2)
const shots=frames.filter(f=>f.shot.voice&&new RegExp(pattern).test(f.id))
const crc=json('out/game-manifest.json')
const target=shots.filter((x,i)=>i%+parts===+shard)
const registered={...json('performance/recording/r6.json').takes,...json('performance/recording/g4.json').takes}
mkdirSync(dir,{recursive:true})
const results=[],failures=[]
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||chromium.executablePath()})
const summary=()=>writeFileSync(join(dir,'result-'+shard+'.json'),JSON.stringify({url,browser:browser.version(),pattern,total:target.length,results,failures},null,1))
const file=k=>join(dir,k+'.json')
try{
 const todo=target.filter(f=>{
  if(!existsSync(file(f.id)))return true
  const prev=json(file(f.id))
  if(!prev.pass||!prev.played.every(p=>p.digest===crc['media/'+p.path])||prev.visual!==f.path)return true
  results.push(f.id)
  return false
 })
 for(let j=0;j<todo.length;j+=6){
  const batch=todo.slice(j,j+6).map(f=>lead(f))
  const ctx=await browser.newContext({viewport:{width:1366,height:768},storageState:storage(batch)})
  const page=await ctx.newPage()
  page.setDefaultTimeout(17000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push([r.url(),r.status()])})
  await page.addInitScript(observe)
  await page.goto(url)
  await page.locator('.cover .primary').waitFor()
  for(const [i,item] of batch.entries()){
    const {frame:f}=item,{shot,id}=f
    const l=scenes[f.scene].lines[f.from]
    const text=shot.rewrite||l.text
    const parts=[shot,shot.reply].filter(Boolean)
    const capture=!!registered[shot.voice.split('/').at(-1).slice(0,-4)]||f.scene.startsWith('E')||!!shot.reply||['C02-011','C09-033','C09-035','C10-005','C11-012'].includes(id)
    const report={id,text,visual:f.path,errors:[],pass:false}
    try{
      const first=await page.evaluate(({id,capture})=>{hear.requested=id;hear.capture=capture;hear.chunks=[];return hear.records.length},{id,capture})
      await enter(page,item,i)
      await page.waitForFunction(({id,text,n,first})=>{
        const el=document.querySelector('.line')
        const entries=hear.records.slice(first).filter(r=>r.asset===id)
        return el?.textContent===text && (document.documentElement.dataset.voice==='failed'||
          entries.length>=n&&entries.every(e=>e.end)&&document.documentElement.dataset.voice==='idle')
      },{id,text,n:parts.length,first})
      await page.waitForTimeout(95)
      const data=await page.evaluate(({id,first})=>{
        const img=document.querySelector('.backdrop')
        return {rate:hear.rate,played:hear.records.slice(first).filter(r=>r.asset===id),loops:hear.loops.slice(-4),
          visual:img.getAttribute('src'),loaded:img.complete&&img.naturalWidth>0,
          speaker:document.querySelector('.speaker')?.textContent||'',button:document.querySelector('[data-action=voice]')?.title,
          status:document.documentElement.dataset.voice, title:document.querySelector('header .chapter')?.textContent}
      },{id,first})
      report.played=data.played
      report.inspect={...data,played:undefined}
      assert.equal(data.status,'idle')
      assert.equal(data.visual,f.path,id+' art')
      assert(data.loaded&&data.button)
      assert.equal(data.played.length,parts.length)
      assert.deepEqual(errors,[])
      for(const [index,r] of data.played.entries()){
        const p=parts[index],say=p.say||text
        const filename='media/'+r.path
        r.digest=crc[filename];r.rms=20*Math.log10(Math.sqrt(r.power/r.samples))
        r.who=p.spoken||l.who
        r.say=say
        r.speechOffset=text.indexOf(say)
        r.clockError=r.end-r.when-r.duration
        assert(r.speechOffset>=0&&r.text.length>r.speechOffset&&text.startsWith(r.text),id+' subtitle')
        assert.equal('./'+filename,p.voice)
        assert(r.digest&&r.playing==='running'&&!r.stop&&!r.overlap&&r.endedAt===id,id+' interrupted')
        assert(r.chain.some(c=>c[0]==='AudioDestinationNode'),id+' no Web Audio output')
        assert(r.clockError>=-.04&&r.clockError<.45,id+' clock drift '+r.clockError)
        assert(r.peak>.004&&r.peak<1&&r.rms>-52&&r.samples>=data.rate*r.duration*.70,id+' actual mix '+r.peak+' '+r.rms)
        if(index)assert(r.when>data.played[index-1].end)
      }
      if(capture){
       const pcm=await page.evaluate(()=>hear.spool())
       const bytes=Buffer.from(pcm,'base64')
       assert(bytes.length>1000)
       writeFileSync(join(dir,id+'.s16'),bytes)
      }
      report.pass=true
      results.push(id)
    }catch(e){
      report.errors=[...errors,e.stack]
      report.debug=await page.evaluate(()=>({asset:document.querySelector('.backdrop')?.dataset.asset,text:document.querySelector('.line')?.textContent,status:document.documentElement.dataset.voice,latest:hear.records.slice(-3)})).catch(()=>null)
      failures.push(id)
      console.log('failed',id,e.message.slice(0,150))
    }finally{
      writeFileSync(file(id),JSON.stringify(report,null,1))
      summary()
    }
    if(failures.length>=3)throw Error('Investigate '+failures.join())
  }
  console.log(shard,results.length,'/',target.length,failures.length)
  await ctx.close()
 }
 summary()
 assert.deepEqual(failures,[])
}finally{await browser.close()}
