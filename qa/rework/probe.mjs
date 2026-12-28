import assert from 'node:assert/strict'

// Use during real reading before advancing. Do not force finish animations,
// grant new answers, edit browser storage or reference legacy sprite URLs.
export async function assertFrame(page,frame,{settle=false}={}) {
  assert.ok(frame.shot && Array.isArray(frame.actors),'需要新版构建的镜头和人物')
  if(frame.shot.introPath)await page.locator('.action-frame').waitFor({state:'detached'})
  const state = await page.evaluate(async ({settle,id})=>{
    const current=()=>[...document.querySelectorAll('.ensemble img.actor:not(.leaving)')]
    const bg=document.querySelector('.cinema img.backdrop')
    if (!bg || bg.dataset.asset!==id) return {asset:bg?.dataset.asset}
    if (settle) {
      const images=[bg,...current()]
      await Promise.all(images.map(img=>img.decode()))
      const animations=[...document.querySelectorAll('.cinema,.ensemble,.veil')]
        .flatMap(node=>node.getAnimations({subtree:true}))
        .filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime))
      await Promise.allSettled(animations.map(a=>a.finished))
    }
    function visible(node) {
      const r=node.getBoundingClientRect()
      return node.naturalWidth>0 && r.right>0 && r.bottom>0 && r.left<innerWidth && r.top<innerHeight &&
        r.width>0 && r.height>0 && node.checkVisibility({opacityProperty:true,visibilityProperty:true})
    }
    const actors=current()
    return {
      asset:bg.dataset.asset,scene:document.querySelector('.play')?.dataset.scene,
      mode:document.querySelector('.cinema').dataset.mode,path:bg.getAttribute('src'),
      visible:[bg,...actors].every(visible),
      actors:actors.map(n=>({id:n.dataset.id,mood:n.dataset.mood,outfit:n.dataset.outfit,pos:n.dataset.pos,
        src:n.getAttribute('src'),focus:n.classList.contains('focused')})),
      chat:!!document.querySelector('.dialogue.chat .line'),
    }
  },{settle,id:String(frame.id)})
  assert.equal(state.asset,String(frame.id))
  assert.equal(state.scene,frame.scene)
  assert.equal(state.mode,frame.shot.mode)
  assert.equal(state.path,frame.path)
  const focus=frame.actors.find(a=>a.focus || a.id===frame.shot.focus)?.id
  const byId=(a,b)=>a.id.localeCompare(b.id)
  const expected=frame.actors.map(({id,mood,outfit,pos,src})=>({id,mood,outfit,pos,src,focus:id===focus}))
  assert.deepEqual(state.actors.sort(byId),expected.sort(byId),frame.id)
  if(settle)assert.ok(state.visible,'画面未解码、不可见或在视口外 '+frame.id)
  return state
}
