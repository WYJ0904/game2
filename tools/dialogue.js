import {existsSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

export const sha = value => createHash('sha256').update(value).digest('hex')
export const lineId = (scene, i) => scene+'-'+String(i).padStart(3,'0')
export const readJSON = file => JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
export const readBoards = () => Object.assign({},...[1,2,3].map(y=>readJSON('performance/boards/y'+y+'.json')))
export const signature = (who,text) => sha(JSON.stringify([who,text]))

// IDs address unfiltered story lines. Branch variants share a performance only
// when both their role and spoken words are identical.
export function dialogue(scenes,boards,folder='performance/voice') {
  const records=new Map()
  for(const {id:scene,title,lines} of Object.values(scenes)) {
    assert.equal(boards[scene]?.length,lines.length,scene)
    for(const [i,line] of lines.entries()) {
      const id=lineId(scene,i), b=boards[scene][i]
      for(const v of b.variants||[]) {
        assert(!('spoken' in v || 'say' in v || 'voice' in v),id+' 变体不可覆盖配音')
      }
      assert(!line.who||!(b.spoken||b.say||b.rewrite),id+' 已有角色对白')
      if(b.spoken||b.say) assert(b.spoken&&b.say&&(b.rewrite||line.text).includes(b.say),id+' 补标须取自原句')
      // Keep the signed 405-take base verifiable even after retiring this joke.
      if(id==='C02-010'&&!line.who&&!b.spoken){
        const who='值班老师',text='这回又是哪个季节出问题了？'
        records.set(id,{id,scene,title,index:i,who,text,signature:signature(who,text),retired:true,
          available:existsSync(resolve(folder,id+'.mp3'))})
        continue
      }
      const who=line.who||b.spoken
      if(!who)continue
      // Keep the original signed take distinct from an added opening phrase.
      if(line.lead)assert(id==='C09-032'&&line.who==='乔宁'&&line.lead==='怕个屌！'&&line.text.startsWith(line.lead),id)
      const text=b.say||line.text.slice(line.lead?.length??0)
      assert(text.trim()&&who.trim()&&!records.has(id),id)
      records.set(id,{id,scene,title,index:i,who,text,signature:signature(who,text),
        available:existsSync(resolve(folder,id+'.mp3'))})
    }
  }
  return records
}

export const editionOf = rows => sha(JSON.stringify([...rows.values()].map(r=>[r.id,r.signature]))).slice(0,16)

export function r5Takes(rows) {
  const {edition,volumes,takes}=readJSON('performance/recording/r5.json')
  assert.equal(edition,'44708e055632040f')
  assert.equal(editionOf(rows),edition,'R5 剧本版次不匹配')
  assert.equal(Object.keys(volumes).length,35)
  assert.equal(rows.size,405)
  assert.equal(Object.keys(takes).length,rows.size)
  const hashes=new Set()
  for(const [id,row] of rows){
    const take=takes[id]
    assert(take && take.volume.split('_')[0]===row.scene,id+' R5 分卷不符')
    for(const digest of [volumes[take.volume],take.source,take.sha256])assert.match(digest,/^[a-f0-9]{64}$/)
    hashes.add(take.source)
  }
  assert.equal(hashes.size,405,'R5 母版意外重复')
  return takes
}

export function takeStatus() {
  if(existsSync('performance/recording/r5.json')){
    const {takes}=readJSON('performance/recording/r5.json')
    const imports=readJSON('performance/recording/imports.json')
    return ({id,who,text})=>{
      const entry=imports[id]
      assert.equal(entry?.signature,signature(who,text),id+' R5 台词已变')
      assert.equal(entry.source,takes[id].source,id+' R5 来源已变')
      assert.equal(entry.sha256,takes[id].sha256,id+' R5 编码已变')
      assert.equal(sha(readFileSync('performance/voice/'+id+'.mp3')),entry.sha256,id+' R5 文件已变')
      return {state:'R5 已导入',note:'内容与演出验收见本次独立试听表。'}
    }
  }
  const side=readJSON('performance/voice-side.json').files
  const teachers=readJSON('performance/voice-teachers.json')
  const old=new Map([...side,...teachers].map(t=>[t.id,t]))
  const imports=existsSync('performance/recording/imports.json')?readJSON('performance/recording/imports.json'):{}
  const review=existsSync('performance/recording/review.json')?readJSON('performance/recording/review.json'):{}
  return row=>{
    const {id,who,text,available}=row
    if(!available) {
      if(['林远','乔宁','李明哲'].includes(who))
        return {state:'缺配·工具阻断',note:'Sound 内容政策阻止保存该角色声线。需独立授权表演，禁止绕过限制。'}
      return {state:'缺配·未录制',note:'新增或补标的角色台词，尚无录音。'}
    }
    const digest=sha(readFileSync('performance/voice/'+id+'.mp3'))
    if(imports[id]) {
      assert.equal(imports[id].signature,signature(who,text),id+' 导入后台词已变')
      assert.equal(imports[id].sha256,digest,id+' 导入文件已变')
    }
    if(review[id]?.sha256===digest && review[id].signature===signature(who,text))
      return {state:review[id].state,note:review[id].note}
    if(imports[id])return {state:'已导入·待听审',note:'尚未核对实词、声线、表演与整场衔接。'}
    const t=old.get(id)
    if(!t)return {state:'已有·待听审',note:'未关联听审记录。'}
    assert.equal(t.who==='英语老师'?'英语班主任':t.who,who,id)
    assert.equal(t.text.replace(/[“”]/g,''),text.replace(/[“”]/g,''),id)
    const issue=t.needsReview||t.review.includes('待复核')
    return {state:id==='C03-024'?'不合格·需重录':issue?'已有·问题待复核':'已有·待场景复听',
      note:t.note||t.review||'以本次场景复听为准'}
  }
}
