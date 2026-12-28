import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir=process.argv[2]
mkdirSync(dir,{recursive:true})
const origin='http://127.0.0.1:'+Number(process.env.GAME_PORTAL_PORT||4173)+'/'
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const result={errors:[],sizes:[],navigations:[]}
try {
  for (const [width,height,touch] of [[1366,768,false],[360,800,true],[393,853,true],[800,360,true]]) {
    const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
    const loads=[]
    page.on('request',r=>loads.push(new URL(r.url()).pathname))
    page.on('pageerror',e=>result.errors.push(e.message))
    page.on('console',m=>{ if(['warning','error'].includes(m.type())) result.errors.push(m.text()) })
    await page.goto(origin)
    assert.equal(page.url(),origin)
    assert.match(await page.title(),/裂痕档案.*下课见/)
    assert.ok(!loads.some(path=>path.endsWith('.js') || path.startsWith('/api/')))
    assert.equal(await page.locator('script').count(),0)
    assert.equal(await page.locator('main a').count(),2)
    const layout=()=>page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect().toJSON()
      return {top:rect('header'),a:rect('.case'),b:rect('.bell'),width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,
        duration:getComputedStyle(document.querySelector('main')).transitionDuration,
        ok:[...document.images].every(img=>img.naturalWidth && getComputedStyle(img).objectFit==='cover')}
    })
    const initial=await layout()
    assert.ok(initial.ok)
    const {a,b,top}=initial
    assert.equal(initial.width,width)
    assert.equal(initial.height,height)
    assert.equal(a.y,top.bottom)
    assert.equal(b.bottom,height)
    if (height>width) {
      assert.equal(a.bottom,b.top)
      assert.equal(a.width,width)
      assert.equal(b.width,width)
      assert.ok(Math.abs(a.height-(height-top.height)/2)<.1 && Math.abs(a.height-b.height)<.1)
    } else {
      assert.equal(a.width,width/2)
      assert.equal(a.right,b.left)
      assert.equal(b.width,width/2)
    }
    result.sizes.push({width,height,header:top.height,panels:[a.width,a.height,b.width,b.height],loads:[...loads]})
    const snap=name=>page.screenshot({path:dir+'/'+name+'.png'})
    await snap('portal-'+width)
    if(!touch) {
      assert.equal(initial.duration,'0.55s')
      const move=async(x,y,ratio,name)=>{
        await page.mouse.move(x,y)
        await page.waitForTimeout(640)
        const {a,b}=await layout()
        assert.ok(Math.abs(a.width-width*ratio)<.1)
        assert.equal(a.right,b.left)
        result[name]=[a.width,b.width]
        await snap(name)
      }
      await move(35,300,.65,'left')
      await move(width-35,300,.35,'right')
      await page.evaluate(()=>{
        window.samples=[]
        function tick(){
          const a=document.querySelector('.case').getBoundingClientRect()
          const b=document.querySelector('.bell').getBoundingClientRect()
          samples.push([a.right,b.left,b.right,document.documentElement.scrollWidth])
          if(!window.done)requestAnimationFrame(tick)
        }
        tick()
      })
      for(const x of [45,1300,75,1340,35,1320,30]) {await page.mouse.move(x,280);await page.waitForTimeout(80)}
      await move(20,10,.5,'reset')
      const samples=await page.evaluate(()=>{window.done=true;return window.samples})
      assert.ok(samples.length>5 && samples.every(([r,l,end,sw])=>r===l && end===width && sw===width))
      result.sampleCount=samples.length
      result.intermediate=samples.some(([r])=>r>width*.51 && r<width*.64)
      assert.ok(result.intermediate)
      await page.emulateMedia({reducedMotion:'reduce'})
      assert.equal((await layout()).duration,'0s')
      await page.mouse.move(20,300)
      assert.ok(Math.abs((await layout()).a.width-width*.65)<.1)
      result.reducedMotion=true
    }
    for (const [selector,to,ready] of [['.bell','after-the-bell/','[data-action=start]'],['.case','fracture-files/','#home-title']]) {
      const link=page.locator('main a'+selector)
      if(touch)await link.tap()
      else await link.click()
      await page.locator(ready).waitFor({timeout:8000})
      assert.equal(page.url(),origin+to)
      result.navigations.push([width,to])
      await page.goto(origin)
    }
    await page.close()
  }
  for (const path of ['after-the-bell/missing.js','after-the-bell/media/no.svg','after-the-bell/story/none.json','assets/no.png','play/missing.js']) {
    const r=await fetch(origin+path)
    assert.equal(r.status,404)
    assert.doesNotMatch(r.headers.get('content-type'),/html/)
  }
  result.missingAssets=5
  assert.deepEqual(result.errors,[])
  result.pass=true
} finally {
  console.log(result)
  writeFileSync(dir+'/report.json',JSON.stringify(result,null,2))
  await browser.close()
}