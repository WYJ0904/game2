import {readFileSync,writeFileSync,readdirSync,statSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const catalog=read('out/cel-manifest.json')
const receipts=read('out/game-manifest.json')
const root=readFileSync('out/active.txt','utf8').trim()
const csv=(name,data)=>writeFileSync('out/'+name+'.csv','\uFEFF'+data.map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n')
for(const [file,sha] of Object.entries(receipts)) {
  assert.equal(hash('dist/'+file),sha)
  assert.equal(hash(root+'/after-the-bell/'+file),sha)
}
const names={ly:'林远',qn:'乔宁',zh:'周子轩',sy:'沈亦辰',gm:'顾明轩',st:'苏雨桐',xj:'徐嘉诚',ch:'陈浩',lm:'李明哲',zk:'赵凯',xx:'许知夏',fk:'方可欣',eng:'英语班主任',phys:'物理老师',math:'数学老师',pe:'体育老师',lu:'陆老师',civic:'道法老师',dean:'德育组长',dad:'爸爸',mom:'妈妈',grandpa:'外公',duty:'值班老师',othermath:'别班数学老师'}
const cast=[['角色','ID','服装','表情','透明原图','运行文件','使用镜头数','母版SHA256']]
for(const [id,name] of Object.entries(names)){
  const dir='performance/actors/'+id
  for(const file of readdirSync(dir).filter(x=>x.endsWith('.png')).sort()){
    const [outfit,mood]=file.slice(0,-4).split('-')
    const src=dir+'/'+file
    const asset=catalog.assets.find(a=>a.source===src)
    const count=asset?catalog.active.filter(f=>f.actors.some(a=>a.src==='./'+asset.file)).length:0
    cast.push([name,id,outfit,mood,src,asset?.file||'素材库保留',count,hash(src)])
  }
}
csv('cast',cast)
const takes=[...read('performance/voice-side.json').files,...read('performance/voice-teachers.json')]
const speech=[['编号','角色','台词','配音状态','文件','试听备注']]
const status={}
for(const row of catalog.dialogue){
  const sample=takes.find(t=>t.id===row.id)
  assert.equal(!!sample,row.available,row.id)
  if(sample){
    assert.equal(sample.text.replace(/[“”]/g,''),row.text.replace(/[“”]/g,''),row.id)
    assert.equal(sample.who==='英语老师'?'英语班主任':sample.who,row.who,row.id)
    assert.equal(hash(sample.path),receipts['media/voice/'+row.id+'.mp3'])
  }
  const key=!sample?'未生成':sample.needsReview||sample.review.includes('待复核')?'已试听，待复核':'已试听'
  status[row.id]=key
  speech.push([row.id,row.who,row.text,key,sample?.path||'',sample?.note||sample?.review||'Sound 声线保存受阻'])
}
csv('dialogue',speech)
const audit=read('qa/rework/report/dist/audit.json')
assert.equal(audit.summary.errors,0)
assert.equal(audit.summary.records,923)
assert.equal(audit.summary.views,catalog.active.length)
const views=new Map(audit.lines.flatMap(r=>r.views.map(v=>[v.frameIndex,v])))
const rows=[['编号','场号','原行号','条件','讲话者','对白或旁白','动作','演出形式','背景/CG','角色:情绪:服装:位置','焦点','转场','停顿毫秒','配乐','环境','音效','配音','最长连续','实际文件']]
for(const [i,f] of catalog.active.entries()){
  const line=audit.lines.find(r=>r.id===f.scene+'.'+f.from).original
  const v=views.get(i)
  assert.equal(v.path,f.path)
  const s=f.shot
  rows.push([f.id,f.scene,f.from,JSON.stringify(f.when),line.who||s.spoken||'旁白',s.rewrite||line.text,s.action,s.mode,s.bg,s.cast.join(' / '),s.focus,s.transition||'默认',s.pause??0,s.music,s.ambient,s.sfx||'',status[f.scene+'-'+String(f.from).padStart(3,'0')]||'',v.maxRun,f.path])
}
csv('storyboard',rows)
const assets=[['源文件','运行文件','类型','宽','高','字节','校验值']]
for(const a of catalog.assets)assets.push([a.source,a.file,a.portrait?'立绘':'背景或事件',a.width,a.height,a.bytes,a.sha256])
for(const [file,src] of Object.entries(catalog.sound))assets.push([src,file,file.split('/')[1],'','',statSync(src).size,receipts[file]])
csv('inventory',assets)
const summary={cast:cast.length-1,roles:Object.keys(names).length,actorsInGame:catalog.assets.filter(x=>x.portrait).length,
  selectedRoles:new Set(catalog.active.flatMap(f=>f.actors.map(a=>a.id))).size,backgrounds:catalog.assets.filter(x=>!x.portrait).length,
  voices:catalog.dialogue.length,recorded:takes.length,byStatus:Object.fromEntries(Object.entries(Object.groupBy(catalog.dialogue,x=>status[x.id])).map(([k,v])=>[k,v.length])),
  files:Object.keys(receipts).length,zipBytes:statSync('out/after-the-bell-v1.0.zip').size,zipSHA256:hash('out/after-the-bell-v1.0.zip')}
assert.ok(existsSync('dist/media/music/10.mp3'))
writeFileSync('out/performance-summary.json',JSON.stringify(summary,null,2))
console.log(summary)
