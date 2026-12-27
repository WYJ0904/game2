import {createServer} from 'node:http'
import {readFileSync,createReadStream,statSync} from 'node:fs'
import {extname,resolve} from 'node:path'
const dual=process.argv.includes('--dual')
function activeSite() {
const site=dual?readFileSync('out/active.txt','utf8').trim():'dist'
if (dual && !/^out\/site-\d+$/.test(site)) throw Error('Invalid preview selection')
return resolve(site)
}
const port=Number(process.env.PORT || (dual?4173:4174))
const api=dual?(await import('../out/legacy/functions/_lib/handlers.mjs')).handleGameApiRequest:null
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.mp3':'audio/mpeg','.md':'text/plain'}
let root=activeSite()
function readRoutes() { return dual?new Map(readFileSync(root+'/_redirects','utf8').trim().split('\n').map(row=>row.split(' '))):new Map() }
let routes=readRoutes()
const server=createServer(async(req,res)=>{
  try {
    if (dual) {
      const selected=activeSite()
      if (root!==selected) { root=selected; routes=readRoutes() }
    }
    const url=new URL(req.url,'http://127.0.0.1:'+port)
    let path=decodeURIComponent(url.pathname)
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    if (dual && (path==='/api' || path.startsWith('/api/'))) {
      const init={method:req.method,headers:req.headers}
      if (!['GET','HEAD'].includes(req.method)) Object.assign(init,{body:req,duplex:'half'})
      const response=await api({request:new Request(url,init),env:{}})
      res.writeHead(response.status,Object.fromEntries(response.headers))
      return res.end(Buffer.from(await response.arrayBuffer()))
    }
    if (!['HEAD','GET'].includes(req.method)) return res.writeHead(405).end()
    if (dual && ['/fracture-files','/after-the-bell'].includes(path))
      return res.writeHead(308,{location:path+'/'+url.search}).end()
    path=routes.get(path) ?? path
    if (path.endsWith('/')) path+='index.html'
    const missing=()=>res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Not found')
    if (!/^\/[a-zA-Z0-9_./@-]+$/.test(path) || path.includes('..') || path.startsWith('//')) return missing()
    const file=root+path
    const stat=statSync(file,{throwIfNoEntry:false})
    if (!stat?.isFile()) return missing()
    const type=mime[extname(path)] || 'application/octet-stream'
    res.setHeader('Content-Type',type)
    if (/\.[0-9a-f]{16}\.webp$/.test(path)) res.setHeader('Cache-Control','public, max-age=31536000, immutable')
    else if (path.endsWith('/sunset.webp')) res.setHeader('Cache-Control','public, max-age=3600')
    else if (type==='audio/mpeg') res.setHeader('Cache-Control','private, max-age=300')
    res.setHeader('Accept-Ranges','bytes')
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
    let start=0,end=stat.size-1
    if (range) {
      start=Number(range[1])
      if (range[2]) end=Math.min(end,Number(range[2]))
      if (start>end) return res.writeHead(416).end()
      res.statusCode=206
      res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+stat.size)
    }
    res.setHeader('Content-Length',end-start+1)
    if (req.method==='HEAD') return res.end()
    createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res)
  } catch (e) {
    console.error(e.message)
    res.writeHead(400).end()
  }
})
server.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/',root))