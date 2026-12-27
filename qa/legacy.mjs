import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises'
import {join, resolve, sep} from 'node:path'
import {session} from './session.mjs'

const port = Number(process.argv[2] || 4175)
assert.ok(Number.isInteger(port) && port>0 && port<=65535)
const base = 'http://127.0.0.1:'+port
const out = resolve(process.argv[3] || 'qa/evidence/legacy')
const legacy = resolve(process.env.QA_LEGACY || 'out/legacy')
const save = '/api/saves/case-001-final-command'
const report = {
  base, started:new Date().toISOString(),
  revision:(await readFile(join(legacy,'release.txt'),'utf8')).trim(),
  routes:[],api:[],assets:[],checks:[],errors:[],
  limits:['Local preview without Aeris or DB','Synthetic session only for cloud-error UI',
    'No dedicated OAuth callback route in this legacy revision','No live account or cloud persistence'],
}
await mkdir(out,{recursive:true})
const request = (path,init={}) => fetch(base+path,{...init,redirect:'manual',signal:AbortSignal.timeout(10000)})
const sha = body=>createHash('sha256').update(body).digest('hex')
const oldHtml = await readFile(join(legacy,'dist','index.html'),'utf8')
const views = {
  '/fracture-files/':'#home-title',
  '/play':'[data-testid="fh-opening-scene"]',
  '/workbench':'[data-testid="case-opening-sequence"]',
  '/forensics':'main.fx .fx-view',
  '/prototype':'[data-testid="vs-elevator-scene"]',
}

async function assets() {
  for (const path of Object.keys(views)) {
    for (const variant of path.endsWith('/')?[path]:[path,path+'/']) {
      const r = await request(variant+'?qa=legacy')
      assert.equal(r.status,200,variant)
      assert.match(r.headers.get('content-type'),/^text\/html/)
      assert.equal(await r.text(),oldHtml,variant)
    }
  }
  const canonical = await request('/fracture-files?qa=legacy')
  assert.equal(canonical.status,308)
  assert.equal(canonical.headers.get('location'),'/fracture-files/?qa=legacy')
  for (const path of ['/assets/qa-missing.js','/after-the-bell/media/qa-missing.svg','/after-the-bell/qa-missing.js']) {
    const r = await request(path)
    assert.equal(r.status,404,path)
    assert.doesNotMatch(await r.text(),/裂痕档案|<div id="root"/)
  }
  report.checks.push('old HTML exact match including trailing slash; canonical query; missing assets not rewritten')
  const root = join(legacy,'dist','assets')
  const files = await readdir(root,{recursive:true,withFileTypes:true})
  const paths = files.filter(d=>d.isFile()).map(d=>join(d.parentPath,d.name).slice(root.length).split(sep).join('/'))
  assert.ok(paths.some(p=>p.endsWith('.mp4')))
  for (const path of ['/favicon.svg',...paths.map(name=>'/assets'+name)]) {
    const original = await readFile(join(legacy,'dist',path))
    const r = await request(path)
    assert.equal(r.status,200,path)
    assert.doesNotMatch(r.headers.get('content-type'),/^text\/html/)
    const digest = sha(Buffer.from(await r.arrayBuffer()))
    assert.equal(digest,sha(original),path)
    report.assets.push({path,bytes:original.length,sha256:digest})
    if (path.endsWith('.mp4')) {
      const range = await request(path,{headers:{Range:'bytes=32-255'}})
      assert.equal(range.status,206)
      assert.equal(range.headers.get('content-range'),'bytes 32-255/'+original.length)
      assert.deepEqual(Buffer.from(await range.arrayBuffer()),original.subarray(32,256))
      report.checks.push('media range 206 and bytes')
    }
  }
}

async function api(method,path,status,code) {
  const init = method==='GET'?{}:{method,headers:{Origin:base,'Content-Type':'application/json'},body:'{}'}
  const r = await request(path,init)
  assert.equal(r.status,status,method+' '+path)
  assert.match(r.headers.get('content-type'),/^application\/json/)
  const json = await r.json()
  assert.equal(json.error || json.status,code,path)
  report.api.push({method,path,status,code})
}
async function checkApi() {
  await api('GET','/api/auth/session',200,'unconfigured')
  await api('GET',save,503,'storage_unavailable')
  await api('GET','/api/saves/qa-unknown',404,'invalid_case_id')
  await api('GET','/api/auth/callback',404,'not_found')
  await api('GET','/api/qa-unknown',404,'not_found')
  // This local server supplies no identity service or database. Empty bodies,
  // no credentials or existing session; no remote redirect is followed.
  await api('POST','/api/auth/sign-in',503,'aeris_not_configured')
  await api('POST','/api/auth/register',503,'aeris_not_configured')
  await api('POST','/api/auth/sign-out',200,'guest')
  await api('PUT',save,503,'storage_unavailable')
}

