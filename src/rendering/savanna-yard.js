import {footprintDistance} from '../world/footprints.js';
import {hashCell,noise} from '../world/terrain.js';

const clamp = x => Math.max(0, Math.min(1, x));
function ease(lo, hi, x) {
  const t = clamp((x-lo)/(hi-lo));
  return t*t*(3-2*t);
}

// Select three open approaches from gaps in the actual ring of houses.
// This is paint around the original settlement, never a navigation edge.
function approaches(buildings, x, z) {
  const bearings = buildings.filter(b => b.kind !== 'Zona común')
    .map(b => Math.atan2(b.z-z, b.x-x)).sort((a,b) => a-b);
  const gaps = bearings.map((a,i) => {
    const arc = (bearings[i+1] ?? bearings[0]+Math.PI*2)-a;
    return {arc, angle:a+arc*.5};
  });
  return gaps.sort((a,b) => b.arc-a.arc).slice(0,3)
    .map(({angle}) => [Math.cos(angle),Math.sin(angle)]);
}

export function paintYard(village, seed, {density=.87, accents=12, scaleFactor=1, riverBanks=false}={}) {
  if (!village?.buildings?.length) return null;
  const {buildings} = village;
  // Riverside buildings extend downstream from the village origin.
  const center=key=>buildings.reduce((n,b)=>n+b[key],0)/buildings.length;
  const x=riverBanks?center('x'):village.x, z=riverBanks?center('z'):village.z;
  const paths = riverBanks?[]:approaches(buildings,x,z);
  const a=Math.atan2(z-village.z,x-village.x), c=Math.cos(a), s=Math.sin(a);
  const bank=riverBanks?buildings.reduce((n,b)=>n+Math.abs((b.x-x)*s-(b.z-z)*c),0)/buildings.length-2.15:0;
  const size = 256, span = 80, step = span/size;
  const pixels = new Uint8Array(size*size*4);
  // R worn soil, G contact occlusion, B meadow variation, A local blend.
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const dx=(i+.5)*step-span/2, dz=(j+.5)*step-span/2;
    const r = Math.sqrt(dx*dx+dz*dz);
    if (r>=39) continue;
    const px=x+dx, pz=z+dz;
    const low=noise(px*.14,pz*.14,seed^179), mid=noise(px*.43,pz*.43,seed^503);
    const fine=noise(px*1.14,pz*1.14,seed^772);
    const pasture=low*.46+mid*.37+fine*.17;
    const edge=(mid-.5)*1.3+(fine-.5)*.81;
    let wear=riverBanks
      ? 1-ease(.35,1.52,Math.abs(Math.abs(dx*s-dz*c)+edge*.6+low-.5-bank))
      : 1-ease(5.5,10,r+edge+(low-.5)*3);
    for(const [u,v] of paths){
      const along=dx*u+dz*v;
      if(along<3)continue;
      const bend=Math.sin(along*.33+u*5)*.96+Math.sin(along*.12)*1.55;
      const width=1.55-.58*ease(9,32,along);
      const sideways=Math.abs(dx*v-dz*u+bend+(low-.5)*1.2);
      wear=Math.max(wear,(1-ease(width*.45,width+1.15,sideways+edge*.54))*(1-ease(23,39,along)));
    }
    const k=(j*size+i)*4;
    pixels[k]=255*clamp(wear*(.88+fine*.12));
    pixels[k+2]=255*pasture;
    pixels[k+3]=255*(1-ease(28,39,r+(low-.5)*3));
  }
  // Raster only the local box around each foundation. Keep foot traffic
  // leading inward and softer, darker margins along the outside walls.
  for(const b of buildings) {
    const reach=(b.radius??3)+2.7;
    const bx=b.x-x,bz=b.z-z;
    for(let j=Math.max(0,Math.floor((bz-reach)/step+size/2));j<Math.min(size,(bz+reach)/step+size/2);j++){
      for(let i=Math.max(0,Math.floor((bx-reach)/step+size/2));i<Math.min(size,(bx+reach)/step+size/2);i++){
        const dx=(i+.5)*step-span/2-bx,dz=(j+.5)*step-span/2-bz;
        const d=b.footprint?.length ? footprintDistance(b.footprint,b.x+dx,b.z+dz) : Math.max(0,Math.sqrt(dx*dx+dz*dz)-b.radius);
        if(d>2.7)continue;
        const k=(j*size+i)*4;
        const inward=clamp(-(dx*bx+dz*bz)*.05);
        pixels[k]=Math.max(pixels[k],(1-ease(.45,1.65+inward,d))*(168+70*inward));
        pixels[k+1]=Math.max(pixels[k+1],255*Math.exp(-d*1.8));
      }
    }
  }
  // Share the painted seed bed between the ground and the instance batches.
  // Stamp contact before the first upload. No camera-driven texture updates.
  const beds=new Map();
  for(let i=Math.floor((x-span/2)/.6);i<(x+span/2)/.6;i++){
    for(let j=Math.floor((z-span/2)/.6);j<(z+span/2)/.6;j++){
      const bits=hashCell(seed,i,j,779);
      const px=(i+.08+.84*(bits&255)/255)*.6,pz=(j+.08+.84*((bits>>>8)&255)/255)*.6;
      const u=Math.floor(((px-x)/span+.5)*size),v=Math.floor(((pz-z)/span+.5)*size);
      if(u<1||u>=size-1||v<1||v>=size-1)continue;
      const k=(v*size+u)*4;
      if(pixels[k]>94||pixels[k+1]>55||pixels[k+3]<8)continue;
      const green=pixels[k+2]/255,lush=clamp((green-.28)*3.25);
      // Along the two banks the rendered water sheet extends under
      // dry land. Concentrate clusters on the water side of each trail.
      const shore=riverBanks&&Math.abs((px-x)*s-(pz-z)*c)<bank;
      if((bits>>>24)>lush*pixels[k+3]*(shore ? .69 : density))continue;
      const scatter=((bits>>>16)&255)/255;
      const scale=(.39+.74*scatter+.34*lush)*(1-pixels[k]/230);
      const cx=Math.floor((px+24)/48),cz=Math.floor((pz+24)/48);
      const key=cx+','+cz;
      if(!beds.has(key))beds.set(key,[]);
      const extra=hashCell(seed,i,j,784);
      const accent=(extra&255)<(shore?73:accents);
      beds.get(key).push({px,pz,scale:scale*scaleFactor,angle:(extra>>>16)*.000095874,straw:clamp(1.54-green*1.94+scatter*.27),accent});
    }
  }
  for(const rows of beds.values())for(const row of rows){
    const u=Math.floor(((row.px-x)/span+.5)*size),v=Math.floor(((row.pz-z)/span+.5)*size);
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const k=((v+j)*size+u+i)*4+1;
      pixels[k]=Math.max(pixels[k],(row.accent?196:112)*Math.min(1,row.scale)/(1+(row.accent?.88:2.7)*(i*i+j*j)));
    }
  }
  return {x,z,span,size,pixels,beds,riverBanks};
}
