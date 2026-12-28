export function inspect(frame) {
  const faults=[]
  const box=el=>el.getBoundingClientRect()
  const caption=box(document.querySelector('.caption'))
  const header=box(document.querySelector('.play header'))
  const bg=document.querySelector('.backdrop')
  const nodes=[...document.querySelectorAll('.ensemble img.actor')]
  if(nodes.length!==frame.actors.length)faults.push('cast count')
  if(bg.getAttribute('src')!==frame.path || !bg.naturalWidth)faults.push('background')
  for(const el of document.querySelectorAll('.play button:not(.advance),.line,.speaker,.caption,.chapter,.chat .previous')){
    const r=box(el)
    if(r.x<-1||r.y<-1||r.right>innerWidth+1||r.bottom>innerHeight+1||el.scrollWidth>el.clientWidth+1&&el.clientWidth)faults.push('overflow '+(el.dataset.action||el.className))
    if(el.matches('button')&&!el.disabled&&!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))faults.push('obscured '+el.dataset.action)
  }
  if((['cg','insert'].includes(frame.shot.mode)||frame.shot.mode==='chat'&&frame.shot.bg.startsWith('event/')) && (getComputedStyle(bg).objectFit!=='contain'||box(bg).bottom>caption.top+1||box(bg).top<header.bottom-1))faults.push('cropped CG')
  const occupied=new Uint8Array(innerHeight*innerWidth)
  const cast=nodes.map(node=>{
    const {id,pos,mood,outfit}=node.dataset
    const expected=frame.actors.find(a=>a.id===id)
    if(!expected||expected.pos!==pos||expected.mood!==mood||expected.outfit!==outfit||
      node.getAttribute('src')!==expected.src||expected.focus!==node.classList.contains('focused'))faults.push('cast mismatch '+id)
    const r=box(node)
    const crop=getComputedStyle(node).getPropertyValue('object-view-box')
    const bust=crop.startsWith('inset(')
    if(bust&&(!['ly','gm'].includes(id)||!crop.includes('31%')))faults.push('unexpected actor framing '+id)
    const sourceHeight=node.naturalHeight*(bust ? .69 : 1)
    const scale=Math.min(r.width/node.naturalWidth,r.height/sourceHeight)
    const w=node.naturalWidth*scale,h=sourceHeight*scale
    const x=Math.round(r.x+(r.width-w)/2),y=Math.round(r.bottom-h)
    const canvas=document.createElement('canvas')
    canvas.width=Math.ceil(w);canvas.height=Math.ceil(h)
    const ctx=canvas.getContext('2d')
    ctx.drawImage(node,0,0,node.naturalWidth,sourceHeight,0,0,w,h)
    const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data
    let visible=0,overlap=0,cropped=0,top=innerHeight,bottom=0,left=innerWidth,right=0
    for(let i=0;i<rgba.length;i+=4) {
      if(rgba[i+3]<160)continue
      const px=x+i/4%canvas.width,py=y+Math.floor(i/4/canvas.width)
      visible++
      if(px<0||px>=innerWidth||py<header.bottom-1||py>=caption.top+1){cropped++;continue}
      const k=py*innerWidth+px
      if(occupied[k]) overlap++
      occupied[k]=1
      top=Math.min(top,py);bottom=Math.max(bottom,py);left=Math.min(left,px);right=Math.max(right,px)
    }
    if(!visible||overlap||cropped)faults.push(id+' overlap='+overlap+' cropped='+cropped)
    return {id,pos,mood,outfit,visible,overlap,cropped,left,right,top,bottom}
  })
  return {cast,faults,caption:caption.top,mode:frame.shot.mode,bg:frame.shot.bg}
}
