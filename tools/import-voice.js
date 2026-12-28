import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {basename,extname,join,resolve} from 'node:path'
import {dialogue,readBoards,readJSON,sha,r5Takes} from './dialogue.js'
import {readScenes} from '../qa/routes.mjs'

const [directory,...flags]=process.argv.slice(2)
assert(directory&&!directory.startsWith('--')&&flags.every(f=>['--check','--apply','--replace'].includes(f))&&
  !(flags.includes('--check')&&flags.includes('--apply')),
  'npm run voice:import -- "录音目录" [--check | --apply] [--replace]')
const apply=flags.includes('--apply')
const voices=resolve('performance/voice')
const root=resolve(directory)
assert(lstatSync(root).isDirectory()&&voices!==root,'请指定独立录音目录')
const rows=dialogue(await readScenes('.'),readBoards())
const receipt=resolve('performance/recording/imports.json')
const previous=existsSync(receipt)?readJSON(receipt):{}
const manifest=join(root,'任务清单.json')
const locked=existsSync('performance/recording/r5.json')?r5Takes(rows):null
let expected
if(existsSync(manifest)){
  assert(lstatSync(manifest).isFile(),'清单应为普通文件')
  const {records,edition}=readJSON(manifest)
  if(locked)assert.equal(edition,'44708e055632040f','R5 清单版本不符')
  expected=new Map(records.map(r=>[r.id,r]))
  assert(expected.size===records.length,'清单编号重复')
}
const batch=new Map()
function collect(dir){
  for(const file of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,file.name)
    assert(!file.isSymbolicLink(),'不导入符号链接或目录联接')
    if(file.isDirectory()){collect(path);continue}
    const ext=extname(file.name)
    if(!/^\.(?:wav|mp3)$/i.test(ext))continue
    const id=basename(file.name,ext).toUpperCase(),row=rows.get(id)
    assert(file.isFile()&&row,'找不到对应台词 '+file.name)
    assert(!batch.has(id),'同一台词只能有一个文件 '+id)
    assert(lstatSync(path).size<=32*1024*1024,'单句文件超过 32 MiB '+id)
    if(expected){
      const match=expected.get(id)
      assert(match?.text===row.text&&match.who===row.who&&match.signature===row.signature,'请核对台词版次 '+id)
    }
    const source=sha(readFileSync(path)),target=join(voices,id+'.mp3')
    const existing=existsSync(target)
    if(existing)assert(lstatSync(target).isFile(),id+' 目标不是普通文件')
    const current=existing?sha(readFileSync(target)):null
    const same=existing&&((previous[id]?.source===source&&previous[id]?.signature===row.signature&&previous[id]?.sha256===current)||source===current)
    if(existing&&!same&&apply&&!flags.includes('--replace'))throw Error(id+' 已有录音，若要替换请加 --replace')
    batch.set(id,{id,path,ext:ext.slice(1).toLowerCase(),row,source,target,same,current})
  }
}
collect(root)
assert(batch.size,'没有找到按台词编号命名的 WAV / MP3')
if(locked){
  assert(expected?.size===rows.size && batch.size===rows.size,'R5 仅允许全量母版及正式清单')
  for(const [id,item] of batch){
    assert(item.ext==='wav'&&item.source===locked[id].source,id+' 不是 R5 正式母版')
    if(item.same)assert.equal(item.current,locked[id].sha256,id+' 现有 R5 编码不符')
  }
}
mkdirSync('out',{recursive:true})
const work=mkdtempSync(resolve('out/voice-import-'))
const run=(bin,args)=>execFileSync(bin,args,{timeout:30000,maxBuffer:10*1024*1024,windowsHide:true,stdio:['ignore','pipe','pipe']})
const input=(file,format)=>['-v','error','-protocol_whitelist','file','-format_whitelist',format,'-i',file]
function decode(path,format){
  return run('ffmpeg',['-xerror',...input(path,format),'-map','0:a:0','-t','46','-ac','1','-ar','48000','-f','f32le','pipe:1'])
}
function measure(data,id){
  const pcm=new Float32Array(data.buffer,data.byteOffset,data.byteLength/4)
  const duration=pcm.length/48000
  assert(duration>=.15&&duration<=45,id+' 时长异常')
  let peak=0,power=0
  for(const v of pcm){peak=Math.max(peak,Math.abs(v));power+=v*v}
  const db=v=>Math.round(200*Math.log10(v))/10
  const rms=db(Math.sqrt(power/pcm.length))
  assert(peak>.003&&rms> -65&&Number.isFinite(rms),id+' 静音、过小或无法分析')
  return {seconds:+duration.toFixed(3),peak:db(peak),rms}
}
const changes=[],report=[]
for(const item of batch.values()){
  const {id,path,ext,row,source,current,same}=item
  if(same){report.push({id,action:'相同，跳过'});continue}
  try{
    const raw=join(work,id+'.'+ext)
    copyFileSync(path,raw)
    assert.equal(sha(readFileSync(raw)),source,'源文件在导入时发生变化')
    const meta=JSON.parse(run('ffprobe',[...input(raw,ext),'-show_streams','-show_format','-of','json']))
    const [a]=meta.streams
    assert(meta.format.format_name===ext&&meta.streams.length===1&&a.codec_type==='audio'&&
      (ext==='mp3'?a.codec_name==='mp3':/^pcm_(s16|s24|s32|f32)le$/.test(a.codec_name))&&
      [1,2].includes(a.channels)&&a.sample_rate>=16000&&a.sample_rate<=192000,'需要单声道或双声道 PCM WAV / MP3 纯音频')
    const original=measure(decode(raw,ext),id)
    // One constant gain per take. Never stretch, change pitch or remove breaths.
    const gain=Math.min(10,-2.5-original.peak,-19-original.rms)
    const dest=join(work,id+'.ready.mp3')
    run('ffmpeg',['-nostdin','-n','-xerror',...input(raw,ext),'-map','0:a:0','-map_metadata','-1',
      '-af','aformat=sample_rates=48000:channel_layouts=mono,volume='+gain.toFixed(2)+'dB',
      '-ar','48000','-ac','1','-c:a','libmp3lame','-q:a','1',dest])
    const encoded=measure(decode(dest,'mp3'),id)
    assert(Math.abs(original.seconds-encoded.seconds)<.05&&encoded.peak<0,'编码后时长漂移或过载')
    const digest=sha(readFileSync(dest))
    if(locked)assert.equal(digest,locked[id].sha256,id+' 编码与 R5 预检不符')
    const action=current?'替换':'新增'
    report.push({id,who:row.who,action,original,encoded,source,sha256:digest,signature:row.signature,state:'待内容听审'})
    changes.push({...item,dest,digest})
  }catch(error){
    throw Error(id+' 未通过预检，未写入任何游戏录音。'+(error.stderr?.toString().slice(0,300)||error.message))
  }
}
const save=(file,obj)=>writeFileSync(file,JSON.stringify(obj,null,2)+'\n')
save(join(work,'check.json'),report)
if(apply&&changes.length){
  const backups=join(work,'before')
  mkdirSync(backups)
  mkdirSync(voices,{recursive:true})
  const next={...previous}
  if(existsSync(receipt))copyFileSync(receipt,join(backups,'imports.json'))
  for(const {id,target,current,digest,source,row} of changes){
    if(current)copyFileSync(target,join(backups,id+'.mp3'))
    next[id]={signature:row.signature,source,sha256:digest}
  }
  save(join(work,'next.json'),next)
  const written=[]
  try {
    for(const change of changes){
      const {id,current,target,dest}=change
      assert.equal(existsSync(target)?sha(readFileSync(target)):null,current,id+' 目标录音已变，请重新检查')
      renameSync(dest,target)
      written.push(change)
    }
    renameSync(join(work,'next.json'),receipt)
  } catch(error) {
    for(const {id,current,target} of written.reverse()){
      if(current)copyFileSync(join(backups,id+'.mp3'),target)
      else unlinkSync(target)
    }
    throw error
  }
}
console.log(JSON.stringify({mode:apply?'写入':'仅检查',matched:batch.size,changed:apply?changes.length:0,
  toChange:changes.length,skipped:batch.size-changes.length,manifest:!!expected,work,
  message:'按编号匹配不能证明录音内容正确。写入后请重新构建，核对台词及整场听感。'}))
