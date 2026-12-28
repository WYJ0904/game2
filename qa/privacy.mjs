// node qa/privacy.mjs dist out/game-manifest.json
// Static checks only. Never execute package scripts or print matched private values.
import {readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,relative,sep} from 'node:path'

const root = resolve(process.argv[2] || 'dist')
const manifest = JSON.parse(readFileSync(process.argv[3] || 'out/game-manifest.json','utf8').replace(/^\uFEFF/,''))
const problems = []
const counts = {files:0,textHashes:0,scenes:0,lines:0,warningLines:0,shots:0}
const review = {cityOrStreet:[],groupName:[],familyRole:[],debtSummary:[],fetchSites:[]}
const names = new Set('林远 乔宁 周子轩 沈亦辰 顾明轩 苏雨桐 陈浩 徐嘉诚 李明哲 赵凯 许知夏 方可欣 陆老师 物理老师 道法老师 体育老师 数学老师 爸爸 德育组长 英语班主任 军训同学 值班老师 劝架同学 外公 妈妈 田径队员 拍照同学 走廊同学 宿舍同学 听力录音男声 门口同学 楼梯口同学 全班同学 过街同伴'.split(' '))
const files = new Set()
const texts = new Map()
const expected = new Set([
  'index.html','start.js','bell.svg','contract.json','illustrations.json','ui/index.js','ui/style.css',
  'engine/app.js','engine/illustrations.js','engine/storage.js','engine/story.js','media/sound.js',
  'story/y1/scenes.json','story/y2/scenes.json','story/y3/scenes.json',
])
const media = /^(?:sunset\.webp|media\/(?:music\/(?:0[1-9]|10)|audio\/(?:bell|glasses|desk|steps|shutter|tap|chair|click|crack|door|dorm|message|night|page|plate|rain|restaurant|room|street|yard)|voice\/(?:C\d{2}|E[1-7]|P00)-\d{3}[AB]?)\.mp3|media\/cel\/[\w-]+\/[\w-]+\.[a-f0-9]{16}\.webp)$/
const fail = (at,category)=>problems.push({at,category})
const network = /(?:https?|wss?|ftp):\/\/|(?:['"(=]\s*\/\/)[\w.-]+\.[a-z]{2,}|\/api\/|mailto:|tel:|\b(?:XMLHttpRequest|WebSocket|WebTransport|EventSource|sendBeacon|RTCPeerConnection|geolocation|getUserMedia|serviceWorker|postMessage)\b|document\.cookie/i
const identifiers = /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:^|\D)(?:1[3-9](?:[ -]?\d){9}|0\d{2,3}-?\d{7,8}|\d{17}[\dX])(?:$|\D)|(?:微信号?|QQ号?|学号|身份证号?|手机号|账号|群号|姓名)\s*[:：=]\s*[\w\u4e00-\u9fff-]{2,}|(?:[a-z]:[\\/]+Users[\\/]|\/Users\/|\/home\/)|(?:api[_-]?key|access[_-]?token|password|secret)\s*[:=]\s*["'][^"']+/i
const seen = new Set()
for (const entry of readdirSync(root,{recursive:true,withFileTypes:true})) {
  if (entry.isDirectory()) continue
  const p = relative(root,resolve(entry.parentPath,entry.name)).split(sep).join('/')
  const n = ++counts.files
  if (!entry.isFile() || !(expected.has(p) || media.test(p))) {
    fail('file #'+n,'unexpected file or symbolic link')
    continue
  }
  files.add(p)
  if (!Object.hasOwn(manifest,p)) fail('file #'+n,'absent from manifest')
  if (!expected.has(p)) continue
  const data = readFileSync(resolve(root,p))
  if (createHash('sha256').update(data).digest('hex')!==manifest[p]) fail(p,'text hash mismatch')
  else counts.textHashes++
  const raw = data.toString('utf8')
  const text = p.endsWith('.json') ? JSON.stringify(JSON.parse(raw)) : raw
  texts.set(p,text)
  const body = text.replace('xmlns="http://www.w3.org/2000/svg"','').normalize('NFKC')
  if (network.test(body)) fail(p,'network or browser data API requires review')
  // Only omit content digests already matched against the local inventory.
  // Long runs of decimal digits in a WebP hash can resemble a phone number.
  const checked=p==='illustrations.json'?body.replace(/\.\/(media\/cel\/[\w-]+\/[\w-]+\.([a-f0-9]{16})\.webp)/g,
    (whole,file,digest)=>manifest[file]?.startsWith(digest)?whole.replace(digest,'digest'):whole):body
  if (identifiers.test(checked)) fail(p,'possible contact, credential or private file path')
  if (/<(?:form|iframe)\b|\.innerHTML\s*=|\beval\s*\(/i.test(body)) fail(p,'active markup or evaluator requires review')
  for (const [i,line] of body.split('\n').entries()) {
    if (!/\bfetch\s*\(/.test(line)) continue
    review.fetchSites.push(p+':'+(i+1))
    if (p!=='start.js' && p!=='media/sound.js') fail(p,'new fetch site')
  }
}
for (const p of expected) if (!texts.has(p)) fail(p,'missing required text')
if (Object.keys(manifest).some(p=>!files.has(p))) fail('manifest','references absent or disallowed files')
for (const year of [1,2,3]) {
  const scenes = JSON.parse(texts.get('story/y'+year+'/scenes.json') || '[]')
  for (const s of scenes) {
    const id = /^(?:P00|C0[1-9]|C1[0-5]|E[1-7])$/.test(s.id) ? s.id : 'unknown'
    if (id==='unknown' || seen.has(id)) fail(id,'unexpected scene ID')
    seen.add(id)
    counts.scenes++
    for (const [i,line] of s.lines.entries()) {
      const at = id+'.'+i
      const text = (line.text+' '+(line.warning || '')).normalize('NFKC')
      counts.lines++
      if (line.warning) counts.warningLines++
      if (line.who && !names.has(line.who)) fail(at,'speaker outside approved aliases and roles')
      if (/(?:路|街|巷|弄)[一二三四五六七八九十百零〇\d-]+号|第[一二三四五六七八九十百零〇\d]+中学|\d{1,3}\.\d{4,}\s*[,， ]\s*\d{1,3}\.\d{4,}/.test(text)) fail(at,'possible precise location')
      if (/武汉|江汉路/.test(text)) review.cityOrStreet.push(at)
      if (/群名/.test(text)) review.groupName.push(at)
      if (/亲戚/.test(text)) review.familyRole.push(at)
      if (/(?:私密照片|偷拍|打成重伤)/.test(text) && !line.warning) fail(at,'sensitive detail outside warning')
      if (/欠款|还欠[^，。！？]{0,8}[钱元块]|借了钱|八百[块元]|800[块元]|私密照片|照片威胁/.test(text)) {
        if (id==='P00' || (id.startsWith('C') && id<'C14')) fail(at,'early disclosure')
        if (!line.warning) review.debtSummary.push(at)
      }
      if (line.warning && (line.choice || line.seat)) fail(at,'decision inside skippable group')
    }
  }
}
if (counts.scenes!==23) fail('story','incomplete scene list')
for (const shot of JSON.parse(texts.get('illustrations.json') || '[]')) {
  counts.shots++
  for (const path of [shot.path,shot.shot.introPath,...shot.actors.map(a=>a.src)].filter(Boolean)) {
    if (!/^\.\/media\/cel\/[\w-]+\/[\w-]+\.[a-f0-9]{16}\.webp$/.test(path) || !files.has(path.slice(2)))
      fail('shot #'+counts.shots,'missing or nonlocal illustration')
  }
  if(shot.shot.spoken&&!names.has(shot.shot.spoken))fail('shot #'+counts.shots,'unknown role')
  const key=shot.scene+'-'+String(shot.from).padStart(3,'0')
  if(shot.shot.reply && !shot.shot.voice)fail(key,'reply without primary')
  if (shot.shot.voice) {
    const pair=['C04-016','C06-027','C06-043','C07-041','C09-018'].includes(key)
    const ids=key==='C09-032'?['C09-031A',key]:pair?[key+'A',key+'B']:[key==='C02-009'?key+'A':key]
    const parts=[shot.shot,shot.shot.reply].filter(Boolean)
    if (ids.length!==parts.length||key==='C02-010')fail(key,'voice sequence mismatch')
    for(const [i,part] of parts.entries()){
      if(i&&!names.has(part.spoken))fail(key,'unknown replying role')
      if(part.voice!=='./media/voice/'+ids[i]+'.mp3'||!files.has(part.voice.slice(2)))fail(key,'invalid voice binding')
    }
  }
  if (!shot.path || !seen.has(shot.scene)) fail('shot #'+counts.shots,'invalid shot')
}
if (!counts.shots) fail('shots','no illustrations')
console.log(JSON.stringify({staticChecksPassed:problems.length===0,counts,review,problems,
  limits:['No image, metadata or audio content inspection','No runtime network proof',
    'Aliases and pattern checks cannot rule out identification by acquaintances',
    'All branches ship as readable JSON; scene order protects normal play only']},null,2))
if (problems.length) process.exitCode=1
