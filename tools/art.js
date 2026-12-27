import {existsSync,readFileSync,statSync,mkdirSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {crc32} from 'node:zlib'
import {createHash} from 'node:crypto'
import {readScenes} from '../qa/routes.mjs'

// Only inspect the original. Never resample, rewrite or strip metadata.
export function inspectPng(bytes) {
  if (bytes.length<45 || bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a') throw Error('PNG 签名无效')
  let width,height,idat=false
  for(let at=8;at+12<=bytes.length;) {
    const n=bytes.readUInt32BE(at)
    const type=bytes.toString('ascii',at+4,at+8)
    const end=at+8+n
    if (end+4>bytes.length || crc32(bytes.subarray(at+4,end))!==bytes.readUInt32BE(end)) throw Error('文件截断或 CRC 错误')
    if (at===8) {
      if (type!=='IHDR' || n!==13) throw Error('缺少 PNG 头')
      width=bytes.readUInt32BE(at+8)
      height=bytes.readUInt32BE(at+12)
      if (!width || !height || width*height>48000000) throw Error('图片尺寸无效或过大')
    }
    if (type==='IDAT' && n) idat=true
    if (type==='IEND' && !n && idat && end+4===bytes.length)
      return {width,height,sha256:createHash('sha256').update(bytes).digest('hex')}
    at=end+4
  }
  throw Error('缺少像素数据或文件尾')
}

export function collectArt(manifest,scenes,root='.',source) {
  if (manifest.version!==1 || !Array.isArray(manifest.shots)) throw Error('不支持的镜头清单版本')
  const ids=new Set()
  const active=[],files=new Map(),missing=[],errors=[],warnings=[]
  for (const shot of manifest.shots) {
    const {id,scene,from,to,path,when}=shot
    if (!id || ids.has(id) || !scenes[scene] || !Number.isInteger(from) || !Number.isInteger(to) ||
        from<0 || from>to || to>=scenes[scene].lines.length ||
        !/^media\/gemini\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.png$/.test(path)) throw Error('镜头位置或路径错误 '+id+' '+path)
    ids.add(id)
    const dest=resolve(root,path)
    const nested=source && join(source,path.slice('media/gemini/'.length))
    const candidate=source && (existsSync(nested)?nested:join(source,basename(path)))
    const file=candidate && existsSync(candidate)?candidate:dest
    if (!existsSync(file)) { missing.push(id); continue }
    try {
      if (!files.has(path)) {
        if (statSync(file).size>32*1024*1024) throw Error('原图超过 32 MiB')
        const bytes=readFileSync(file)
        const info=inspectPng(bytes)
        if (Math.abs(info.width/info.height-16/9)>.06) warnings.push(id+' 非 16:9，需检查裁切')
        if (file!==dest) {
          if (existsSync(dest)) {
            if (!bytes.equals(readFileSync(dest))) throw Error('目标已有不同内容，未覆盖')
          } else {
            mkdirSync(dirname(dest),{recursive:true})
            writeFileSync(dest,bytes,{flag:'wx'})
          }
        }
        files.set(path,info)
      }
      active.push({id,scene,from,to,when,path:'./'+path})
    } catch(e) { errors.push(id+' '+e.message) }
  }
  return {active,files:Object.fromEntries(files),missing,errors,warnings}
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const source=process.argv[2]==='import'?process.argv[3]:null
  if (source!==null && (!source || !statSync(source).isDirectory())) throw Error('请指定原图目录')
  const result=collectArt(JSON.parse(readFileSync('media/art-manifest.json','utf8')),await readScenes('.'),'.',source)
  mkdirSync('out',{recursive:true})
  writeFileSync('out/art-check.json',JSON.stringify(result,null,2))
  console.log({ready:result.active.length,missing:result.missing.length,errors:result.errors,warnings:result.warnings})
  if (result.errors.length) process.exitCode=1
}