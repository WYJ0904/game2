import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { session } from '../session.mjs';
import {assertFrame} from './probe.mjs';
import { routes, project, readScenes, ids } from '../routes.mjs';

const url = new URL(process.argv[2] || 'http://127.0.0.1:4173/after-the-bell/');
assert.ok(url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname),'仅允许本地 HTTP 预览');
const out = resolve(process.argv[3] || 'qa/rework/report/browser');
await mkdir(out,{recursive:true});
const scenes = await readScenes(process.env.QA_DIST || 'dist');
const art=JSON.parse(await readFile(resolve(process.env.QA_DIST || 'dist','illustrations.json'),'utf8'))
const expectedFrames=Object.groupBy(art,frame=>frame.scene)
function artFor(scene,line,chosen) {
  const route=ids.every(id=>chosen[id]===routes.E1[id])?'original':'rewrite'
  const matches=expectedFrames[scene].find(f=>f.from<=line && f.to>=line &&
    Object.entries(f.when||{}).every(([key,value])=>[value].flat().includes(key==='route'?route:chosen[key])))
  assert.ok(matches?.shot && Array.isArray(matches.actors),'需要新版逐行构建 '+scene+'.'+line)
  return matches
}
const paths = Object.fromEntries(Object.entries(routes).map(([e,a])=>[e,project(scenes,a,e==='E7')]));
const desktop = {width:1366,height:768}, portrait = {width:360,height:800}, landscape = {width:800,height:360};
const prefix = 'after-the-bell:v1:slot:';
const git = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const {browser,context,page,touch,close} = await session();
const report = {
  start:new Date().toISOString(),url:url.href,browser:browser.version(),mobile:'Chromium touch emulation',
  git, audio:'muted; no listening or playback claim', checkedFrames:0, settledFrames:0, audioLevels:{},
  completed:{}, saves:[], checks:[], errors:[], screenshots:[],
};
const guard = route=>{
  const target = new URL(route.request().url());
  if (target.origin===url.origin || target.protocol==='data:' || target.protocol==='blob:') return route.continue();
  report.errors.push('non-local request '+target.origin);
  return route.abort();
};

page.setDefaultTimeout(6000);
page.on('pageerror',err=>report.errors.push(err.message));
page.on('console',m=>{if(m.type()==='error') report.errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400) report.errors.push(r.status()+' '+r.url());});
const action = (name,value) => page.locator('[data-action="'+name+'"]'+(value===undefined?'':'[data-value="'+value+'"]')+':visible').last();
const visible = (name,value) => action(name,value).isVisible();
const click = async (name,value) => {
  const button = action(name,value);
  if (page.viewportSize().width<1000) await touch(button);
  else await button.click();
};
async function confirm() {
  if (await visible('confirm')) await click('confirm');
}
async function clearOverlay() {
  if (await visible('dismiss')) await click('dismiss');
  if (await visible('close')) await click('close');
}
const slots = () => page.evaluate(key=>Array.from({length:7},(_,i)=>localStorage.getItem(key+i)),prefix);
const slot = async (i=0) => JSON.parse((await slots())[i]);
const screenshot = async name => {
  await page.waitForFunction(()=>!document.querySelector('.outgoing-frame'));
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(img=>img.decode()));
  });
  await page.screenshot({path:join(out,name+'.png'),animations:'disabled'});
  report.screenshots.push(name+'.png');
};
const saveReport = () => writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
const position = state => [state.scene,state.line,state.choices];
const norm = value => value.replace(/\s/gu,'');
let cursor;

