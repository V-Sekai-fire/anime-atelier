// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Derive the Momentum studio maps from the MHR rest mesh, so the open
// character pack needs no third-party shading data.
//   node scripts/body/studio-maps.mjs <momentum.fmr> <output folder>
// momentum.skin: per render vertex, u8 curvature (×510, 1/cm) and u8 tissue
// thickness (×255/32, mm). momentum.ao: u8 visibility and u8 cavity.
// The output depends only on the input file.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {loadBody,defaults} from '../../src/body/index.js'

const [input,out]=process.argv.slice(2)
if(!input||!out){console.error('Usage: node scripts/body/studio-maps.mjs <momentum.fmr> <output folder>');process.exit(2)}
const body=await loadBody({bytes:readFileSync(input)})
const {restPositions}=body.evaluate({...defaults},'a')
const {indices,baseIndex}=body
const n=restPositions.length/3,welded=Math.max(...baseIndex)+1

// Welded positions and normals (seam copies share one surface point).
const P=new Float64Array(welded*3),count=new Uint16Array(welded)
for(let i=0;i<n;i++){const w=baseIndex[i];count[w]++;for(let c=0;c<3;c++)P[3*w+c]+=restPositions[3*i+c]}
for(let w=0;w<welded;w++)for(let c=0;c<3;c++)P[3*w+c]/=count[w]
const N=new Float64Array(welded*3),neighbours=Array.from({length:welded},()=>new Set())
for(let t=0;t<indices.length;t+=3){
  const [a,b,c]=[baseIndex[indices[t]],baseIndex[indices[t+1]],baseIndex[indices[t+2]]]
  const e1=[0,1,2].map(k=>P[3*b+k]-P[3*a+k]),e2=[0,1,2].map(k=>P[3*c+k]-P[3*a+k])
  const f=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]]
  for(const v of [a,b,c])for(let k=0;k<3;k++)N[3*v+k]+=f[k]
  neighbours[a].add(b);neighbours[a].add(c);neighbours[b].add(a);neighbours[b].add(c);neighbours[c].add(a);neighbours[c].add(b)
}
for(let w=0;w<welded;w++){const l=Math.hypot(N[3*w],N[3*w+1],N[3*w+2])||1;for(let k=0;k<3;k++)N[3*w+k]/=l}

// Mean curvature from the umbrella Laplacian: H ≈ 2 (L·n) / ē², signed so
// that convex skin is positive. Reported in 1/cm.
const H=new Float64Array(welded)
for(let w=0;w<welded;w++){
  const nb=[...neighbours[w]];if(!nb.length)continue
  let lx=0,ly=0,lz=0,e=0
  for(const v of nb){const dx=P[3*v]-P[3*w],dy=P[3*v+1]-P[3*w+1],dz=P[3*v+2]-P[3*w+2];lx+=dx;ly+=dy;lz+=dz;e+=dx*dx+dy*dy+dz*dz}
  lx/=nb.length;ly/=nb.length;lz/=nb.length;e/=nb.length
  H[w]=-2*(lx*N[3*w]+ly*N[3*w+1]+lz*N[3*w+2])/e/100
}

// Thickness: distance through the body to the nearest surface point that
// faces the other way, inside a narrow cone behind the vertex. Only the
// first 32 mm matter, so a 1 cm grid searched ±4 cells is exact for them.
const cell=.01,limit=.032,grid=new Map(),key=(x,y,z)=>x+','+y+','+z
for(let w=0;w<welded;w++){const k=key(Math.floor(P[3*w]/cell),Math.floor(P[3*w+1]/cell),Math.floor(P[3*w+2]/cell));(grid.get(k)??grid.set(k,[]).get(k)).push(w)}
const T=new Float64Array(welded).fill(limit)
for(let w=0;w<welded;w++){
  const gx=Math.floor(P[3*w]/cell),gy=Math.floor(P[3*w+1]/cell),gz=Math.floor(P[3*w+2]/cell)
  let best=limit
  for(let x=gx-4;x<=gx+4;x++)for(let y=gy-4;y<=gy+4;y++)for(let z=gz-4;z<=gz+4;z++){
    for(const v of grid.get(key(x,y,z))??[]){
      if(N[3*w]*N[3*v]+N[3*w+1]*N[3*v+1]+N[3*w+2]*N[3*v+2]>-.2)continue
      const dx=P[3*v]-P[3*w],dy=P[3*v+1]-P[3*w+1],dz=P[3*v+2]-P[3*w+2]
      const axial=-(dx*N[3*w]+dy*N[3*w+1]+dz*N[3*w+2])
      if(axial<=1e-4||axial>=best)continue
      const lateral=Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-axial*axial))
      if(lateral<.3*axial+.002)best=axial
    }
  }
  T[w]=best
}

const byte=v=>Math.max(0,Math.min(255,Math.round(v)))
const skin=new Uint8Array(n*2),ao=new Uint8Array(n*2)
for(let i=0;i<n;i++){
  const w=baseIndex[i]
  skin[2*i]=byte(Math.max(0,H[w])*510)
  skin[2*i+1]=byte(T[w]*1000*255/32)
  ao[2*i]=255
  ao[2*i+1]=byte(255*(1-Math.min(1,Math.max(0,-H[w])*1.5)))
}
mkdirSync(out,{recursive:true})
writeFileSync(join(out,'momentum.skin'),skin)
writeFileSync(join(out,'momentum.ao'),ao)
const q=a=>{const s=[...a].sort((x,y)=>x-y);return [.05,.5,.95].map(p=>+s[Math.floor(p*(s.length-1))].toFixed(3))}
console.log(JSON.stringify({vertices:n,welded,curvaturePerCm:q(H),thicknessMm:q([...T].map(t=>t*1000))}))
