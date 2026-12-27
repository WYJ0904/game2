import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {readScenes} from '../qa/routes.mjs'
import {dialogue,readBoards,readJSON,sha} from '../tools/dialogue.js'
const scenes=await readScenes('.')
const records=dialogue(scenes,readBoards())
const haveCodec=['ffmpeg','ffprobe'].every(tool=>spawnSync(tool,['-version'],{windowsHide:true}).status===0)
test('script addresses and corrections remain stable',()=>{
  assert.equal(records.get('C05-030').text,'你代表他，那我刚刚没还手，现在还你一巴掌。')
  assert.equal(records.get('C05-027').who,'德育组长')
  assert.equal(records.get('C08-029').text,'你这个结怎么打的？')
  assert.match(scenes.C04.lines[17].text,/打了一架/)
  assert.match(scenes.C06.lines[50].text,/先动手.*还了手/)
  assert(!scenes.C05.lines.some(x=>x.text.includes('什么处分')))
  assert.equal([...records].length,405)
})
test('WAV / MP3 staging, signed text, reimport, replacement and malformed batches',{skip:!haveCodec},()=>{
  const work=mkdtempSync(join(tmpdir(),'bell-import-'))
  const perf=join(work,'performance'),target=join(perf,'voice'),inputs=join(work,'takes'),nested=join(inputs,'徐嘉诚')
  for(const dir of [target,nested,join(perf,'recording')])mkdirSync(dir,{recursive:true})
  cpSync('story',join(work,'story'),{recursive:true})
  cpSync('performance/boards',join(perf,'boards'),{recursive:true})
  const sourceA='performance/voice/C01-008.mp3',sourceB='performance/voice/C01-010.mp3'
  const invoke=(dir,...flags)=>execFileSync(process.execPath,[resolve('tools/import-voice.js'),dir,...flags],
    {cwd:work,windowsHide:true,encoding:'utf8',stdio:'pipe'})
  const wav=join(nested,'c01-008.WAV'),dst=join(target,'C01-008.mp3')
  execFileSync('ffmpeg',['-v','error','-i',sourceA,'-c:a','pcm_s24le',wav],{windowsHide:true})
  copyFileSync(sourceB,join(nested,'C01-010.mp3'))
  const manifest=join(inputs,'任务清单.json')
  writeFileSync(manifest,JSON.stringify({records:[{...records.get('C01-008'),text:'旧版本'}]}))
  assert.throws(()=>invoke(inputs,'--apply'),/核对台词版次/)
  writeFileSync(manifest,JSON.stringify({records:[...records.values()]}))
  assert.equal(JSON.parse(invoke(inputs,'--check')).matched,2)
  assert(!existsSync(dst))
  assert.equal(JSON.parse(invoke(inputs,'--apply')).changed,2)
  assert.equal(JSON.parse(invoke(inputs,'--apply')).skipped,2)
  const hash=sha(readFileSync(dst))
  assert.equal(readJSON(join(perf,'recording/imports.json'))['C01-008'].sha256,hash)
  const failed=join(work,'invalid')
  mkdirSync(failed)
  copyFileSync(wav,join(failed,'C01-008.wav'))
  copyFileSync(sourceA,join(failed,'C01-008.mp3'))
  assert.throws(()=>invoke(failed,'--check'),/只能有一个/)
  const alternate=join(work,'alternate')
  mkdirSync(alternate)
  copyFileSync(sourceA,join(alternate,'C01-008.mp3'))
  assert.throws(()=>invoke(alternate,'--apply'),/已有录音/)
  const receipt=JSON.parse(invoke(alternate,'--apply','--replace'))
  assert.equal(sha(readFileSync(join(receipt.work,'before/C01-008.mp3'))),hash)
  const committed=sha(readFileSync(dst))
  for(const [name,reason] of [['C99-000.wav',/找不到/],['C01-002.mp3',/找不到/],['C01-010.wav',/预检/],['C01-010.mp3',/预检/]]){
    const dir=mkdtempSync(join(work,'bad-'))
    copyFileSync(wav,join(dir,'C01-008.wav'))
    writeFileSync(join(dir,name),'not audio')
    assert.throws(()=>invoke(dir,'--apply','--replace'),reason)
    assert.equal(sha(readFileSync(dst)),committed)
  }
  const quiet=join(work,'quiet')
  mkdirSync(quiet)
  execFileSync('ffmpeg',['-v','error','-i',sourceB,'-af','volume=0',join(quiet,'C01-010.wav')],{windowsHide:true})
  assert.throws(()=>invoke(quiet,'--apply','--replace'),/静音/)
})
