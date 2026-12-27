import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=process.argv[2]
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const report={requests:[],errors:[],checks:[]}
try{
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('response',r=>{if(r.url().endsWith('.mp3')) report.requests.push([new URL(r.url()).pathname,r.status(),r.headers()['content-type']])})
  await page.addInitScript(()=>{
    const proto=AudioContext.prototype
    const make=proto.createBufferSource
    window.live=new Set()
    window.events=[]
    proto.createBufferSource=function(){
      const source=make.call(this)
      const start=source.start
      source.start=function(...args){
        const result=start.apply(this,args)
        window.live.add(this)
        window.events.push({type:this.loop?'loop':'sfx',duration:this.buffer.duration})
        this.addEventListener('ended',()=>window.live.delete(this),{once:true})
        return result
      }
      return source
    }
  })
  const click=name=>page.locator('[data-action='+name+']').first().click()
  await page.goto('http://127.0.0.1:4174/')
  await page.locator('[data-action=start]').waitFor()
  assert.equal(report.requests.length,0)
  assert.equal(await page.evaluate(()=>events.length),0)
  report.checks.push('no autoplay on title')
  await click('settings')
  await page.locator('[data-action=speed][data-value="0"]').click()
  await click('close')
  await click('start')
  await page.waitForFunction(()=>[...live].some(s=>s.loop))
  await click('settings')
  await click('muted')
  await page.waitForFunction(()=>!live.size)
  await click('muted')
  await page.waitForFunction(()=>live.size===1)
  await click('close')
  report.checks.push('music starts after input; mute releases, unmute resumes')
  await page.evaluate(()=>{
    for (let i=0;i<30 && !document.querySelector('[data-action=seat]');i++) document.querySelector('[data-action=next]').click()
  })
  await click('seat')
  await page.waitForFunction(()=>events.some(e=>e.type==='sfx') && events.filter(e=>e.type==='loop').length>=3)
  await page.waitForTimeout(650)
  assert.equal(await page.evaluate(()=>[...live].filter(s=>s.loop).length),1)
  report.checks.push('P00 to C01 changes track, old loop released')
  await click('title')
  await page.waitForFunction(()=>!live.size)
  report.events=await page.evaluate(()=>events)
  assert.equal(report.requests.length,2)
  assert.ok(report.requests.every(r=>r[1]===200 && r[2]==='audio/mpeg'))
  assert.deepEqual(report.errors,[])
  report.checks.push('returning to title releases all sources')
  report.pass=true
} finally {
  await browser.close()
  console.log(report)
  writeFileSync(out+'/audio.json',JSON.stringify(report,null,2))
}