const levels=['volume','musicVolume','voiceVolume','ambientVolume','sfxVolume']
async function checkSettings() {
  for(const [index,name] of levels.entries()) {
    const slider=page.locator('input[type=range][name="'+name+'"]')
    const target=String(51+index)
    await slider.fill(target)
    assert.equal(await slider.inputValue(),target)
    report.audioLevels[name]=Number(target)/100
  }
  for(const name of levels)
    assert.equal(Number(await page.locator('input[name="'+name+'"]').inputValue())/100,report.audioLevels[name])
}
const checkLevels=settings=>{
  for(const name of levels)assert.equal(settings[name],report.audioLevels[name],name+' 设置丢失')
}
const effective=(p,frame)=>frame.shot.rewrite ?? p.cue.text
async function checkFrame(frame,settle) {
  const rendered=await assertFrame(page,frame,{settle})
  report.checkedFrames++
  if(settle) report.settledFrames++
  return rendered
}

async function roundtrip(point,n,frame) {
  const before = await slots();
  const original = JSON.parse(before[0]);
  assert.ok(original.schemaVersion && original.contentVersion && Array.isArray(original.history));
  checkLevels(original.settings);
  assert.equal(original.settings.speed,0);
  assert.equal(original.settings.muted,true);
  await click('slots');
  await click('save',n);
  await confirm();
  await clearOverlay();
  const after = await slots();
  for (let i=1;i<=6;i++) if (i!==n) assert.equal(after[i],before[i],'相邻槽被改写 '+i);
  assert.deepEqual(position(JSON.parse(after[n])),position(original));
  await click('next');
  assert.notDeepEqual(position(await slot()),position(original),'读档前没有离开原行');
  if (point.scene==='C07') {
    const resume = position(await slot());
    await page.reload();
    await action('start').waitFor();
    if (!await visible('load',0)) await click('slots');
    await click('load',0);
    await confirm();
    await page.locator('.play[data-scene="C07"]').waitFor();
    await clearOverlay();
    const loaded = await slot();
    assert.deepEqual(position(loaded),resume);
    checkLevels(loaded.settings);
    assert.equal(loaded.settings.muted,true);
    assert.equal(loaded.settings.speed,0);
    report.checks.push('refresh and continue');
  }
  if (point.scene==='C10') {
    await page.evaluate(()=>{
      window.qaVisibility = [];
      document.addEventListener('visibilitychange',()=>window.qaVisibility.push(document.visibilityState));
    });
    const resume = position(await slot());
    const other = await context.newPage();
    await other.bringToFront();
    await page.waitForFunction(()=>document.hidden,null,{polling:50});
    const session = await context.newCDPSession(page);
    await session.send('Page.setWebLifecycleState',{state:'frozen'});
    await session.send('Page.setWebLifecycleState',{state:'active'});
    await session.detach();
    await page.bringToFront();
    await other.close();
    await page.waitForFunction(()=>window.qaVisibility.at(-1)==='visible');
    report.visibility = await page.evaluate(()=>window.qaVisibility);
    assert.deepEqual(position(await slot()),resume);
    assert.ok(report.visibility.includes('hidden') && report.visibility.at(-1)==='visible','未观察到有效的前后台切换');
  }
  await click('slots');
  await click('load',n);
  await confirm();
  await clearOverlay();
  const restored = await slot();
  assert.deepEqual(position(restored),position(original));
  assert.deepEqual(restored.history,original.history);
  checkLevels(restored.settings)
  assert.equal(norm(await page.locator('.line').innerText()),norm(effective(point,frame)));
  await checkFrame(frame,true)
  report.saves.push({scene:point.scene,line:point.line,slot:n});
}

async function changeMind() {
  const before = await slot();
  await click('choose','you');
  assert.equal((await slot()).choices.D06,'you');
  await click('history');
  const recent = page.locator('[data-action=back]:visible').last();
  await recent.waitFor();
  const target = await page.locator('[data-action=back]:visible').evaluateAll(nodes =>
    Math.max(...nodes.map(node=>Number(node.dataset.value))));
  await click('back',target);
  await confirm();
  await clearOverlay();
  assert.deepEqual(position(await slot()),position(before),'回到 D06 时保留了未来选择');
  await action('choose','no').waitFor();
  report.checks.push('rewind D06 you -> no');
}

