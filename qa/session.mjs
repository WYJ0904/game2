import {spawn} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'

// The normal Playwright launcher forces focus and suppresses visibilitychange.
// Use an empty, isolated Chrome profile and let a real second tab take focus.
export async function session() {
  const dir=mkdtempSync(join(tmpdir(),'after-the-bell-qa-'))
  const proc=spawn(process.env.CHROME_PATH || chromium.executablePath(),[
    '--headless','--no-first-run','--disable-background-networking','--disable-sync',
    '--user-data-dir='+dir,'--remote-debugging-port=0','about:blank'
  ],{windowsHide:true})
  process.once('exit',()=>proc.kill())
  const endpoint=await new Promise((resolve,reject)=>{
    proc.once('error',reject)
    proc.once('exit',()=>reject(Error('Chrome exited')))
    proc.stderr.on('data',b=>{
      const m=b.toString().match(/DevTools listening on (ws:\/\/\S+)/)
      if (m) resolve(m[1])
    })
  })
  const browser=await chromium.connectOverCDP(endpoint,{noDefaults:true})
  const context=browser.contexts()[0]
  const page=context.pages()[0]
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  async function touch(button) {
    await button.scrollIntoViewIfNeeded()
    const box=await button.boundingBox()
    const touchPoints=[{x:box.x+box.width/2,y:box.y+box.height/2}]
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  return {browser,context,page,touch}
}