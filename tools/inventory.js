import {readFileSync,writeFileSync,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import spec from '../contract.json' with {type:'json'}
const catalog=JSON.parse(readFileSync('out/cel-manifest.json','utf8'))
const byPath=new Map(catalog.assets.map(a=>['./'+a.file,a]))
const active=readFileSync('out/active.txt','utf8').trim()
const sums=JSON.parse(readFileSync('out/game-manifest.json','utf8'))
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
for (const [path,expected] of Object.entries(sums)) {
  assert.equal(sha('dist/'+path),expected,path)
  assert.equal(sha(active+'/after-the-bell/'+path),expected,path)
  assert.ok(!/^media\/.*\.svg$/.test(path))
}
assert.equal(sha('dist/media/cel/approved/C08-02.png'),'d854787c974ec71102a99a1a04765d307047d0fd5377cb0845438ed1b43384a3')
const rows=[['资源类型','运行文件','原始像素','场号','来源','字节','SHA256']]
for (const [path,info] of byPath) {
  const {file,width,height,sha256,portrait}=info
  const uses=catalog.active.filter(s=>s.path===path||s.sprite===path)
  assert.equal(sha256,sums[file])
  assert.ok(uses.length)
  rows.push([portrait?'人物立绘':file.includes('/endings/')?'结局画面':'场景与事件',file,width+'×'+height,
    [...new Set(uses.map(s=>s.scene))].join(' '),file.endsWith('/C08-02.png')?'用户指定 Drive 原件':'内置 imagegen',statSync('dist/'+file).size,sha256])
}
for(const [name,kind,source] of [['sunset.png','标题图与门户右图','原项目封面，内置 imagegen'],['bell.svg','网页图标','项目原有图标'],['media/after-the-bell.mp3','原创配乐','OpenAI Sound'],['media/open-window.mp3','环境循环','OpenAI Sound'],['media/sound.js','合成音效','本地 Web Audio']]) {
  rows.push([kind,name,'',name.endsWith('sound.js')?spec.sfx.join(' '):'',source,statSync('dist/'+name).size,sums[name]])
}
rows.push(['门户左图','assets/hero-opening.webp','','门户','裂痕档案本地副本，仅用于双游戏入口',statSync(active+'/assets/hero-opening.webp').size,sha(active+'/assets/hero-opening.webp')])
const csv=(name,data)=>writeFileSync('out/'+name+'.csv','\ufeff'+data.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n')
csv('assets',rows)
const shots=JSON.parse(readFileSync('media/art-manifest.json')).shots
const table=[['镜头编号','场号','起始行','结束行','条件','运行画面','立绘','竖屏取景范围','动作','台词']]
for(const s of catalog.active) {
  const ref=shots.find(x=>x.id===s.id)
  const text=ref.dialogue.filter(d=>d.line>=s.from&&d.line<=s.to).map(d=>d.speaker+' · '+d.text).join(' / ')
  table.push([s.id,s.scene,s.from,s.to,JSON.stringify(s.when??{}),s.path,s.sprite,
    s.focus?s.focus.map(n=>Math.round(n*100)+'%').join('–'):s.path.includes('/campus/')?'居中铺满':'完整画幅',ref.action,text])
}
csv('shots',table)
console.log({verified:Object.keys(sums).length,art:catalog.assets.length,rows:rows.length-1,segments:table.length-1})