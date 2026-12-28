// Mask is hand-selected per illustration. Only the white panels of tracksuits
// participate. The original two-step cel shadows retain a cooler, darker tone.
export function grade(rgb,mask,lift,warm) {
 const clamp=v=>Math.max(0,Math.min(1,v))
 for(let i=0;i<mask.length;i++){
   if(!mask[i])continue
   const k=i*3, r=rgb[k],g=rgb[k+1],b=rgb[k+2]
   const y=.2126*r+.7152*g+.0722*b
   const strength=clamp((g-86)/45)*clamp((248-g)/30)*clamp((b-g+(warm?8:0))/(warm?7:4))
   const tone=y+lift*clamp((y-90)/76)*clamp((252-y)/55)
   const light=clamp((tone-165)/54)
   const warmth=clamp((r-g)/22)
   const rr=tone-4+light*6+warmth*(warm?10:4)
   const gg=tone-(warm?3:1)*warmth
   const bb=tone+15-light*12-warmth*(warm?10:6)
   for(let c=0;c<3;c++){
     const value=c===0?rr:c===1?gg:bb
     rgb[k+c]=Math.round(Math.min(254,rgb[k+c]+(value-rgb[k+c])*strength))
   }
 }
 return rgb
}
