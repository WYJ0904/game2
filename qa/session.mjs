import {spawn} from 'node:child_process'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'

function within(promise, ms, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(label)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Launch a separate browser, not just a context. The usual launcher forces
// focus and suppresses the visibilitychange events under test.
export async function session() {
  const dir = await mkdtemp(join(tmpdir(),'after-the-bell-qa-'))
  const proc = spawn(process.env.CHROME_PATH || chromium.executablePath(), [
    '--headless','--no-first-run','--disable-background-networking','--disable-sync',
    '--user-data-dir='+dir,'--remote-debugging-port=0','about:blank'
  ], {windowsHide:true,stdio:['ignore','ignore','pipe']})
  const closed = new Promise(resolve => proc.once('close',resolve))
  const stopOwnChild = () => {
    if (proc.pid && proc.exitCode===null && proc.signalCode===null) proc.kill('SIGKILL')
  }
  process.once('exit',stopOwnChild)
  let browser
  async function close() {
    // connectOverCDP().close() only disconnects the transport. Explicitly
    // close the browser we spawned before waiting for its process and pipes.
    try {
      if (browser?.isConnected()) {
        const cdp = await within(browser.newBrowserCDPSession(),2500,'CDP close session timeout')
        await within(cdp.send('Browser.close'),2500,'CDP shutdown timeout')
      }
      await within(closed,5000,'Chrome shutdown timeout')
    } catch (error) {
      if (proc.exitCode===null && proc.signalCode===null) {
        console.warn('Stopping isolated QA child',proc.pid,error.message)
        stopOwnChild()
      }
      await within(closed,5000,'QA child did not close')
    } finally {
      if (browser?.isConnected()) await browser.close()
      process.off('exit',stopOwnChild)
      await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})
    }
  }
  try {
    const endpoint = await within(new Promise((resolve,reject)=>{
      proc.once('error',reject)
      proc.once('exit',code=>reject(Error('Chrome exited '+code)))
      let stderr = ''
      proc.stderr.on('data',b=>{
        stderr = (stderr+b).slice(-4096)
        const m = stderr.match(/DevTools listening on (ws:\/\/\S+)\s/)
        if (m) resolve(m[1])
      })
    }),15000,'Chrome startup timeout')
    browser = await chromium.connectOverCDP(endpoint,{noDefaults:true,timeout:15000})
    const context = browser.contexts()[0]
    const page = context.pages()[0]
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
    async function touch(button) {
      await button.waitFor({state:'visible'})
      await button.scrollIntoViewIfNeeded()
      const box = await button.boundingBox()
      const touchPoints = [{x:box.x+box.width/2,y:box.y+box.height/2}]
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }
    return {browser,context,page,touch,close,pid:proc.pid}
  } catch (error) {
    await close()
    throw error
  }
}
