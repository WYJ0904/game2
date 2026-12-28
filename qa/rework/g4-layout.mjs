import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {frames,lead,storage,enter,url,defaults,scenes,json,control} from './g4-qa.mjs'
import {inspect} from './inspect-layout.mjs'
const [dir,filter]=process.argv.slice(2)
const changed=new Set([...json('performance/recording/additions.json').records.map(x=>x.anchor),
 ...'P00-007 C02-000 C02-007 C02-008 C02-009 C02-010 C02-011 C02-034 C05-030 C05-031 C05-032 C06-001 C06-002 C06-003 C06-004 C09-011 C09-012 C09-017 C09-029 C09-030 C09-031 C09-032 C09-033 C09-035 C09-049 C10-029 C10-034 C12-000 C12-001 C12-008 C12-009 C12-010 C12-011 C12-012 C12-013 C12-019 C12-020 C12-035 C12-039 C13-004 C13-005 C15-000 C15-028 E1-000 E1-014 E2-001 E2-008 E2-011 E3-007 E4-002 E4-005 E4-013 E5-001 E5-002 E5-010 E6-008 E6-009 E7-009'.split(' ')])
const focus=frames.filter(f=>filter?new RegExp(filter).test(f.id):changed.has(f.id))
const visual=/^(?:P00-007|C01-000|C02-00[89]|C02-01[01]|C02-034|C05-031|C06-00[124]|C06-043|C09-0(?:11|17|22|32|49)|C10-0(?:29|34)|C12-0(?:00|12|13|19|20|39)|C13-004|C15-00[0]|C15-028|E1-0(?:00|14)|E[2-7]-\d+)$/
const batchBrowser=await chromium.launch({executablePath:process.env.CHROME_PATH||chromium.executablePath()})
async function run(width,height){
 const label=width+'x'+height
 const out=join(dir,label)
 mkdirSync(out,{recursive:true})
 const report={label,rows:[],errors:[],extras:[]}
 const reportPath=join(out,'rows.json')
 const save=()=>writeFileSync(reportPath,JSON.stringify(report,null,1))
 for(let j=0;j<focus.length;j+=6){
  const batch=focus.slice(j,j+6).map(f=>lead(f))
  const ctx=await batchBrowser.newContext({viewport:{width,height},hasTouch:width<1000,isMobile:width<1000,storageState:storage(batch,{...defaults,muted:true,speed:0})})
  const page=await ctx.newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
  await page.goto(url)
  for(const [i,item] of batch.entries()){
    const {frame:f}=item,k=f.id
    try{
      await enter(page,item,i)
      const expected=f.shot.rewrite||scenes[f.scene].lines[f.from].text
      await page.waitForFunction(t=>document.querySelector('.line')?.textContent===t,expected)
      if(f.shot.introPath){
        const intro=page.locator('.action-frame')
        await intro.waitFor()
        assert.equal(await intro.getAttribute('src'),f.shot.introPath)
        await intro.evaluate(el=>el.decode())
        await page.waitForTimeout(260)
        await page.screenshot({path:join(out,k+'-intro.jpg'),quality:92})
        await intro.waitFor({state:'detached'})
        report.extras.push(k)
      }
      await page.evaluate(async()=>{
       await Promise.all(Array.from(document.images,x=>x.decode()))
       await Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished))
      })
      const row=await page.evaluate(inspect,f)
      assert.equal(await control(page,'voice').count(),f.shot.voice?1:0)
      const size=await page.locator('.line').evaluate(el=>({h:el.scrollHeight,shown:el.clientHeight,rect:el.getBoundingClientRect().toJSON(),windowWidth:innerWidth,windowHeight:innerHeight}))
      if(size.h>size.shown+1||size.windowHeight!==height||size.windowWidth!==width)row.faults.push('line clipped or viewport mismatch')
      if(row.faults.length)console.log(label,k,row.faults)
      if(filter||visual.test(k)||row.faults.length)await page.screenshot({path:join(out,k+'.jpg'),quality:91})
      report.rows.push({...row,id:k,text:expected,path:f.path,size})
      save()
    }catch(err){report.errors.push([k,err.stack]);save();throw err}
  }
  await ctx.close()
 }
 return {label,count:report.rows.length,extra:report.extras.length,errors:report.errors,issues:report.rows.filter(x=>x.faults.length).map(x=>x.id)}
}
try{
 const results=await Promise.all([[1366,768],[360,800],[800,360]].map(v=>run(...v)))
 writeFileSync(join(dir,'summary.json'),JSON.stringify({manifest:createHash('sha256').update(readFileSync('dist/illustrations.json')).digest('hex'),browser:batchBrowser.version(),results},null,2))
 console.log(results)
 for(const r of results){assert.equal(r.count,focus.length);assert.deepEqual(r.errors,[]);assert.deepEqual(r.issues,[])}
}finally{await batchBrowser.close()}
