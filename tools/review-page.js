// Build the local viewing index from already captured files. This does not touch dist.
import {readdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
const dir=resolve(process.argv[2])
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const esc=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const a=(path,text)=>'<a href="'+esc(path)+'">'+text+'</a>'
const section=(id,name,body)=>'<section id="'+id+'"><h2>'+name+'</h2>'+body+'</section>'
const audio=(path,title,sub='')=>'<article><b>'+esc(title)+'</b><audio preload="none" controls src="'+path+'"></audio><small>'+esc(sub)+'</small></article>'
const grid=rows=>'<div class="grid">'+rows.join('')+'</div>'
const sheet=rows=>'<div class="sheet">'+rows.join('')+'</div>'
const linkList=(rows)=>'<nav>'+rows.map(([path,label])=>a(path,label)).join('')+'</nav>'
const header=`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>下课见 · 演出审片</title>
<style>*{box-sizing:border-box}body{max-width:1240px;margin:0 auto;padding:3vw 5vw 12vh;background:#faf7f0;color:#182c42;font:16px/1.75 "Microsoft YaHei",sans-serif}h1{font:600 clamp(42px,7vw,90px) KaiTi,serif;margin:.1em 0}h2{font:600 28px/1.4 "Songti SC",serif;margin:0 0 16px}h3{margin:24px 0 8px}small{display:block;color:#5b6874}a{color:#903722;text-underline-offset:5px}nav{display:flex;flex-wrap:wrap;gap:10px 22px;margin:1em 0}section{border-top:1px solid #c9c5b9;padding-top:28px;margin-top:42px}p{max-width:860px}article,figure{margin:0;min-width:0}video,audio{display:block;width:100%;margin:6px 0 10px}video{background:#0c1520;aspect-ratio:16/9}img{display:block;width:100%}.grid,.sheet{display:grid;gap:22px 20px;grid-template-columns:repeat(auto-fit,minmax(min(465px,100%),1fr))}.sheet{grid-template-columns:repeat(auto-fill,minmax(138px,1fr))}.sheet img{aspect-ratio:2/3;object-fit:contain;background:#d3dce1}.warn{color:#97361f}summary{cursor:pointer;color:#273e51}details{padding:.5em 0}figcaption{font-size:14px;margin:.3em 0}label{font-size:14px}</style><small>AFTER THE BELL　/　开发审片 · 含剧透</small><h1>下课见</h1>
<p class="warn">本地返工版，尚未获准发行。383 条角色对白已录制 129 条，其中 20 条有复核标记。林远、乔宁和李明哲的 254 条未配音。无录音时保留字幕，不以其他声线代读。</p>`
const movies=[['bed','夜间寝室 · 床塌六镜'],['xu','九月 · 徐嘉诚认出林远'],['qiao','观察窗 · 第一次同桌'],['duty','值日 · 扫过的地面'],['truth','真心话 · 那句回答'],['birthday','生日 · 两盏灯'],['street','江汉路 · 四个人的周末']]
const pages=movies.map(([id,title])=>{
 const m=read(join(dir,'录屏/'+id+'.json'))
 assert.ok(m.pass)
 const file='录屏/'+id+'.mp4'
 return '<figure><video controls preload="none" poster="截图/1366x768/'+({bed:'C02-006',xu:'C01-008',qiao:'C07-004',duty:'C04-013',truth:'C08-034',birthday:'C13-028',street:'C06-031'})[id]+'.png" src="'+file+'"></video><figcaption>'+a(file,title)+'　'+Math.round(m.duration)+' 秒</figcaption><small>'+(['bed','truth','birthday'].includes(id)?'本段只有字幕、配乐、环境声与事件音，角色缺配。':'含已完成的角色配音，其他台词仍为字幕。')+'</small></figure>'
})
const tracks=['下课见','九月','操场上的夏天','放学以后','窗边的你','真心话','争执','没说出口的话','最后一张合影','下课见 · 尾声']
const music=tracks.map((name,i)=>audio('原声/music/'+String(i+1).padStart(2,'0')+'.mp3',String(i+1).padStart(2,'0')+'　'+name))
const dialog=read('out/dialogue.json')
const delivered=[...read('performance/voice-side.json').files,...read('performance/voice-teachers.json')]
const speech=Object.entries(Object.groupBy(dialog,x=>x.who)).map(([name,lines])=>{
 const tracks=lines.filter(x=>x.available)
 if(!tracks.length)return '<p class="warn">'+name+'　0 / '+lines.length+'　声线未生成</p>'
 const first=tracks.find(t=>{const a=delivered.find(s=>s.id===t.id);return !a.needsReview&&!a.review.includes('待复核')})||tracks[0]
 const item=t=>{const meta=delivered.find(m=>m.id===t.id);return audio('原声/voice/'+t.id+'.mp3',t.id+'　'+t.text,meta.note||meta.review)}
 return '<h3>'+name+'　'+tracks.length+' / '+lines.length+'</h3>'+item(first)+(tracks.length>1?'<details><summary>展开其他台词</summary>'+grid(tracks.filter(t=>t!==first).map(item))+'</details>':'')
})
const names={ly:'林远',qn:'乔宁',zh:'周子轩',sy:'沈亦辰',gm:'顾明轩',st:'苏雨桐',xj:'徐嘉诚',ch:'陈浩',lm:'李明哲',zk:'赵凯',fk:'方可欣',xx:'许知夏',eng:'英语班主任',phys:'物理老师',math:'数学老师',pe:'体育老师',lu:'陆老师',civic:'道法老师',dean:'德育组长',dad:'爸爸',mom:'妈妈',grandpa:'外公',duty:'值班老师',othermath:'别班数学老师'}
const cast=Object.entries(names).map(([id,name])=>{
 const imgs=readdirSync(join(dir,'立绘',id)).filter(f=>f.endsWith('.png'))
 return '<details '+(id==='qn'?'open':'')+'><summary>'+name+' · '+imgs.length+' 张</summary>'+sheet(imgs.map(file=>'<figure>'+a('立绘/'+id+'/'+file,'<img loading="lazy" alt="'+name+'" src="立绘/'+id+'/'+file+'">')+'<figcaption>'+file.slice(0,-4)+'</figcaption></figure>'))+'</details>'
})
const groups=Object.groupBy(readdirSync(join(dir,'截图/1366x768')).filter(x=>x.endsWith('.png')),x=>x.split('-')[0])
const screens=['P00',...Object.keys(groups).filter(k=>k!=='P00')].map(id=>'<details><summary>'+id+'　'+groups[id].length+' 个取景</summary>'+grid(groups[id].map(file=>'<figure>'+a('截图/1366x768/'+file,'<img loading="lazy" alt="'+file+'" src="截图/1366x768/'+file+'">')+'<figcaption>'+file.slice(0,-4)+'　'+a('截图/360x800/'+file,'手机竖屏')+'　'+a('截图/800x360/'+file,'手机横屏')+'</figcaption></figure>'))+'</details>')
const docs=[['资料/返工说明.md','本轮交接与限制'],['资料/controls.json','自动与快进'],['资料/privacy.json','静态隐私检查'],['下课见-演出试玩版-配音未齐.zip','静态试玩 ZIP'],['资料/storyboard.csv','逐句分镜'],['资料/cast.csv','角色与表情'],['资料/dialogue.csv','配音逐句清单'],['资料/inventory.csv','运行资产'],['资料/audit.md','连续画面审计'],['资料/review.md','55 项人工复核'],['资料/REFERENCE.md','参考研究'],['资料/summary.json','视口测试'],['资料/audio.json','实机混音测试'],['资料/zip.json','解包七结局']]
if(existsSync(join(dir,'资料/browser.json')))docs.push(['资料/browser.json','双游戏七结局'])
const html=header+linkList([['#video','连续录屏'],['#score','十首原声'],['#dialogue','配音试听'],['#cast','人物库'],['#images','章节截图'],['#audit','验收资料']])+
 section('video','实机录屏','<p>从合法存档进入指定场景，连续点击阅读。画面与声音来自同一浏览器会话，保留停顿、点击和切场。播放器初始封面是对应场景截图。</p>'+grid(pages))+
 section('score','十首原创器乐曲',grid(music)+linkList([['原声/music/README.md','配乐试听与接缝记录'],['原声/audio/README.md','环境与音效试听记录']]))+
 section('dialogue','角色配音 · 已交付部分',speech.join(''))+
 section('cast','人物库 · 24 人 / 142 张','<p>包含未在当前路线使用的备用造型。点击角色查看服装、表情和姿态。</p>'+cast.join(''))+
 section('images','逐章截图 · 90 组 / 270 张',screens.join(''))+
 section('audit','验收资料',linkList(docs)+linkList(Array.from({length:7},(_,i)=>['截图/E'+(i+1)+'-credits.png','E'+(i+1)+' 片尾'])))+
 '<script>document.addEventListener("play",e=>{for(const other of document.querySelectorAll("video,audio"))if(other!==e.target)other.pause()},true)</script></html>'
for(const m of html.matchAll(/(?:href|src|poster)="([^"]+)"/g))if(!m[1].startsWith('#'))assert.ok(existsSync(join(dir,m[1])),m[1])
writeFileSync(join(dir,'index.html'),html)
console.log('Verified local links',pages.length,music.length,speech.length,cast.length,screens.length)