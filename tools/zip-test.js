import {chromium} from 'playwright'
import {mkdirSync,writeFileSync,readFileSync,mkdtempSync,statSync,createReadStream} from 'node:fs'
import {createServer} from 'node:http'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {routes} from '../qa/routes.mjs'

const out=process.argv[2]
mkdirSync(out,{recursive:true})
const root=mkdtempSync('out/zip-test-')
const zip='out/after-the-bell-v1.0.zip'
execFileSync('tar',['-xf',zip,'-C',root])
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const manifest=JSON.parse(readFileSync('out/game-manifest.json','utf8'))
for(const [name,hash] of Object.entries(manifest))assert.equal(sha(root+'/'+name),hash)
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  const name=path==='/'?'index.html':path.slice(1)
  if(!Object.hasOwn(manifest,name))return res.writeHead(404).end()
  const type={js:'text/javascript',html:'text/html',css:'text/css',json:'application/json',webp:'image/webp',svg:'image/svg+xml',mp3:'audio/mpeg'}[name.split('.').at(-1)]
  res.writeHead(200,{'Cache-Control':'private, max-age=600','Content-Type':type,'Content-Length':statSync(root+'/'+name).size})
  createReadStream(root+'/'+name).pipe(res)
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const report={zip:sha(zip),git:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),browser:browser.version(),audio:[],errors:[],completed:{}}
try{
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.url()); if(r.url().endsWith('.mp3'))report.audio.push(r.url().split('/').pop())})
  await page.goto('http://127.0.0.1:'+server.address().port+'/')
  const click=action=>page.locator('[data-action='+action+']').first().click()
  await click('settings')
  await page.locator('[data-action=speed][data-value="0"]').click()
  await click('close')
  for (const [id,answers] of Object.entries(routes)) {
    await click('start')
    if(id!=='E1')await click('confirm')
    const result=await page.evaluate(async({id,answers})=>{
      const key='after-the-bell:v1:slot:0'
      const find=name=>document.querySelector('[data-action='+name+']')
      let count=0
      for(let i=0;i<1000;i++){
        const end=document.querySelector('.credits')
        if (end) {
          const s=JSON.parse(localStorage.getItem(key))
          return {scene:end.dataset.scene,choices:s.choices,title:end.querySelector('h1').innerText,count}
        }
        if (find('seat')) find(id==='E7'?'exit':'seat').click()
        else if(find('choose')){
          const code='D'+String(++count).padStart(2,'0')
          document.querySelector('[data-action=choose][data-value="'+answers[code]+'"]').click()
        }else find('next').click()
        if (i%40===0)await new Promise(requestAnimationFrame)
      }
      throw Error('No ending reached')
    },{id,answers})
    assert.equal(result.scene,id)
    assert.deepEqual(result.choices,answers)
    assert.equal(result.count,id==='E7'?0:14)
    await page.locator('.backdrop').evaluate(i=>i.decode())
    await page.screenshot({path:out+'/'+id+'.png'})
    report.completed[id]=result
    console.log(id,result.title)
    await click('title')
  }
  assert.deepEqual(report.errors,[])
  const loaded=new Set(report.audio)
  const shared=Object.keys(manifest).filter(k=>/^media\/(music|audio)\/.*\.mp3$/.test(k))
  assert.equal(shared.length,24)
  for(const file of shared)assert.ok(loaded.has(file.split('/').at(-1)),file)
  assert.ok(loaded.size>shared.length,'missing dialogue')
  report.uniqueAudio=loaded.size
  report.pass=true
}finally {
  writeFileSync(out+'/report.json',JSON.stringify(report,null,2))
  await browser.close()
  server.close()
}