async function browserChecks({page,context,browser}) {
  report.browser = browser.version()
  await page.setViewportSize({width:1366,height:768})
  page.setDefaultTimeout(10000)
  let simulate = false
  const cloud = report.syntheticSaveResponses = []
  await context.route('**/*',route=>{
    const target = new URL(route.request().url())
    if (target.origin!==base) {
      report.errors.push('external origin '+target.origin)
      return route.abort()
    }
    if (target.pathname.startsWith('/after-the-bell/')) report.errors.push('new engine requested by old game')
    if (simulate && target.pathname==='/api/auth/session') {
      return route.fulfill({json:{status:'authenticated',sessionActive:true,displayHint:'QA'}})
    }
    return route.continue()
  })
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('request',r=>{
    if (!simulate && new URL(r.url()).pathname===save) report.errors.push('guest contacted cloud save')
  })
  page.on('response',r=>{
    const path = new URL(r.url()).pathname
    if (path===save) {
      if (simulate && ['GET','PUT'].includes(r.request().method()) && r.status()===503)
        cloud.push({method:r.request().method(),status:r.status()})
      else report.errors.push('unexpected save request '+r.request().method()+' '+r.status())
    } else if (r.status()>=400) report.errors.push(path+' '+r.status())
  })
  for (const [path,selector] of Object.entries(views)) {
    const r = await page.goto(base+path)
    assert.equal(r.status(),200)
    await page.locator(selector).waitFor()
    assert.equal(new URL(page.url()).pathname,path)
    assert.match(await page.title(),/裂痕档案/)
    if (path==='/fracture-files/') {
      await page.locator('img.cinema-hero-media').evaluate(img=>img.decode())
      assert.equal(await page.getByTestId('classic-workbench').getAttribute('href'),'/workbench')
      await page.getByTestId('auth-signin-btn').click()
      const modal = page.getByTestId('auth-modal')
      await modal.waitFor()
      await modal.getByRole('button',{name:/继续作为游客|continue as guest/i}).click()
      await modal.waitFor({state:'hidden'})
      assert.equal(await page.getByTestId('auth-authenticated-bar').count(),0)
      await page.locator('.cinema-actions a[href="/play"]').click()
      await page.locator(views['/play']).waitFor()
      await page.locator('.brand-link').click()
      await page.locator('#home-title').waitFor()
      assert.equal(new URL(page.url()).pathname,'/fracture-files/')
      report.checks.push('guest modal, start play, brand returns to old home')
    }
    if (path==='/prototype') {
      await page.getByTestId('vs-hints-toggle').click()
      await page.getByTestId('vs-hints-panel').waitFor()
      await page.getByTestId('vs-step-interrogation').click()
      await page.locator('[data-testid="vs-step-interrogation"].is-active').waitFor()
    }
    if (path==='/workbench') await page.getByTestId('opening-next-btn').click()
    if (path==='/play') await page.getByTestId('fh-opening-next').click()
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(key=>key.startsWith('after-the-bell:'))),false)
    report.routes.push(path)
  }
  assert.deepEqual(cloud,[])
  simulate = true
  await page.goto(base+'/workbench')
  await page.getByTestId('auth-authenticated-bar').waitFor()
  await page.locator('.header-sync-hint').filter({hasText:/保存异常|Sync error/}).waitFor()
  assert.deepEqual(cloud[0],{method:'GET',status:503})
  const write = page.waitForResponse(r=>new URL(r.url()).pathname===save && r.request().method()==='PUT')
  await page.getByTestId('opening-next-btn').click()
  assert.equal((await write).status(),503)
  await page.locator('.header-sync-hint').filter({hasText:/保存异常|Sync error/}).waitFor()
  await page.getByTestId('case-opening-sequence').waitFor()
  report.checks.push('simulated authenticated session, actual local saves 503, sync error and responsive workbench')
  assert.deepEqual(report.errors,[])
}

try {
  await assets()
  await checkApi()
  const run = await session()
  try {
    await browserChecks(run)
  } finally {
    await run.close()
    report.browserClosed = true
  }
  report.pass = true
  console.log('Legacy regression OK',report.routes.length,'pages',report.api.length,'API checks',report.assets.length,'assets')
} catch (error) {
  report.failure = error.stack
  throw error
} finally {
  report.finish = new Date().toISOString()
  await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n')
}
