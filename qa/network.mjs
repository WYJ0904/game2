import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'node:http'
import {createReadStream,statSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,extname} from 'node:path'

const out=process.argv[2]
mkdirSync(out,{recursive:true})
const oldRoot='out/site-1798371768970/after-the-bell'
const old=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(!/^\/[a-z0-9_./-]*$/i.test(path) || path.includes('..')) return res.writeHead(400).end()
  const file=join(oldRoot,path==='/'?'index.html':path)
  const stat=statSync(file,{throwIfNoEntry:false})
  if(!stat?.isFile())return res.writeHead(404).end()
  const mime={'.svg':'image/svg+xml','.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.json':'application/json','.mp3':'audio/mpeg'}
  res.writeHead(200,{'Content-Type':mime[extname(file)],'Content-Length':stat.size,'Cache-Control':'no-store'})
  createReadStream(file).pipe(res)
})
await new Promise(r=>old.listen(0,'127.0.0.1',r))
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const limit={offline:false,latency:150,downloadThroughput:200000,uploadThroughput:90000}
const report={browser:browser.version(),limit,errors:[]}
try{
  for(const [name,url] of [['png','http://127.0.0.1:'+old.address().port+'/'],['webp','http://127.0.0.1:4173/after-the-bell/']]){
    const page=await browser.newPage({viewport:{width:1366,height:768}})
    page.setDefaultTimeout(45000)
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions',limit)
    const requests=[]
    page.on('pageerror',e=>report.errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())})
    page.on('request',r=>requests.push(new URL(r.url()).pathname))
    page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
    const title=async()=>{
      await page.goto(url,{waitUntil:'commit'})
      await page.locator('[data-action=start]').waitFor()
      return page.evaluate(async()=>{
        await document.querySelector('img.backdrop').decode()
        await new Promise(requestAnimationFrame)
        const all=performance.getEntriesByType('resource')
        return {renderMs:Math.round(performance.now()),bytes:all.reduce((n,r)=>n+r.encodedBodySize,performance.getEntriesByType('navigation')[0].encodedBodySize),
          files:all.map(r=>new URL(r.name).pathname)}
      })
    }
    report[name]=await title()
    console.log(name,report[name].renderMs,report[name].bytes)
    if(name==='png') {await page.close();continue}
    assert.ok(!requests.some(r=>/\.json$|\.mp3$|\/cel\//.test(r)))
    const click=key=>page.locator('[data-action='+key+']').first().click()
    await page.evaluate(()=>window.begin=performance.now())
    await click('start')
    await page.locator('.play').waitFor()
    const ready=async()=>page.evaluate(async()=>{
      await document.querySelector('.backdrop').decode()
      await new Promise(requestAnimationFrame)
      return Math.round(performance.now()-window.begin)
    })
    report.startVisibleMs=await ready()
    await page.waitForLoadState('networkidle')
    report.startImages=requests.filter(x=>x.includes('/cel/'))
    assert.ok(report.startImages.length<=3)
    await click('settings')
    await page.locator('[data-action=speed][data-value="0"]').click()
    await click('muted')
    await click('close')
    await page.evaluate(()=>{
      window.gaps=0;window.frames=0
      const tick=()=>{
        window.frames++
        const visible=[...document.querySelectorAll('.cinema .backdrop,.cinema .outgoing-frame')].some(i=>i.naturalWidth && +getComputedStyle(i).opacity>0)
        if(!visible)window.gaps++
        if(!window.done)requestAnimationFrame(tick)
      }
      tick()
      for(let i=0;i<20&&!document.querySelector('[data-action=seat]');i++)document.querySelector('[data-action=next]').click()
      window.begin=performance.now()
      document.querySelector('[data-action=seat]').click()
    })
    report.firstChapterMs=await ready()
    const entries=JSON.parse(readFileSync('dist/illustrations.json'))
    const seek=async(scene,i)=>{
      const path=entries.find(s=>s.scene===scene&&s.from<=i&&s.to>=i).path
      await page.evaluate(([target,n])=>{
        for(let k=0;k<150;k++) {
          const save=JSON.parse(localStorage.getItem('after-the-bell:v1:slot:0'))
          if(save.scene===target && save.line===n)return
          const btn=document.querySelector('[data-action=next]')
          if(!btn)throw Error('unexpected stop '+save.scene+' '+save.line)
          btn.click()
        }
        throw Error('missed target')
      },[scene,i])
      await page.waitForFunction(path=>document.querySelector('img.backdrop')?.getAttribute('src')===path,path)
      await ready()
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(500)
      assert.equal(await page.locator('img.backdrop').getAttribute('src'),path)
      assert.equal(await page.locator('.outgoing-frame').count(),0)
    }
    await seek('C01',8)
    await seek('C02',8)
    const data=await page.evaluate(()=>{
      window.done=true
      const imgs=performance.getEntriesByType('resource').filter(r=>r.name.includes('/cel/'))
      return {frames:window.frames,gaps:window.gaps, transfers:imgs.filter(r=>r.transferSize>0).map(r=>new URL(r.name).pathname)}
    })
    report.rapid=data
    assert.ok(data.frames>0 && data.gaps===0)
    assert.equal(data.transfers.length,new Set(data.transfers).size)
    await click('title')
    report.warm=await title()
    assert.deepEqual(report.errors,[])
    report.pass=true
  }
} finally {
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
  await browser.close()
  old.close()
}