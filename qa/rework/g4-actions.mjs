import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {frames,lead,storage,observe,defaults,url,tap,control,prefix,story} from './g4-qa.mjs'
import {routes} from '../routes.mjs'
const dir=process.argv[2]
mkdirSync(dir,{recursive:true})
const find=id=>frames.find(f=>f.id===id)
const batch=[
 lead(find('C09-032'),false,routes.E1),lead(find('C09-032'),false,routes.E2),lead(find('C06-043'),false),
 lead(find('C12-039'),false),lead(find('C01-008'),false),lead(find('C02-009'),false)]
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||chromium.executablePath()})
const report={version:browser.version(),url,checks:[],errors:[]}
const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,storageState:storage(batch,{...defaults,speed:1})})
const act=async(k,v)=>control(page,k,v).tap()
const loc=k=>page.locator(k)
const wait=async id=>page.waitForFunction(id=>document.querySelector('.backdrop')?.dataset.asset===id,id)
const load=async n=>{await act('slots');await act('load',n);await wait(batch[n-1].frame.id)}
const slot=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k+'slot:0')),prefix)
const ids=async()=>page.evaluate(()=>hear.records.map(r=>r.id))
const active=id=>page.waitForFunction(key=>hear.records.at(-1)?.id===key&&!hear.records.at(-1).end,id)
const idle=()=>page.waitForFunction(()=>document.documentElement.dataset.voice==='idle')
const shot=key=>page.screenshot({path:dir+'/'+key+'.jpg',quality:92})
const quote='C09-031A',answer='C09-032'
page.on('pageerror',e=>report.errors.push(e.message))
page.setDefaultTimeout(12500)
await page.addInitScript(observe)
let refused=0
await page.route('**/voice/C01-008.mp3',async r=>{
 if(refused<4){refused++;return r.fulfill({status:503,body:'retry'})}
 await r.continue()
})
try{
 await page.goto(url)
 if(!process.argv.includes('--from-chapters')){
 await load(1)
 await active(quote)
 await act('auto')
 await active(answer)
 assert.equal((await slot()).line,32)
 await wait('C09-033')
 await act('auto')
 const events=await page.evaluate(()=>hear.records.slice(0,2))
 assert.deepEqual(events.map(x=>x.id),[quote,answer])
 assert(events.every(e=>e.end&&!e.stop&&!e.overlap))
 assert(events[1].when>events[0].end)
 report.checks.push('D07 refuse，自动模式等待开场补句和原句后再到 C09-033')
 await load(2);await active(quote)
 await act('voice');await page.waitForTimeout(230);await active(quote)
 await active(answer);await idle();await act('next');await wait('C09-035')
 const e=await ids()
 assert.deepEqual(e.filter(k=>[quote,answer].includes(k)),[quote,answer,quote,quote,answer])
 report.checks.push('D07 mediate，重听取消旧队列，整组重播后进入 C09-035')
 await load(3)
 await loc('.dialogue.warning').waitFor()
 assert.equal(await control(page,'voice').count(),0)
 await act('skipWarning');await wait('C06-044')
 assert(!(await ids()).some(id=>id.startsWith('C06-043')))
 report.checks.push('跳过内容提醒时两位说话人均未提前发声')
 }
 await load(4);await active('C12-039')
 await act('chapters')
 const links=loc('dialog .chapters [data-action=back]')
 const chapters=[...new Set(batch[3].save.history.map(h=>h.scene))]
 assert.equal(chapters.length,13) // P00 and C01 through the current C12
 assert.equal(await links.count(),chapters.length)
 for(const [n,key] of chapters.entries())assert((await links.nth(n).textContent()).includes(story.byId.get(key).title))
 const chapter=links.filter({hasText:'五块钱'})
 assert.equal(await chapter.count(),1)
 await shot('chapters')
 await chapter.tap();await act('confirm');await wait('C02-000')
 const pos=await slot()
 assert.equal(pos.scene,'C02');assert.equal(pos.line,0);assert.deepEqual(pos.choices,{})
 assert.equal(story.restore(pos).scene,'C02')
 await page.reload();await act('load',0);await wait('C02-000')
 report.checks.push('从第十二章回顾到第二章，移除未来选择，刷新续读和校验通过')
 await load(5)
 await page.waitForFunction(()=>document.documentElement.dataset.voice==='failed')
 await page.getByRole('button',{name:/语音加载失败/}).waitFor()
 await shot('retry')
 await act('voice')
 await active('C01-008');await idle()
 assert.equal((await ids()).filter(k=>k==='C01-008').length,1)
 report.checks.push('本地持续 503 后显示重试，手动恢复只播一次')
 await load(6);await active('C02-009A');await idle()
 await act('next');await wait('C02-010')
 await page.waitForTimeout(1800)
 await page.locator('.action-frame').waitFor({state:'detached'})
 await shot('duty')
 await act('next')
 await wait('C02-011')
 await active('C02-011')
 await idle()
 assert(!(await ids()).includes('C02-010'))
 assert.deepEqual(report.errors,[])
 report.checks.push('走廊同学的画外音与林远报修分别起声，季节问话没有触发')
 report.pass=true
}catch(e){report.failure=e.stack;await shot('failure');throw e}finally{
 report.refused=refused
 report.events=await page.evaluate(()=>hear.records)
 writeFileSync(dir+'/report.json',JSON.stringify(report,null,2))
 console.log(report.checks,report.errors)
 await browser.close()
}
