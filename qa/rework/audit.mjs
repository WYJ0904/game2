// From game2: node qa/rework/audit.mjs [--dist dist]
// Independent path traversal. Does not import the game's selectors or execute a bundle.
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const arg = process.argv.indexOf('--dist')
const dist = arg<0 ? null : resolve(process.argv[arg+1]||'dist')
const dir = fileURLToPath(new URL(dist?'./report/dist/':'./report/source/',import.meta.url))
const read = path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
const options = read('contract.json').choices
const memory = Object.fromEntries(Object.entries(options).map(([d,o])=>[d,Object.keys(o)[0]]))
const ids = {林远:'ly',乔宁:'qn',周子轩:'zh',沈亦辰:'sy',顾明轩:'gm',苏雨桐:'st',徐嘉诚:'xj',陈浩:'ch',
  李明哲:'lm',赵凯:'zk',方可欣:'fk',许知夏:'xx',英语班主任:'eng',英语老师:'eng',物理老师:'phys',数学老师:'math',
  体育老师:'pe',陆老师:'lu',道法老师:'civic',德育组长:'dean',爸爸:'dad',妈妈:'mom',外公:'grandpa',
  值班老师:'duty',别班数学老师:'othermath'}
const main = ['ly','qn','zh','sy','gm','st']
const outfits = {xj:['school','casual'],ch:['school','camp'],lm:['school'],zk:['school'],fk:['school'],xx:['school']}
const dorm = {4:'cg/dorm1',5:'cg/dorm2',6:'cg/dorm3',7:'cg/dorm4',8:'cg/dorm5',9:'event/g4instructor',10:'event/y1Corner',11:'event/y1Repair'}
const stage = new Set('campus/classroom campus/desks campus/corridor campus/empty campus/yard buildings/dorm buildings/office buildings/lab buildings/canteen buildings/hospital life/home life/rain life/river life/gather street/street meals/banquet objects/messages classmates/desk'.split(' '))
const errors = new Map(), reviews = new Map()
const choices = {}
function issue(map,at,reason) {
  const key=at+' '+reason
  if(!map.has(key)) map.set(key,{at,reason,example:{...choices}})
}
const fail = (id,what)=>issue(errors,id,what)
const review = (id,what)=>issue(reviews,id,what)
function condition(at,when) {
  const entries = Object.entries(when||{}).map(([key,val])=>[key,[val].flat()])
  for(const [key,values] of entries) {
    const valid = key==='route'?['original','rewrite']:Object.keys(options[key]||{})
    if(!values.length || values.some(v=>!valid.includes(v))) fail(at,'无效条件 '+key)
  }
  return ()=>entries.every(([k,vs])=>vs.includes(k==='route'?route:choices[k]))
}
const hashes = new Map()
function pixels(at,file) {
  if(!dist) return file
  if(!/^\.\/media\/[\w./-]+\.webp$/.test(file)||file.includes('..')) {
    fail(at,'无效 WebP 路径')
    return '?'
  }
  if(!hashes.has(file)) {
    const target=resolve(dist,file)
    if(!existsSync(target)) {fail(at,'图像缺失 '+file); return '?'}
    const bytes=readFileSync(target)
    const hash=createHash('sha256').update(bytes).digest('hex')
    if(bytes.toString('ascii',8,12)!=='WEBP'||!file.includes('.'+hash.slice(0,16)+'.')) fail(at,'WebP 格式或摘要不符 '+file)
    hashes.set(file,hash)
  }
  return hashes.get(file)
}
const rows=[], byScene={}, compiled=[], missing=[]
const nextFrames=new Map()
for(const y of [1,2,3]) {
  const path='story/y'+y+'/scenes.json'
  const story=read(path)
  if(dist && !isDeepStrictEqual(story,read(resolve(dist,path)))) fail(path,'剧本与构建不一致')
  const boardPath='performance/boards/y'+y+'.json'
  const boards=existsSync(boardPath)?read(boardPath):{}
  for(const id of Object.keys(boards)) if(!story.some(s=>s.id===id)) fail(id,'分镜场号错误')
  for(const s of story) {
    const list=boards[s.id]||[]
    if(list.length!==s.lines.length) fail(s.id,'分镜数 '+list.length+' / '+s.lines.length)
    byScene[s.id]=s.lines.map((line,i)=>{
      const at=s.id+'.'+i
      const board=list[i]
      if(!board) missing.push(at)
      const variants=(board?.variants||[]).map((v,j)=>({key:j,test:condition(at,v.when),value:v}))
      const row={at,scene:s.id,i,line,board,variants,test:condition(at,line.when),frames:[],seen:false,views:new Map()}
      rows.push(row)
      return row
    })
  }
}
if(rows.length!==923) fail('story','原始记录数 '+rows.length)
if(dist) {
  const frames=read(resolve(dist,'illustrations.json'))
  for(const [index,frame] of frames.entries()) {
    const obj={index,frame,test:condition('frame '+index,frame.when),used:false}
    compiled.push(obj)
    if(frame.from!==frame.to || !byScene[frame.scene]?.[frame.from]) {
      fail('frame '+index,'需一条原文一个镜头')
      continue
    }
    byScene[frame.scene][frame.from].frames.push(obj)
  }
}
function actor(at,value) {
  const [id,mood,outfit,pos,...extra]=String(value).split(':')
  const legalOutfits=main.includes(id)?['school','casual',...(id==='qn'?['winter']:[])]:outfits[id]||['adult']
  const moods=!main.includes(id)?['neutral','smile','serious']:outfit==='school'?
    'neutral smile laugh confused awkward angry surprised quiet sad'.split(' '):['neutral','smile','serious','quiet']
  if(!Object.values(ids).includes(id)||!legalOutfits.includes(outfit)||!moods.includes(mood)||
    !['left','center','right'].includes(pos)||extra.length) fail(at,'角色、表情、服装或位置不合约定 '+value)
  return {id,mood,outfit,pos}
}
function describe(row,variant,obj) {
  const {at,line,scene,i}=row
  const {variants,...base}=row.board
  const {when,...overrides}=variant?.value||{}
  const shot={...base,...overrides}
  const frame=obj?.frame
  const who=line.who||shot.spoken||''
  const speaker=ids[who]
  const text=shot.say||shot.rewrite||line.text
  if(line.who && (shot.rewrite||shot.say||shot.spoken)) fail(at,'改动原对白或发言人')
  if(shot.spoken && (!shot.say||!line.text.includes(shot.say))) fail(at,'补标发言缺失原句')
  if(!who && /^“.+”$/.test(line.text)) fail(at,'直接对白未标发言人')
  if(who && !speaker) review(at,'核对发言人 '+who)
  if(!shot.bg || !Array.isArray(shot.cast)||typeof shot.action!=='string'||!shot.action.trim()||shot.action===line.text) fail(at,'缺背景、人物数组或具体动作')
  if(!['stage','cg','insert','chat','memory','monologue'].includes(shot.mode) ||
    !/^(0[0-9]|10)$/.test(shot.music) || !'room yard dorm street restaurant rain night none'.split(' ').includes(shot.ambient) ||
    (shot.pause!=null && !(Number.isFinite(shot.pause)&&shot.pause>=0&&shot.pause<=1400)) ||
    (shot.transition && !['cut','fade','black','dissolve'].includes(shot.transition)) ||
    (shot.sfx && !'bell desk glasses shutter steps tap crowd rain door crack message plate page chair click none'.split(' ').includes(shot.sfx)))
    fail(at,'演出状态或音效字段非法')
  if(shot.focus && !Object.values(ids).includes(shot.focus)) review(at,'关注人物代号未知 '+shot.focus)
  if(scene==='C02' && dorm[i] && (shot.bg!==dorm[i] || (i===10 && shot.intro!==dorm[9]) || (i===11 && shot.intro!==dorm[10]))) fail(at,'宿舍关键镜头错序')

  const cast=Array.isArray(shot.cast)?shot.cast.map(c=>actor(at,c)):[]
  if(cast.length>3 || ['id','pos'].some(k=>new Set(cast.map(a=>a[k])).size!==cast.length)) fail(at,'重复角色或站位冲突')
  if(cast.length && !stage.has(shot.bg)) review(at,'核对背景原有人物是否重复叠加')
  const actors=Array.isArray(frame?.actors)?frame.actors:cast
  if(dist) {
    if(!frame?.shot || !frame?.path || !Array.isArray(frame.actors)) fail(at,'缺少有效构建镜头或角色')
    for(const key of ['bg','mode','action','focus','music','ambient','rewrite','say','spoken','transition','pause','sfx','intro','hold','gap','scoreLevel','roomLevel','sfxLevel'])
      if(shot[key]!=null && frame?.shot?.[key]!==shot[key]) fail(at,'产物与分镜不同 '+key)
    if(shot.intro) {
      if(!frame?.shot?.introPath||frame.shot.introPath===frame.path)fail(at,'缺动作前帧')
      else pixels(at,frame.shot.introPath)
    }
    const idsOf=list=>list.map(a=>[a.id,a.mood,a.outfit,a.pos].join(':')).sort()
    if(!isDeepStrictEqual(idsOf(actors),idsOf(cast))) fail(at,'产物人物状态不符')
  }
  const chat=shot.mode==='chat' && line.who && !line.warning && !line.choice && text.trim()
  if(shot.mode==='chat' && !chat && who) review(at,'消息行未呈现真实气泡')
  const represented=!who?'旁白':chat?'消息':actors.some(a=>a.id===speaker)?'角色在场':speaker==='ly'?'第一视角':
    shot.mode==='stage'?'现场缺人':'待核对内嵌人物或画外音'
  if(represented==='现场缺人') fail(at,'现场缺少 '+who)
  if(represented.startsWith('待核对')) review(at,represented+' '+who)
  const visual=JSON.stringify([pixels(at,frame?.path||shot.bg),actors.map(a=>dist?pixels(at,a.src):[a.id,a.outfit,a.mood].join(':')).sort(),
    chat?[who,text]:null])
  return {at,variant:variant?.key??'base',example:{...choices},who,represented,shot,actors,
    frameIndex:obj?.index,path:frame?.path,visual,maxRun:0}
}
let route='rewrite',longest=0,worst=null
const totals={}, runProblems=new Map(), trail=[]
function scan(row,depth) {
  row.seen=true
  if(!row.board) {trail[depth]=null;return}
  const variant=row.variants.find(v=>v.test())
  const obj=row.frames.find(f=>f.test())
  if(obj) obj.used=true
  const key=(variant?.key??'base')+':'+(obj?.index??'')
  if(!row.views.has(key)) row.views.set(key,describe(row,variant,obj))
  const view=row.views.get(key)
  if(row.scene==='C13' && choices.D11==='text' && /meals\/|steak|restaurant|dinner/.test(view.shot.bg)) fail(row.at,'消息分支误用餐厅')
  const prev=trail[depth-1]
  if(dist&&prev){
    const index=prev.view.frameIndex
    let next=nextFrames.get(index)
    if(!next){next=new Set();nextFrames.set(index,next)}
    next.add(view.frameIndex)
  }
  const run=prev?.view.visual===view.visual?prev.run+1:1
  trail[depth]={view,run}
  if(run>view.maxRun)view.maxRun=run
  if(run>longest) {
    longest=run
    worst={from:trail[depth-run+1].view.at,to:row.at,choices:{...choices}}
  }
  if(run===5) {
    const from=trail[depth-4].view.at
    if(!runProblems.has(from+'-'+row.at)) runProblems.set(from+'-'+row.at,{lines:trail.slice(depth-4,depth+1).map(t=>t.view.at),choices:{...choices}})
  }
  if(prev && prev.view.shot.mode==='stage' && view.shot.mode==='stage' && prev.view.shot.bg===view.shot.bg &&
    prev.view.who && view.who && prev.view.who!==view.who && prev.view.represented==='角色在场' &&
    !view.actors.some(a=>a.id===ids[prev.view.who])) review(row.at,'同场接话时前一人消失 '+prev.view.at)
}
function ending(c) {
  if(c.D12==='space'&&c.D13==='away'&&c.D14==='group')return 'E6'
  if(c.D11==='dinner'&&c.D12==='talk'&&c.D14==='keep')return 'E2'
  if(c.D06==='you'||c.D12==='talk')return 'E4'
  if(c.D10==='stay')return 'E5'
  return c.D14==='keep'?'E3':'E1'
}
const common=rows.filter(r=>!r.scene.startsWith('E'))
function finish(id,depth) {
  totals[id]=(totals[id]||0)+1
  for(const row of byScene[id]) if(row.test())scan(row,depth++)
}
// DFS shares identical prefixes, retains the tail across scene changes and
// only makes a decision available after its prompt (including for variants).
function walk(start,depth) {
  for(let i=start;i<common.length;i++) {
    const row=common[i]
    if(!row.test())continue
    scan(row,depth++)
    if(row.line.seat) finish('E7',depth)
    if(!row.line.choice) continue
    const key=row.line.choice
    for(const answer of Object.keys(options[key])) {
      choices[key]=answer
      walk(i+1,depth)
    }
    delete choices[key]
    return
  }
  route=Object.keys(memory).every(k=>memory[k]===choices[k])?'original':'rewrite'
  finish(ending(choices),depth)
  route='rewrite'
}
walk(0,0)
for(const row of rows) {
  if(!row.seen)fail(row.at,'原始行不可达')
  for(const v of row.variants)if(![...row.views.values()].some(view=>view.variant===v.key)) fail(row.at,'不可达分镜变体 '+v.key)
}
for(const {index,used} of compiled) if(!used) review('frame '+index,'产物镜头未命中，核对是否为穷尽变体后的默认项')
const paths=Object.values(totals).reduce((a,b)=>a+b,0)-(totals.E7||0)
if(paths!==165888 || totals.E7!==1)fail('routes','分支数错误')
const summary={level:dist?'dist':'source',paths,totals,records:rows.length,reachable:rows.filter(r=>r.seen).length,
  missing:missing.length,views:rows.reduce((n,r)=>n+r.views.size,0),assetHashes:hashes.size,
  longest:longest||null,worst,overLimit:runProblems.size,errors:errors.size,reviews:reviews.size}
