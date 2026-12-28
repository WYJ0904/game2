// Same-role splices from the signed 48 kHz mono R5 masters. All edit points
// are in milliseconds. No voice model, pitch shifting or duration scaling.
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {sha,dialogue,readBoards,r5Takes} from './dialogue.js'
import {readScenes} from '../qa/routes.mjs'

const [input,out]=process.argv.slice(2)
assert(input&&out,'node tools/r5-edit.js WAV output-folder')
const rows=dialogue(await readScenes('.'),readBoards()), takes=r5Takes(rows)
const ffmpeg=(args,stdin)=>execFileSync('ffmpeg',['-nostdin','-v','error',...args],{windowsHide:true,input:stdin,maxBuffer:12*1024*1024})
const raw=['-f','s16le','-ar','48000','-ac','1']
function pcm(id) {
  const data=readFileSync(join(input,id+'.wav'))
  assert.equal(sha(data),takes[id].source,id)
  return new Int16Array(Uint8Array.from(ffmpeg(['-f','wav','-i','pipe:0',...raw,'pipe:1'],data)).buffer)
}
const edits=[
  // target, donor, prefix end, suffix start, donor in/out, fade in/out, relative gain, detail
  ['C06-008','C06-006',0,478,0,507,0,16,.92,'开头的林远'],
  ['C10-067','C10-047',3398,3421,504,573,10,10,1.18,'火锅的送气声，取自上回的回'],
  ['C13-010','C07-045',3903,4103,81,299,8,10,.81,'舀汤的盛取同音的成'],
  ['C13-045','E2-011',0,600,0,640,0,14,1.12,'保留林远的鼻韵尾'],
  ['C13-056','C08-049',3140,3707,24,566,12,12,.91,'乔宁，修正乔的声调']
]
const result={}
mkdirSync(out,{recursive:true})
for(const [id,from,left,right,start,stop,fadeIn,fadeOut,level,detail] of edits){
  assert.equal(rows.get(id).who,rows.get(from).who)
  const a=pcm(id), b=pcm(from).subarray(start*48,stop*48)
  const len=(left-fadeIn)*48,tail=len+b.length-fadeOut*48
  const y=new Int16Array(tail+a.length-right*48)
  y.set(a.subarray(0,left*48))
  y.set(a.subarray(right*48),tail)
  for(let i=0;i<b.length;i++){
    const f=Math.min(1,fadeIn?i/(fadeIn*48-1):1,(b.length-i-1)/(fadeOut*48-1))
    const strength=(1-Math.cos(f*Math.PI))*.5
    const v=Math.round(y[len+i]*(1-strength)+b[i]*level*strength)
    assert(v>=-32768&&v<=32767)
    y[len+i]=v
  }
  let peak=0,power=0
  for(const n of y){peak=Math.max(peak,Math.abs(n));power+=n*n}
  const db=value=>Math.round(200*Math.log10(value/32768))/10
  const gain=Math.min(10,-2.5-db(peak),-19-db(Math.sqrt(power/y.length))).toFixed(2)
  const dest=join(out,id+'.mp3')
  ffmpeg(['-n',...raw,'-i','pipe:0','-map_metadata','-1','-af','volume='+gain+'dB','-c:a','libmp3lame','-q:a','1',dest],Buffer.from(y.buffer))
  result[id]={from,detail,left,right,start,stop,fadeIn,fadeOut,level,gain,frames:y.length,
    source:takes[id].source,donor:takes[from].source,pcm:sha(Buffer.from(y.buffer)),sha256:sha(readFileSync(dest))}
}
writeFileSync(join(out,'edits.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'})
console.log(Object.keys(result))
