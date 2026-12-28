import sharp from 'sharp'
import assert from 'node:assert/strict'

// Inside the white print border, clockwise from the upper-left, in desk pixels.
// The fractions cover the old ink edge but leave the original paper and shadows.
export const corners=[[309,150],[1364,148],[1379,742],[295,743]]
export const groupSource='performance/retake/final/group-G4.png'
export const deskSource='art-source/graduation/reality.png'

// Unit square -> paper quadrilateral. Solve the inverse at the pixel being sampled.
function inverse([[x0,y0],[x1,y1],[x2,y2],[x3,y3]]) {
  const a=x1-x2,b=x3-x2,c=x0-x1+x2-x3
  const d=y1-y2,e=y3-y2,f=y0-y1+y2-y3
  const g=(c*e-b*f)/(a*e-b*d), h=(a*f-c*d)/(a*e-b*d)
  return (x,y)=>{
    const A=x1-x0+g*(x1-x), B=x3-x0+h*(x3-x)
    const D=y1-y0+g*(y1-y), E=y3-y0+h*(y3-y)
    const det=A*E-B*D
    return [((x-x0)*E-(y-y0)*B)/det, (A*(y-y0)-D*(x-x0))/det]
  }
}

export const photoCoordinates=inverse(corners)
export async function composeDesk(source=deskSource,points=corners,print=groupSource) {
  const coordinates=inverse(points)
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
  const xMin=Math.min(...xs),xMax=Math.max(...xs),yMin=Math.min(...ys),yMax=Math.max(...ys)
  const read=path=>sharp(path).removeAlpha().raw().toBuffer({resolveWithObject:true})
  const [{data:desk,info},{data:photo,info:picture}]=await Promise.all([read(source),read(print)])
  if(source===deskSource)assert.deepEqual([info.width,info.height,info.channels],[1672,941,3])
  assert.ok(info.channels===3&&xMin>=0&&xMax<=info.width&&yMin>=0&&yMax<=info.height)
  assert.ok(picture.channels===3 && Math.abs(picture.width/picture.height-16/9)<.02)
  const w=info.width
  // Four subpixel samples avoid jagged lines along the slanted print edges.
  for(let y=yMin;y<yMax;y++)for(let x=xMin;x<xMax;x++){
    const p=(y*w+x)*3
    const sum=[0,0,0]
    for(const dy of [.25,.75])for(const dx of [.25,.75]){
      const [u,v]=coordinates(x+dx,y+dy)
      if(u<0 || v<0 || u>=1 || v>=1){
        for(let k=0;k<3;k++)sum[k]+=desk[p+k]
        continue
      }
      const sx=Math.max(0,Math.min(picture.width-1.001,u*picture.width-.5))
      const sy=Math.max(0,Math.min(picture.height-1.001,v*picture.height-.5))
      const left=Math.floor(sx),top=Math.floor(sy)
      const a=sx-left,b=sy-top
      const q=3*(top*picture.width+left)
      for(let k=0;k<3;k++){
        const j=q+k,t=j+3*picture.width
        sum[k]+=(1-b)*((1-a)*photo[j]+a*photo[j+3])+b*((1-a)*photo[t]+a*photo[t+3])
      }
    }
    for(let k=0;k<3;k++)desk[p+k]=Math.round(sum[k]/4)
  }
  return sharp(desk,{raw:info}).png().toBuffer()
}