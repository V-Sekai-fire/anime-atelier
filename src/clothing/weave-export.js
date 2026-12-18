// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {DataTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,SRGBColorSpace,MathUtils} from 'three'

// Portable approximation of clothPattern from shader-glsl. Preserve physical
// thread spacing in the material's metre UVs without baking camera lighting.
function thread(kind,x,y){
  const {cos,sin}=Math
  if(kind==='rib')return .64*cos(x)+.36*sin(x*2)
  if(kind==='denim')return sin(x-.5*y)
  if(kind==='satin')return .8*sin(y)+.2*cos(.25*x)
  if(['jersey','hosiery','silk'].includes(kind)){
    const arch=.19+.61*cos(x)
    return .53*cos(y+arch)+.31*sin(x)*sin(y-arch)+.16*cos(2*x)
  }
  return .58*cos(x)*cos(y)+.24*sin(y)
}

function bake(kind,u,source,size){
  const color=new Uint8Array(size*size*4),normal=new Uint8Array(color.length)
  const wool=kind==='wool',contrast=u.g_weaveContrast.value,relief=u.g_weaveNormalStrength.value
  for(let y=0,k=0;y<size;y++)for(let x=0;x<size;x++,k+=4){
    let value,dx,dy
    if(source){
      // The studio tiles encode tangent slopes in RG, yarn height in B
      // and mottled dye in A. Convert them to glTF base and normal maps.
      const tile=source.image.data
      value=wool?1.59*(tile[k+2]/255-.725):2.64*(tile[k+2]/255-.5)+2.23*(tile[k+3]/255-.5)
      const factor=(wool?2.24:.86)*relief
      dx=(tile[k]/255-.5)*factor
      dy=(tile[k+1]/255-.5)*factor
    }else{
      const a=(x+.5)*Math.PI/8,b=(y+.5)*Math.PI/8
      value=thread(kind,a,b)
      dx=value*.136*relief
      dy=thread(kind,a+.23*2*Math.PI,b+.36*2*Math.PI)*.136*relief
    }
    const length=Math.hypot(dx,dy,1)
    normal[k]=Math.round(127.5*(1+dx/length))
    normal[k+1]=Math.round(127.5*(1+dy/length))
    normal[k+2]=Math.round(127.5*(1+1/length))
    const dye=MathUtils.clamp(1+value*contrast,0,1)
    color[k]=color[k+1]=color[k+2]=Math.round(255*(dye<.0031308?12.92*dye:1.055*dye**(1/2.4)-.055))
    color[k+3]=normal[k+3]=255
  }
  return {color,normal}
}

export function weaveMaps(kind,u,defines,tiles,maps){
  const wool=u.g_woolLoops.value,source=wool||u.g_twill.value
  const size=source?.image.width||128,tiling=u.g_weaveTiling.value
  const key=[kind,source?.uuid,u.g_weaveContrast.value,u.g_weaveNormalStrength.value].join('/')
  if(!tiles.has(key))tiles.set(key,bake(kind,u,source,size))
  const {color,normal}=tiles.get(key)
  const [x,y]=wool?[1000/(12*u.g_woolRepeat.value),1000/(96*u.g_woolCourse.value)]:
    defines.CLOTH_TWILL?[2,2.4]:defines.CLOTH_INTERLOCK?[1.7,4.4]:source?[1.84,1.52]:[50/8,61/8]
  function map(data){
    const texture=new DataTexture(data,size,size)
    texture.name=kind+(data===color?' weave':' relief')
    if(data===color)texture.colorSpace=SRGBColorSpace
    texture.wrapS=texture.wrapT=RepeatWrapping
    texture.minFilter=LinearMipmapLinearFilter
    texture.magFilter=LinearFilter
    texture.generateMipmaps=true
    texture.repeat.set(x*tiling,y*tiling)
    texture.rotation=-MathUtils.degToRad(u.g_rotation.value)
    texture.needsUpdate=true
    maps.add(texture)
    return texture
  }
  return {color:()=>map(color),normal:()=>map(normal)}
}
