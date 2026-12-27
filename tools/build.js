import {execFileSync} from 'node:child_process'
import {copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {audit,readScenes,exercise} from '../qa/routes.mjs'
import {createStory} from '../engine/story.js'
import {collectArt} from './art.js'
import spec from '../contract.json' with {type:'json'}

const scenes=await readScenes('.')
const story=createStory(Object.values(scenes),spec)
const routes={...audit(scenes),engine:exercise(story,scenes)}
for (const s of Object.values(scenes)) {
  for (const l of s.lines) {
    assert.equal(typeof l.text,'string')
    if (l.bg) assert.ok(spec.bg.includes(l.bg),l.bg)
    if (l.sfx) assert.ok(spec.sfx.includes(l.sfx),l.sfx)
    for (const [k,v] of Object.entries(l.when??{})) {
      const keys=k==='route'?['original','rewrite']:Object.keys(spec.choices[k])
      for (const a of [v].flat()) assert.ok(keys.includes(a),k+' '+a)
    }
  }
}
const art=collectArt(JSON.parse(readFileSync('media/art-manifest.json','utf8')),scenes)
for (const error of art.errors) console.warn('使用旧画面',error)
const stamp=Date.now()
const tmp='out/build-'+stamp
mkdirSync(tmp,{recursive:true})
const files=['index.html','start.js','bell.svg','contract.json','ui/style.css','ui/index.js',
  'engine/app.js','engine/illustrations.js',...Object.keys(art.files),'engine/story.js','engine/storage.js','media/sound.js','media/after-the-bell.mp3','media/open-window.mp3',
  ...[1,2,3].map(y=>'story/y'+y+'/scenes.json'),...spec.bg.map(bg=>'media/'+bg+'.svg')]
const manifest={}
for (const path of [...files,'sunset.png']) {
  const src=path==='sunset.png'?'hub/'+path:path
  const bytes=readFileSync(src)
  if (path.endsWith('.svg')) {
    assert.match(bytes.toString(),/<svg\b/)
    assert.doesNotMatch(bytes.toString(),/<script|<foreignObject|\bon\w+\s*=|href=["'](?:http|\/)/i)
  }
  const dest=tmp+'/'+path
  mkdirSync(dirname(dest),{recursive:true})
  copyFileSync(src,dest)
  manifest[path]=createHash('sha256').update(bytes).digest('hex')
}
const index=JSON.stringify(art.active)
writeFileSync(tmp+'/illustrations.json',index)
manifest['illustrations.json']=createHash('sha256').update(index).digest('hex')
writeFileSync('out/art-check.json',JSON.stringify(art,null,2))
const zip=resolve('out/after-the-bell-v1.0.zip')
execFileSync('tar',['-a','-cf',zip,'-C',tmp,'index.html','illustrations.json','bell.svg','start.js','contract.json','ui','engine','story','media','sunset.png'])
if (existsSync('dist')) renameSync('dist','out/previous-'+stamp)
renameSync(tmp,'dist')
writeFileSync('out/game-manifest.json',JSON.stringify(manifest,null,2))
writeFileSync('out/routes.json',JSON.stringify(routes,null,2))
console.log({han:routes.han,lines:routes.lines,...routes.engine,zip})