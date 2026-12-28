// node qa/controls.mjs http://127.0.0.1:4173/after-the-bell/ [report-directory]
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {session} from './session.mjs'

const url = new URL(process.argv[2] || 'http://127.0.0.1:4173/after-the-bell/')
assert.ok(url.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname))
const out = process.argv[3]
const response = await fetch(new URL('story/y1/scenes.json',url),{redirect:'error'})
assert.equal(response.status,200)
const year = await response.json()
const lines = Object.fromEntries(year.map(s=>[s.id,s.lines]))
const seat = lines.P00.findIndex(l=>l.seat)
const question = lines.C02.findIndex(l=>l.choice==='D01')
assert.ok(seat>5 && question>2)

const report = {start:new Date().toISOString(),url:url.href,checks:[],timings:[],errors:[]}
const {page,context,browser,touch,close} = await session()
const key = k=>page.keyboard.press(k)
const action = (name,value) => page.locator('[data-action="'+name+'"]'+(value==null?'':'[data-value="'+value+'"]'))
const click = (name,value)=>action(name,value).click()
const pressed = async (name,expected,value)=>assert.equal(await action(name,value).getAttribute('aria-pressed'),String(expected),name)
const state = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('after-the-bell:v1:slot:0')))
const profile = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('after-the-bell:v1:profile')))
const position = s=>[s.scene,s.line,s.choices,s.history.length]
const waitText = ()=>page.locator('.line:not([aria-busy=true])').waitFor()
async function nextOnce() {
  await waitText()
  const before = await state()
  const intro = page.locator('.action-frame')
  if (before.scene==='C02' && before.line===11) {
    await intro.waitFor({state:'visible'})
    assert.match(await intro.getAttribute('src'),/\/y1Corner\./)
    await intro.waitFor({state:'detached'})
    assert.deepEqual(position(await state()),position(before))
    assert.match(await page.locator('.backdrop').getAttribute('src'),/\/y1Repair\./)
    report.checks.push('C02.11 finishes both shots before keyboard advance')
  } else {
    await intro.waitFor({state:'detached'})
  }
  await key('Space')
  assert.equal((await state()).history.length,before.history.length+1,before.scene+'.'+before.line)
}
const at = async (id,index)=>{
  await waitText()
  const s = await state()
  assert.deepEqual([s.scene,s.line],[id,index])
  assert.equal(await page.locator('.play').getAttribute('data-scene'),id)
  assert.equal(await page.locator('.line').innerText(),lines[id][index].text)
}
const waitPosition = async (scene,line,timeout)=>page.waitForFunction(([id,n])=>{
  const s=JSON.parse(localStorage.getItem('after-the-bell:v1:slot:0'))
  return s.scene===id && s.line===n
},[scene,line],{timeout})
const autoMs = async ()=>1400+88*Array.from(await page.locator('.line').innerText()).length