const lines=rows.map(r=>({id:r.at,original:r.line,reachable:r.seen,views:[...r.views.values()].map(view=>({
  ...view,successors:[...(nextFrames.get(view.frameIndex)||[])]
}))}))
mkdirSync(dir,{recursive:true})
writeFileSync(dir+'/audit.json',JSON.stringify({summary,missing,errors:[...errors.values()],reviews:[...reviews.values()],
  runs:[...runProblems.values()],lines},null,2)+'\n')
const report=['# 逐句演出审计','',JSON.stringify(summary),'',
  '原始行号从 0 起计。覆盖正常阅读的 14 题完整选择组合和已解锁的独立退出，不含跳过、读档和用户回退。未落地的行会打断计数。源分镜按背景和角色、服装、表情判断，构建版按 WebP 文件内容摘要判断。只把有发言人的实际聊天内容计为消息变化。动作描述、焦点、位置、转场、滤镜和缩放均不参与判重。',
  '文件摘要不同不能证明构图有实质差别。人物在场与动作仅核对配置，不能证明实际像素可辨、发型、表演、音频同步或手机无遮挡。完整条件实例和素材路径见 audit.json。','',
  '## 错误及复核项',...[...errors.values(),...reviews.values()].map(x=>'- '+x.at+' '+x.reason),
  '','## 连续五句的首次越界窗口',...[...runProblems.values()].map(x=>'- '+x.lines.join(' → ')),
  '','## 全部原始记录','行号 | 变体 | 说话与表现 | 背景 | 角色状态 | 调度 | 动作 | 最长连续',
  '---|---|---|---|---|---|---|---']
for(const row of lines) {
  if(!row.views.length) report.push(row.id+' | 待验 | | | | | |')
  for(const v of row.views) report.push([row.id,v.variant,(v.who||'')+' '+v.represented,v.shot.bg,v.shot.cast?.join(' '),
    [v.shot.mode,v.shot.focus,v.shot.music,v.shot.ambient,v.shot.sfx??row.original.sfx].join(' '),v.shot.action,v.maxRun].join(' | '))
}
writeFileSync(dir+'/audit.md',report.join('\n')+'\n')
console.log(JSON.stringify(summary))
if(errors.size||runProblems.size||missing.length)process.exitCode=1