async function inspect() {
  return page.evaluate(key=>{
    const state = JSON.parse(localStorage.getItem(key+0));
    const el = document.querySelector('.line');
    const box = el?.getBoundingClientRect();
    return {
      scene:state?.scene,line:state?.line,choices:state?.choices,
      stage:document.querySelector('.play')?.dataset.scene,
      text:el?.innerText,
      speaker:document.querySelector('.dialogue .speaker')?.innerText,
      bg:[...document.querySelectorAll('img.backdrop')].map(img=>new URL(img.src).pathname),
      overflow:document.documentElement.scrollWidth>innerWidth+1 || document.documentElement.scrollHeight>innerHeight+1 ||
        (box && (box.left < -1 || box.top < -1 || box.right>innerWidth+1 || box.bottom>innerHeight+1 ||
          el.scrollWidth>el.clientWidth+1 && el.clientWidth>0 || el.scrollHeight>el.clientHeight+1 && el.clientHeight>0)),
    };
  },prefix);
}
async function advance(touch) {
  if (touch) return click('next');
  // Bulk route traversal uses the same DOM controls without Playwright's stability wait.
  await page.evaluate(()=>{
    const button = [...document.querySelectorAll('[data-action=next]')].find(el=>el.getClientRects().length);
    if (!button || button.disabled) throw Error('无可用的下一句操作');
    button.click();
  });
}