// Real elapsed time, with no clock replacement or timer overrides. The pause
// observation is longer than the entire normal interval for the current line.
async function stationary(label,ms) {
  const before = position(await state())
  const start = performance.now()
  await page.waitForTimeout(ms)
  assert.deepEqual(position(await state()),before,label)
  report.timings.push({label,waitMs:ms,elapsedMs:Math.round(performance.now()-start)})
}
async function timed(label,trigger,scene,line,ms) {
  const start = performance.now()
  await trigger()
  await waitPosition(scene,line,ms+3000)
  const elapsed = Math.round(performance.now()-start)
  report.timings.push({label,expectedMs:ms,elapsedMs:elapsed})
  assert.ok(elapsed>=ms-20 && elapsed<=ms+3000,label+' elapsed '+elapsed)
  await at(scene,line)
}
async function lockedAlbum() {
  await click('album')
  await page.locator('.album .entry strong').first().waitFor()
  assert.deepEqual(await page.locator('.album .entry strong').allTextContents(),Array(7).fill('尚未抵达'))
  assert.equal(await action('replay').count(),0)
  await key('Escape')
  await page.locator('dialog').waitFor({state:'hidden'})
}
async function rewind(menu,index) {
  await click(menu)
  await click('back',index)
  await click('confirm')
  await page.locator('dialog').waitFor({state:'hidden'})
}
async function checkHidden(show,restore,label,pauseMs=0) {
  const before = position(await state())
  const text = await page.locator('.line').innerText()
  await show()
  await action('restore').waitFor()
  assert.equal(await page.locator('.play header,.play .dialogue,.play .tools,.play .choices').count(),0)
  const box = await action('restore').boundingBox()
  const {width,height} = page.viewportSize()
  assert.ok(box.x<=1 && box.y<=1 && box.width>=width-1 && box.height>=height-1)
  await page.waitForFunction(()=>{
    const frame = document.querySelector('.cinema img.backdrop')
    return frame?.complete && frame.naturalWidth>0 && !document.querySelector('.outgoing-frame')
  })
  if (pauseMs) await stationary('hidden timer suspended',pauseMs)
  await restore()
  await action('hide').waitFor()
  assert.equal(await page.locator('.line').innerText(),text)
  assert.deepEqual(position(await state()),before)
  report.checks.push(label)
}

