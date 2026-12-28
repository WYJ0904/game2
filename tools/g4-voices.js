import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {readJSON,signature,sha} from './dialogue.js'

// R5 remains the immutable base. The newer receipts are overlays, never a
// fallback to unreviewed files just because the name happens to be present.
export function g4Voices(scenes,records,r5,edits) {
  const root='performance/recording/'
  const r6=readJSON(root+'r6.json')
  const extra=readJSON(root+'additions.json')
  const g4=readJSON(root+'g4.json')
  const final=readJSON(root+'g4-final.json')
  assert.equal(final.edition,g4.edition)
  assert.equal(sha(JSON.stringify(final)),'29fb2065684eff38ef5c68725ddb38784dcae87d721264301863faf4291ecaef')
  assert.equal(r6.edition,'44708e055632040f')
  assert.equal(r6.manifest,'7a52eef4b44be7bfe669fc9e92bae972fd7c6bbb310e2f729d98dc1014da155f')
  assert.equal(sha(JSON.stringify(r6)),'5f69bf5b077ddec7832942d18bdd02df9631a5ba979666a7d936fdf673f705d5')
  assert.equal(sha(JSON.stringify(g4)),'83a7553e8f0717356f3da18bf80591e8394eb10a4e506c5305eb85266149670b')
  assert.equal(Object.keys(r6.takes).length,76)
  assert.equal(extra.baseline,r6.edition)
  assert.equal(extra.edition,'180e590fc87c8b95')
  assert.equal(extra.edition,g4.edition)
  assert.equal(extra.edition,sha(JSON.stringify(extra.records)).slice(0,16))
  const added=new Map(),sources=new Map(),sequence=new Map()
  for(const a of extra.records){
    const {id,anchor,text,who}=a
    assert(!records.has(id)&&!added.has(id)&&/^(?:C\d\d|E[1-7])-\d{3}[AB]?$/.test(id),id)
    assert.equal(a.signature,signature(who,text),id)
    const [scene,number]=anchor.split('-'),line=scenes[scene].lines[+number]
    assert(line.text.includes(text),id+' 引语不符')
    if(records.has(anchor)){
      assert.equal(id,'C09-031A')
      assert.equal(anchor,'C09-032')
      assert.equal(line.who,who)
      assert.equal(line.lead,text)
    }else assert.equal(id.slice(0,anchor.length),anchor)
    added.set(id,a)
    if(!sequence.has(anchor))sequence.set(anchor,[])
    sequence.get(anchor).push(a)
  }
  for(const [id,record] of records){
    if(record.retired)continue
    sources.set(id,edits[id]?root+'edits/'+id+'.mp3':'performance/voice/'+id+'.mp3')
    if(sequence.has(id))sequence.get(id).push(record)
  }
  for(const [folder,list] of [['r6',r6.takes],['g4',g4.takes],['g4-final',final.takes]]){
    assert.deepEqual(readdirSync(root+folder).sort(),Object.keys(list).map(k=>k+'.mp3').sort())
    for(const [id,take] of Object.entries(list)){
      const row=records.get(id)||added.get(id)
      assert(row&&!row.retired&&take.who===row.who&&take.signature===row.signature,id+' 声音或签名不符')
      if(folder==='r6')assert.equal(take.r5,r5[id].source,id)
      else assert.equal(take.actor,(added.get(id)||r6.takes[id]).actor,id)
      if(folder==='g4-final')assert(g4.takes[id]&&g4.takes[id].source!==take.source,id)
      assert.match(take.source,/^[a-f0-9]{64}$/)
      const source=root+folder+'/'+id+'.mp3'
      assert.equal(sha(readFileSync(source)),take.sha256,id+' 编码不符')
      sources.set(id,source)
    }
  }
  assert.equal(g4.takes['C09-031A']?.source,'98cc860643abd5392b8075ea4960bde82ccf5260a9a038cf102b60c631723b57')
  const pending=[...added.keys()].filter(id=>!sources.has(id))
  assert.deepEqual(pending,[],'正式构建仍缺配音')
  assert.equal(sources.size,446)
  for(const [key,parts] of sequence)assert(parts.length<=2,key)
  return {sources,sequence,added}
}