async function play(ending,index) {
  const path = paths[ending];
  const answers = routes[ending];
  const chosen = {};
  const viewport = ({E3:portrait,E5:landscape})[ending] || desktop;
  const mid = new Set();
  if (ending==='E1') {
    for (let n=1;n<=15;n++) {
      const lines = path.filter(p=>p.scene==='C'+String(n).padStart(2,'0') && !p.cue.warning && !p.cue.choice);
      mid.add(lines[Math.floor(lines.length/2)]);
    }
  }
  const longest = path.filter(p=>!p.cue.warning && !p.cue.choice && !p.cue.seat)
    .sort((a,b)=>effective(b,artFor(b.scene,b.line,answers)).length-effective(a,artFor(a.scene,a.line,answers)).length)[0];
  let read = 0, skips = 0, seat = false;
  await page.setViewportSize(viewport);
  const prior = await slots();
  await click('start');
  if (index>0) {
    await action('confirm').waitFor();
    assert.deepEqual(await slots(),prior,'确认前不应覆盖自动档');
    if (index===1) {
      await click('close');
      await action('start').waitFor();
      assert.deepEqual(await slots(),prior,'取消重开破坏存档');
      await click('start');
    }
    await click('confirm');
    assert.deepEqual((await slots()).slice(1),prior.slice(1),'重新开始破坏手动档');
  }
  await page.locator('.play[data-scene=P00]').waitFor();
  for (let i=0;i<path.length;i++) {
    const p = path[i];
    const {cue,scene,line} = p;
    cursor = {ending,scene,line,i};
    const frame=artFor(scene,line,chosen)
    if(cue.warning && path[i-1]?.cue.warning!==cue.warning) {
      await action('skipWarning').waitFor()
      assert.ok(await page.locator('.dialogue.warning').isVisible(),'提醒未显示 '+scene+'.'+line)
      assert.equal(await page.locator('.line').count(),0,'提醒前暴露正文')
    }
    if (cue.warning && await visible('skipWarning') && (ending==='E2' || !await page.locator('.line').isVisible())) {
      if (ending==='E2') {
        await click('skipWarning');
        skips++;
        while (path[i+1]?.scene===scene && path[i+1].cue.warning===cue.warning) i++;
        continue;
      }
      await click('next');
    }
    await page.locator('.line:not([aria-busy="true"])').waitFor()
    const got = await inspect();
    assert.deepEqual([got.stage,got.scene,got.line,got.choices],[scene,scene,line,chosen]);
    assert.equal(norm(got.text||''),norm(effective(p,frame)),'台词与独立路线不符 '+JSON.stringify(cursor));
    assert.ok(got.bg.some(src=>src===new URL(frame.path,url).pathname),'原画不符 '+JSON.stringify([frame.path,got.bg]))
    const settle=mid.has(p)||p===longest||i===path.length-1||!!cue.choice||
      (ending==='E1' && ((scene==='C02' && [4,5,6,7,8,11].includes(line)) ||
        (scene==='C08' && line===34) || (scene==='C10' && [17,19,23].includes(line))))
    const rendered=await checkFrame(frame,settle)
    assert.equal(rendered.chat,!!(frame.shot.mode==='chat' && cue.who && !cue.warning && !cue.choice))
    if (cue.who && !['D05','D06'].includes(cue.choice))assert.equal(got.speaker,cue.who)
    if(!settle) await page.evaluate(async()=>{
      await Promise.all([...document.querySelectorAll('.cinema img.backdrop,.ensemble img.actor:not(.leaving)')].map(img=>img.decode()))
    })
    assert.ok(!got.overflow,'画面或台词溢出 '+JSON.stringify(cursor));
    read++;
    if (mid.has(p)) await roundtrip(p,report.saves.length%6+1,frame);
    if (p===longest && ['E1','E3','E5'].includes(ending)) await screenshot(ending+'-longest');
    if (i===path.length-1) await screenshot(ending+'-last');
    if (cue.seat) {
      assert.equal(await visible('exit'),index>=2,'隐藏出口门槛');
      if (ending==='E7') await screenshot('E7-exit');
      await click(ending==='E7'?'exit':'seat');
      seat = true;
    } else if (cue.choice) {
      if (cue.choice==='D06') await action('choose','you').waitFor();
      if (ending==='E1' && cue.choice==='D06') await changeMind();
      if(cue.choice==='D04'){
        assert.equal(await action('choose','strike').textContent(),'自己喊他还纸');
        assert.equal(await action('choose','ask').textContent(),'请同学喊班主任');
        if(index<2)await screenshot(ending+'-D04');
      }
      chosen[cue.choice] = answers[cue.choice];
      await click('choose',chosen[cue.choice]);
      if(cue.choice==='D04' && index<2) {
        const label=chosen.D04==='strike'?'自己喊他还纸':'请同学喊班主任';
        assert.equal((await slot()).choices.D04,chosen.D04);
        await click('history');
        const entry=page.locator('[data-action=back]:visible').last();
        await entry.waitFor();
        assert.ok((await entry.textContent()).endsWith('› '+label));
        await screenshot(ending+'-D04-history');
        await click('close');
        report.checks.push('D04 '+chosen.D04+' button and history '+label);
      }
    } else if (ending==='E1' && i===0) {
      await page.evaluate(()=>document.activeElement?.blur());
      await page.keyboard.press('Space');
    } else {
      await advance(ending==='E3');
    }
  }
  assert.ok(seat);
  assert.deepEqual(Object.keys(chosen),ending==='E7'?[]:ids);
  const credits = page.locator('.credits h1');
  await credits.waitFor();
  assert.equal(await page.locator('.credits').getAttribute('data-scene'),ending);
  const title = await credits.innerText();
  assert.ok(norm(title).includes(norm(scenes[ending].title)),'片尾标题 '+title);
  assert.deepEqual(position(await slot()),[ending,path.at(-1).line,chosen]);
  assert.equal(await page.locator('.credits .chapter').innerText(),
    ending==='E7'?'退出模拟':ending==='E1'?'回忆原线':'另一种可能');
  await screenshot(ending+'-credits');
  const profile = await page.evaluate(()=>JSON.parse(localStorage.getItem('after-the-bell:v1:profile')));
  assert.deepEqual(profile.album[ending],chosen,ending+' 通关记录与实际选择不符');
  if(index<=1){
    assert.deepEqual(Object.keys(profile.album).sort(),index===0?['E1']:['E1','E2']);
    await writeFile(join(out,ending+'-profile.json'),JSON.stringify(profile,null,2)+'\n');
  }
  report.completed[ending] = {title,viewport,read,skips,chosen,album:Object.keys(profile.album)};
  await saveReport();
  console.log(ending,title,read,'lines',skips,'skips');
  await click('title');
  await confirm();
}

