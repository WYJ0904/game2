import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {createStory,ending} from '../engine/story.js'
import {readScenes} from '../qa/routes.mjs'
import {readBoards,readJSON,dialogue,takeStatus,lineId,sha} from './dialogue.js'

const scenes=await readScenes('.'), boards=readBoards(), spec=readJSON('contract.json')
const story=createStory(Object.values(scenes),spec)
const tasks=dialogue(scenes,boards), status=takeStatus()
const root=resolve(process.argv[2]||'out')
mkdirSync(root,{recursive:true})
const work=mkdtempSync(join(root,'voice-kit-'))
const out=join(work,'配音任务包')
mkdirSync(out)
const write=(name,value)=>writeFileSync(join(out,name),value)
const csv=(name,table)=>write(name,'\uFEFF'+table.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n')
const json=(name,obj)=>write(name,JSON.stringify(obj,null,2)+'\n')
const txt=(name,parts)=>write(name,'\uFEFF'+parts.join('\n').replaceAll('\n','\r\n')+'\r\n')
const source=name=>readFileSync('performance/recording/'+name+'.txt','utf8').trim().split(/\r?\n/)
const cast=new Map(source('cast').map(row=>{
  const [name,voice,acting,caution,rate]=row.split('|')
  assert(name && voice && acting && caution && Number(rate)>0,row)
  return [name,{name,voice,acting,caution,rate:Number(rate)}]
}))
const groups=[],directions=new Map()
let current
for(const row of source('direction')){
  if(row.startsWith('#')){
    const [,chapter,index,title,background]=row.match(/^#(\w+) (\d+) (.+?)\|(.+)$/)
    current={chapter,start:Number(index),title,background}
    groups.push(current)
    continue
  }
  const [,index,emotion,stress,gap,delivery]=row.match(/^(\d+) (\S+) (\S+) (\d+) (.+)$/)
  const id=lineId(current.chapter,index),task=tasks.get(id)
  assert(task?.text.includes(stress)&&!directions.has(id),id+' 重音或编号有误')
  const {rate}=cast.get(task.who)
  const text=task.text
  const seconds=Math.max(.7,Math.round(10*(.26+(text.match(/\p{Script=Han}/gu)||[]).length/rate+
    (text.match(/[，、]/g)||[]).length*.13+(text.match(/[。？！]/g)||[]).slice(1).length*.24+
    (text.match(/……/g)||[]).length*.38+(Number(gap)>380?.18:0)))/10)
  directions.set(id,{group:current,emotion,stress,gapMs:Number(gap),delivery,seconds})
}
assert.equal(directions.size,tasks.size,'每句需独立导读')
const edition=sha(JSON.stringify([...tasks.values()].map(t=>[t.id,t.signature]))).slice(0,16)
const choicesText=conditions=>Object.entries(conditions||{}).map(([key,val])=>key==='route'?
  val==='original'?'全记忆原线':'改写线':key+' '+[val].flat().map(v=>spec.choices[key][v]).join('或')).join('，')
const links=new Map([...tasks.keys()].map(id=>[id,{before:new Set(),after:new Set(),prev:new Set(),next:new Set(),versions:new Set()}]))
const label=(scene,i)=>lineId(scene,i)
const speech=id=>{const row=tasks.get(id);return row?id+' '+row.who+'「'+row.text+'」':'本章此方向无其他对白'}
const scenesOut=[]
const scripts=[],rehearsal=[],recordedScripts=new Set()
function formatStage(row){
  const {line,id,board}=row
  const t=tasks.get(id)
  const content=board.rewrite||line.text
  const parts=[]
  if(line.warning)parts.push('〔内容提示〕'+line.warning)
  if(!t||content!==t.text)parts.push('    〔'+(line.choice?'选择 '+line.choice:t?'语境，不念':'动作与旁白')+'〕'+content)
  if(t){
    const d=directions.get(id)
    parts.push(id+'　'+t.who+'　'+t.text)
    parts.push('    '+d.emotion+' · 重读「'+d.stress+'」 · 接话约 '+d.gapMs+' ms · '+d.seconds.toFixed(1)+' 秒　'+d.delivery)
  }
  return parts.join('\n')
}
// Enumerate only choices capable of changing this chapter. For an ending,
// include every decision in its priority test before admitting a path.
for(const {id:chapter,title,lines} of Object.values(scenes)){
  const keys=new Set(lines.flatMap(l=>Object.keys(l.when||{})).filter(k=>k!=='route'))
  const isEnd=/^E[1-6]$/.test(chapter)
  if(isEnd)for(const k of ['D06','D10','D11','D12','D13','D14'])keys.add(k)
  if(chapter==='E1')keys.add('D02')
  const opts=[...keys].sort()
  const all=new Map(),answers={...story.memory}
  const rows=lines.map((line,i)=>({line,id:lineId(chapter,i),index:i,board:boards[chapter][i]}))
  function enumerate(j){
    if(j<opts.length){
      const q=opts[j]
      for(const v of Object.keys(spec.choices[q])){answers[q]=v;enumerate(j+1)}
      return
    }
    if(isEnd&&ending(answers)!==chapter)return
    const path=rows.filter(x=>story.matches(x.line,answers))
    const key=path.map(x=>x.index).join('.')
    if(!all.has(key))all.set(key,{path,answers:{...answers}})
  }
  enumerate(0)
  const fromRow=x=>x.id+' '+(x.line.who||x.board.spoken||'旁白')+'　'+(x.board.rewrite||x.line.text)
  for(const {path} of all.values()){
    const voiced=path.filter(x=>tasks.has(x.id))
    for(const [j,x] of voiced.entries()){
      const set=links.get(x.id)
      set.before.add(voiced[j-1]?.id||'')
      set.after.add(voiced[j+1]?.id||'')
      const i=path.indexOf(x)
      if(path[i-1])set.prev.add(fromRow(path[i-1]))
      if(path[i+1])set.next.add(fromRow(path[i+1]))
    }
  }
  const chapterGroups=groups.filter(u=>u.chapter===chapter)
  assert.equal(chapterGroups[0].start,0,chapter)
  rehearsal.push('','【'+chapter+'　'+title+'】')
  const chapterText=['《下课见》　'+chapter+'　'+title,'','按场次连读。不同版本分别录制，同编号只交一条。方括说明、旁白、动作和选项都不念。']
  for(const [n,unit] of chapterGroups.entries()){
    const stop=chapterGroups[n+1]?.start??lines.length, parts=new Map()
    const segment=rows.slice(unit.start,stop)
    const localKeys=new Set(segment.flatMap(x=>Object.keys(x.line.when||{})))
    for(const {path,answers} of all.values()){
      const content=path.filter(x=>x.index>=unit.start&&x.index<stop)
      if(!content.some(x=>tasks.has(x.id)))continue
      const signature=content.map(x=>x.id).join(',')
      if(parts.has(signature))continue
      const stem=chapter+'-'+String(n+1).padStart(2,'0'),version=stem+'-'+String(parts.size+1).padStart(2,'0')
      const when=Object.fromEntries([...localKeys].map(k=>[k,k==='route'?story.original(answers)?'original':'rewrite':answers[k]]))
      const condition=choicesText(when)||'本场共用'
      const spoken=content.map(x=>x.id).filter(id=>tasks.has(id))
      for(const id of spoken){
        assert.equal(directions.get(id).group,unit,id)
        links.get(id).versions.add(version)
      }
      parts.set(signature,{version,condition,when,spoken,rows:content.map(x=>({id:x.id,stage:x.board.rewrite||x.line.text,who:tasks.get(x.id)?.who,say:tasks.get(x.id)?.text,warning:x.line.warning,choice:x.line.choice}))})
      const pages=['','━━━━━━━━━━━━━━━━━━━━━━━━━━',version+'　'+unit.title,condition,unit.background,'',...content.map(formatStage)]
      chapterText.push(...pages)
      const sequence=spoken.join('.')+(chapter==='C13'?answers.D11:'')
      if(!recordedScripts.has(sequence)){
        rehearsal.push(...pages)
        recordedScripts.add(sequence)
      }
    }
    assert(parts.size,unit.title)
    scenesOut.push({...unit,versions:[...parts.values()]})
  }
  scripts.push(...chapterText,'','')
  mkdirSync(join(out,'分章台本'),{recursive:true})
  txt('分章台本/'+chapter+' '+title+'.txt',chapterText)
}
const records=[]
for(const row of tasks.values()){
  const {id,scene,index,who,text}=row, sceneLine=scenes[scene].lines[index]
  const d=directions.get(id), link=links.get(id), {state,note}=status(row)
  assert(link.versions.size&&link.before.size&&link.after.size,id)
  const shot=boards[scene][index]
  const type=scene==='C13'&&[48,49,55,56,57,58,61,62,63,64].includes(index)?'双用·当面或文字消息':
    scene==='C10'&&index===67?'群聊语音':scene==='E6'&&index===8?'便签心声':shot.mode==='chat'?'文字消息':
    scene==='P00'||scene==='E7'||id==='E1-027'?'成年林远':shot.spoken?'叙述中的原声':'现场对白'
  records.push({...row,sceneName:d.group.title,context:d.group.background,medium:type,when:sceneLine.when??{},
    branch:choicesText(sceneLine.when)||'本章共用',cue:sceneLine.text,
    previousDialogue:[...link.before].map(speech),nextDialogue:[...link.after].map(speech),
    previousAction:[...link.prev],nextAction:[...link.next],scripts:[...link.versions],
    emotion:d.emotion,stress:d.stress,delivery:d.delivery,gapMs:d.gapMs,seconds:d.seconds,
    filename:id+'.wav',alternative:id+'.mp3',state,note})
}
const roleTable=[...cast.values()].map(c=>{
  const r=records.filter(t=>t.who===c.name)
  assert(r.length,c.name)
  return {...c,lines:r.length,missing:r.filter(t=>!t.available).length,seconds:+r.reduce((s,t)=>s+t.seconds,0).toFixed(1)}
})
const headings=['唯一编号','章号','章节','场景','角色','完整中文台词','WAV文件名','MP3备选文件名','状态','问题或复核备注','剧情背景','载体','分支条件','场景版本号','前对白（分支分列）','后对白（分支分列）','前一拍','后一拍','本句完整屏显','情绪','语气与停连','重音','接话间隔毫秒','预计时长秒','台词校验值']
function table(rows) {
  return [headings,...rows.map(r=>[r.id,r.scene,r.title,r.sceneName,r.who,r.text,r.filename,r.alternative,r.state,r.note,r.context,r.medium,r.branch,
    r.scripts.join(' / '),r.previousDialogue.join(' ／ '),r.nextDialogue.join(' ／ '),r.previousAction.join(' ／ ')||'章首',r.nextAction.join(' ／ ')||'章末',
    r.cue,r.emotion,r.delivery,r.stress,r.gapMs,r.seconds.toFixed(1),r.signature])]
}
csv('01 全量任务.csv',table(records))
csv('02 缺配.csv',table(records.filter(r=>!r.available)))
csv('03 问题与复核.csv',table(records.filter(r=>/不合格|问题|重录|存疑/.test(r.state))))
csv('04 角色声音设定.csv',[['角色','声线','关系与表演','注意事项','参考字每秒','全量句数','缺配数','预计总秒数'],
  ...roleTable.map(r=>[r.name,r.voice,r.acting,r.caution,r.rate,r.lines,r.missing,r.seconds])])
const info={edition,total:records.length,recorded:records.filter(r=>r.available).length,cast:roleTable.length,
  scenes:scenesOut.length,versions:scenesOut.reduce((s,g)=>s+g.versions.length,0),
  byStatus:Object.fromEntries(Object.entries(Object.groupBy(records,r=>r.state)).map(([k,v])=>[k,v.length]))}
json('任务清单.json',{...info,records})
json('声音设定.json',roleTable)
json('场景台本.json',scenesOut)
txt('05 连续对话剧本.txt',['《下课见》　配音工作台本　'+edition,
  '同一小节的不同版本不可连念。录制内容只取编号后面角色名右侧的字句。角色转述他人的引语仍由当前角色讲。','',...scripts])
txt('07 对戏用精简场次.txt',['《下课见》　对戏用台本','对白顺序和录音方式相同的版本只保留一个示例。含全部独立编号，完整分支见 05 和分章台本。',...rehearsal])
mkdirSync(join(out,'分角色'),{recursive:true})
for(const c of roleTable)csv('分角色/'+c.name+'.csv',table(records.filter(r=>r.who===c.name)))
txt('06 角色声音设定.txt',roleTable.flatMap(r=>[r.name+'　'+r.lines+' 句，其中缺配 '+r.missing+' 句',r.voice,r.acting,r.caution,'']))
txt('00 先读我.txt',['《下课见》V1.0　中文角色配音任务包','剧本版次 '+edition,
  info.total+' 个独立编号 · '+info.cast+' 个角色 · '+info.scenes+' 场 · '+info.versions+' 个可录版本',
  '已有 '+info.recorded+' 句，缺配 '+(info.total-info.recorded)+' 句。已有录音不表示场景通过。',...Object.entries(info.byStatus).map(([k,n])=>k+'　'+n+' 句'),
  '','先看角色声音设定，按 07 的 ' +recordedScripts.size+ ' 组对话排练，遇到同一句的不同前情可回查分章台本。全量表用于交接，缺配与问题表是筛选副本，按唯一编号只交一次。台本按情节连续排列，不同版本切开录。每个章号和行号定位一条原始记录，行号从 000 起，跳号是无须配音的叙述、选项或动作。任务表的前后对白展示章内可达邻句，不同分支用斜线隔开。实际接话使用同一场景版本。',
  '','只读「完整中文台词」或台本带编号的那一行。不要念旁白、动作、编号、姓名栏和提示。金额按口语。乔宁的宁读 níng，沈亦辰的沈读 shěn，和面读 huó miàn，结实读 jiē shi。保留武汉口语，自然说话即可。',
  '','排练先完整对戏，再按编号独立交干声。接话间隔指听完上一句或看见所标动作后建议等多久，不能硬塞进文件头。预计秒数用于排期，可以随呼吸调整，避免剪掉韵尾或加速赶时。电话、便签、消息和现场共用同一角色声线，双用句录中性近讲。不要混入对手声音、音乐、混响、拟声、爆音、噪声或处理成电话音。',
  '','优先交单声道 48 kHz PCM WAV（16 或 24 位），也收高质量 MP3。每句只交一种格式，例如 C08-034.wav 或 C08-034.mp3。可按角色分文件夹。开头留约 50–100 毫秒，结尾留约 150–250 毫秒，不留倒数或场记。请保留原始录音。不同台词即使同文也要按各自编号和场景表演。',
  '','录制和提交者须拥有游戏使用所需授权。不要模仿或克隆现实人物、用简单调音冒充演员，或绕过任何工具限制。此包使用化名，有完整剧透及可跳过的冲突、隐私威胁转述。不要索取、录入或传播个人材料。未发送给任何外部制作方。',
  '','交回时附上任务清单.json 可校对剧本版次。开发者在游戏目录执行 npm run voice:import -- "录音目录" --check 验证，再执行 npm run voice:import -- "录音目录" --apply 写入。覆盖旧录音还需 --replace，旧文件自动备份。导入后运行 npm run build 并逐场听审。'])
const zip=join(work,'配音任务包.zip')
if(process.platform==='win32'){
  const command='$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem; '+
    '$z=[IO.Compression.ZipFile]::Open($env:VOICE_ZIP,[IO.Compression.ZipArchiveMode]::Create,[Text.Encoding]::UTF8); '+
    'try {foreach($f in [IO.Directory]::EnumerateFiles($env:VOICE_FILES,"*",[IO.SearchOption]::AllDirectories)){'+
    '$n=$f.Substring($env:VOICE_FILES.Length+1).Replace([char]92,[char]47); '+
    '$null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,$f,$n)}} finally {$z.Dispose()}'
  execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    command],
    {env:{...process.env,VOICE_FILES:out,VOICE_ZIP:zip},windowsHide:true})
}else execFileSync('zip',['-q','-r',zip,'.'],{cwd:out})
console.log(JSON.stringify({...info,zip,sha256:sha(readFileSync(zip))}))
