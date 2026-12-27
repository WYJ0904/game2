import {chromium} from 'playwright'
import {writeFileSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const dir=resolve(process.argv[2])
const all=JSON.parse(readFileSync(dir+'/report.json')).shots
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
try {
 for(const [w,cols,px] of [[1366,4,330],[360,9,151],[800,4,330]]) {
  const images=all.filter(s=>s.file.endsWith('-'+w+'.jpg'))
  const html='<!doctype html><meta charset="utf-8"><title>《下课见》 '+w+'</title><style>body{display:grid;grid-template-columns:repeat('+cols+',1fr);margin:0;background:#101822;color:white;gap:2px;font:12px sans-serif} img{width:100%;display:block}a{color:inherit;text-decoration:none}</style>'+images.map(s=>'<a href="'+s.file+'"><img src="'+s.file+'">'+s.file.split('-'+w+'.jpg')[0]+'</a>').join('')
  const file=dir+'/review-'+w+'.html'
  writeFileSync(file,html)
  const page=await browser.newPage({viewport:{width:cols*(px+2),height:800}})
  await page.goto(pathToFileURL(file).href)
  await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())))
  const row=await page.locator('a').first().evaluate(a=>a.getBoundingClientRect().height+2)
  for(let i=0;i<Math.ceil(images.length/cols);i+=4) {
    await page.screenshot({path:dir+'/sheet-'+w+'-'+i+'.jpg',type:'jpeg',quality:88,clip:{x:0,y:Math.floor(i*row),width:cols*(px+2),height:Math.floor(row*4)},fullPage:true})
  }
  await page.close()
 }
} finally {await browser.close()}