try {
  await page.setViewportSize(desktop);
  await context.route('**/*',guard);
  await page.goto(url.href);
  const served=await page.evaluate(async()=>await (await fetch('./illustrations.json')).json())
  assert.ok(JSON.stringify(served)===JSON.stringify(art),'本地目录与服务器不是同一份分镜')
  await action('start').waitFor();
  assert.match(await page.title(),/下课见/);
  await screenshot('title');
  await click('settings');
  await click('speed',0);
  await click('muted');
  await checkSettings();
  assert.equal(await action('muted').getAttribute('aria-pressed'),'true')
  await clearOverlay();
  for (const [index,ending] of Object.keys(routes).entries()) await play(ending,index);
  assert.equal(report.saves.length,15);
  assert.ok(report.completed.E2.skips>0,'未跳过敏感段落');
  const frozen = await slots();
  await click('album');
  await screenshot('album');
  for (const ending of Object.keys(routes)) assert.ok(await action('replay',ending).isEnabled());
  await click('replay','E2');
  await confirm();
  await page.locator('.play[data-scene=E2]').waitFor();
  assert.deepEqual(await slots(),frozen,'回放修改了正常存档');
  report.checks.push('all album entries and E2 replay start');
  // Faults are injected only after genuine play, inside this throwaway browser profile.
  const bad = '{"schemaVersion":-1,"scene":"missing"}';
  await page.evaluate(({key,bad})=>{
    localStorage.setItem(key+6,bad);
    localStorage.setItem('qa-unrelated','still here');
  },{key:prefix,bad});
  await page.reload();
  await action('start').waitFor();
  await page.getByText(/损坏|旧档|不兼容|无法读取|保留|异常|版本不符|无法载入/).first().waitFor();
  assert.equal((await slots())[6],bad);
  assert.equal((await slots())[1],frozen[1]);
  assert.equal(await page.evaluate(()=>localStorage.getItem('qa-unrelated')),'still here');
  await screenshot('unsupported-save');
  report.checks.push('unsupported slot preserved and notice shown');
  await page.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Storage unavailable','SecurityError');}});
  });
  await page.reload();
  await action('start').waitFor();
  await page.getByText(/内存|临时|存储不可用|无法持久/).first().waitFor();
  await screenshot('memory-only');
  await clearOverlay();
  await click('start');
  await confirm();
  await page.locator('.play[data-scene=P00]').waitFor();
  await click('slots');
  await click('save',1);
  await confirm();
  await clearOverlay();
  const line = page.locator('.line');
  const first = effective(paths.E1[0],artFor('P00',0,{}));
  await page.waitForFunction(text=>document.querySelector('.line')?.innerText===text,first);
  await click('next');
  await page.waitForFunction(text=>document.querySelector('.line')?.innerText!==text,first);
  await click('slots');
  await click('load',1);
  await confirm();
  await clearOverlay();
  await page.locator('.play[data-scene=P00]').waitFor();
  await page.waitForFunction(text=>document.querySelector('.line')?.innerText===text,first);
  assert.equal(await line.innerText(),first);
  report.checks.push('blocked storage notice and session-only manual slot');
  assert.deepEqual(report.errors,[]);
  report.pass = true;
} catch (error) {
  report.failure = {cursor,stack:error.stack};
  await page.screenshot({path:join(out,'failure.png')}).catch(err=>report.errors.push(err.message));
  console.error(cursor);
  throw error;
} finally {
  try {
    await close();
    report.browserClosed = true;
  } catch (error) {
    report.pass = false;
    report.errors.push(error.message);
    throw error;
  } finally {
    report.finish = new Date().toISOString();
    await saveReport();
  }
}
