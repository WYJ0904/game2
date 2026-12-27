import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const target=process.argv[2]
if (!/^out\/site-\d+$/.test(target)) throw Error('请指定 out/site-数字 格式的本地快照')
for(const path of ['index.html','fracture-files/index.html','after-the-bell/index.html','404.html','_redirects','assets/hero-opening.webp']) {
  if(!existsSync(join(target,path))) throw Error('不完整的快照 '+path)
}
if(!['sunset.webp','sunset.png'].some(file=>existsSync(join(target,file)))) throw Error('缺少封面')
if(readFileSync(join(target,'_redirects'),'utf8').includes('/*')) throw Error('禁止全站回退')
const current=readFileSync('out/active.txt','utf8').trim()
writeFileSync('out/rollback.tmp',target)
renameSync('out/rollback.tmp','out/active.txt')
console.log(current+' -> '+target)