async function run() {
  report.browser = browser.version()
  page.setDefaultTimeout(6500)
  await context.route('**/*',r=>{
    const target = new URL(r.request().url())
    if (target.origin===url.origin || ['data:','blob:'].includes(target.protocol)) return r.continue()
    report.errors.push('external request '+target.origin)
    return r.abort()
  })
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') report.errors.push(m.text())})
  page.on('response',r=>{if(r.status()>=400) report.errors.push(r.status()+' '+r.url())})
  const desktop = {width:1366,height:768}
  await page.setViewportSize(desktop)
  await page.goto(url.href)
  await action('start').waitFor()
  assert.equal(await state(),null)
  await lockedAlbum()
  await key('Escape')
  const volume = page.locator('input[name=volume]')
  assert.equal(await volume.inputValue(),'65')
  await volume.press('ArrowLeft')
  assert.equal(await volume.inputValue(),'64')
  await click('muted')
  await click('hints')
  await click('speed',0.5)
  await key('Escape')
  const expected = {volume:0.64,musicVolume:.62,voiceVolume:1,ambientVolume:.5,sfxVolume:.78,muted:true,hints:true,speed:0.5}
  assert.deepEqual((await profile()).settings,expected)
  await page.reload()
  await click('settings')
  await pressed('muted',true)
  await pressed('hints',true)
  await pressed('speed',true,0.5)
  assert.equal(await volume.inputValue(),'64')
  await key('Escape')
  await page.reload()
  await action('start').waitFor()
  await key('Enter')
  await page.locator('.line[aria-busy=true]').waitFor()
  await key('Space')
  await at('P00',0)
  assert.deepEqual((await state()).settings,expected)
  await key('Enter')
  await page.locator('.line[aria-busy=true]').waitFor()
  await key('Space')
  await at('P00',1)
  await key('Escape')
  await click('speed',0)
  await key('Escape')
  await page.locator('dialog').waitFor({state:'hidden'})
  assert.ok(await action('fast').isDisabled())
  report.checks.push('locked album, persistent volume/mute/hints/speed, Enter advances and Space completes typing')

  await checkHidden(()=>key('h'),()=>key('h'),'H hides and restores')
  await checkHidden(()=>click('hide'),()=>page.mouse.click(54,120),'mouse restores without advancing')
  for (const size of [{width:360,height:800},{width:800,height:360}]) {
    await page.setViewportSize(size)
    await checkHidden(()=>touch(action('hide')),()=>touch(action('restore')),'touch hide and restore '+size.width+'x'+size.height)
  }
  await page.setViewportSize(desktop)
  const interval = await autoMs()
  await click('auto')
  await pressed('auto',true)
  await checkHidden(()=>key('h'),()=>key('Escape'),'Escape restores from hidden mode',interval+300)
  await pressed('auto',true)
  await key('Escape')
  await page.locator('dialog[open] .settings').waitFor()
  await key('h')
  assert.equal(await action('restore').count(),0)
  await stationary('settings modal pauses autoplay',interval+300)
  await timed('autoplay after closing settings',()=>key('Escape'),'P00',2,interval)
  await pressed('auto',true)
  await click('auto')
  await pressed('auto',false)
  await stationary('manual stop',await autoMs()+300)

  await rewind('history',0)
  await at('P00',0)
  await timed('fast to first unread',()=>click('fast'),'P00',2,2*150)
  await pressed('fast',false)
  assert.ok(await action('fast').isDisabled())
  await stationary('unread line not skipped',500)
  report.checks.push('automatic advance, pause, manual stop, read-only fast forward')

  for (let i=3;i<seat;i++) await nextOnce()
  await at('P00',seat-1)
  await timed('auto to seat',()=>click('auto'),'P00',seat,await autoMs())
  await pressed('auto',false)
  assert.ok(await action('auto').isDisabled())
  assert.equal(await action('exit').count(),0)
  await key('Enter')
  await at('C01',0)
  for (let i=0;i<lines.C01.length+question;i++) await nextOnce()
  await at('C02',question)
  assert.ok(await action('auto').isDisabled())
  assert.ok(await action('fast').isDisabled())
  assert.equal(await action('choose','argue').locator('small').innerText(),'沿记忆走')
  await checkHidden(()=>key('h'),()=>key('h'),'hiding a decision does not answer it')
  await key('2')
  const chosen = await state()
  assert.deepEqual(chosen.choices,{D01:'check'})
  assert.equal(lines.C02[chosen.line].when.D01,'check')
  await click('chapters')
  const chapters = page.locator('.chapters .memory')
  assert.equal(await chapters.count(),3)
  assert.match(await chapters.last().innerText(),/阅读中/)
  await chapters.nth(1).click()
  await click('close')
  assert.deepEqual(position(await state()),position(chosen))
  await chapters.nth(1).click()
  await click('confirm')
  await at('C01',0)
  assert.deepEqual((await state()).choices,{})
  await timed('fast to previously answered decision',()=>click('fast'),'C02',question,
    (lines.C01.length+question)*150)
  await pressed('fast',false)
  assert.ok(await action('fast').isDisabled())
  assert.deepEqual((await state()).choices,{})
  await stationary('fast stops at decision',500)
  await key('1')
  assert.deepEqual((await state()).choices,{D01:'argue'})
  await nextOnce()
  await nextOnce()
  await action('skipWarning').waitFor()
  assert.ok(await action('auto').isDisabled())
  await click('skipWarning')
  const resumed = await state()
  assert.equal(resumed.history.at(-1).skipped,true)
  assert.ok(!lines[resumed.scene][resumed.line].warning)
  assert.deepEqual(resumed.choices,{D01:'argue'})
  await click('title')
  await lockedAlbum()
  assert.deepEqual((await profile()).album,{})
  assert.deepEqual(position(await state()),position(resumed))
  report.checks.push('seat and choice stops, numeric choices, chapter cancel/confirm, discarded answers, warning skip, album still locked')
  assert.deepEqual(report.errors,[])
}

try {
  await run()
  report.pass = true
} catch (error) {
  report.failure = error.stack
  throw error
} finally {
  try {
    await close()
    report.browserClosed = true
  } catch (error) {
    report.pass = false
    report.errors.push(error.message)
    throw error
  } finally {
    report.finish = new Date().toISOString()
    const data = JSON.stringify(report,null,2)+'\n'
    if (out) {
      await mkdir(out,{recursive:true})
      await writeFile(join(out,'controls.json'),data)
    }
    process.stdout.write(data)
  }
}
