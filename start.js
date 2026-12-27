const root = document.getElementById('root')
function recover() {
  const retry=document.createElement('a')
  retry.href='./'
  retry.textContent='重新打开'
  root.style.cssText='padding:12vh 8vw;background:#faf5e9;color:#17253a;min-height:100vh'
  root.replaceChildren('未能打开相册，请检查游戏文件和本地连接。',retry)
}
window.addEventListener('error',recover,{once:true})
window.addEventListener('unhandledrejection',recover,{once:true})
import('./engine/app.js').then(({boot})=>boot(root)).catch(recover)