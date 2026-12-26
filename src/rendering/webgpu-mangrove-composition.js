import {Fn,clamp,dFdx,dFdy,fwidth,max,mix,smoothstep,vec2,vec3,vec4,positionWorld,viewportCoordinate} from 'three/tsl';
import {desertMaterialNoise} from './webgpu-desert-toon.js';

// Pixel row zero of the packed map represents the minimum world Z, as in the
// WebGL readback. The outside texels repeat the same world recipe at the gutter.
export const mangroveComposition=Fn(([mossArh,soilArh,groundMask,shoreMap,minXZ,seed,scale])=>{
 const p=minXZ.add(viewportCoordinate.xy.sub(1).div(512).mul(48)).toVar();
 const ctxUV=p.sub(minXZ).div(1.5).add(1.5).div(35);
 const sampled=node=>node.context({getUV:()=>ctxUV});
 return composition(p,seed,scale,mossArh,soilArh,sampled(groundMask),sampled(shoreMap).r.mul(8));
});

// The approved distant substrate has no resident chunk mask or baked target.
export const farMangroveComposition=Fn(([mossArh,soilArh,seed,scale])=>
 composition(positionWorld.xz,seed,scale,mossArh,soilArh,vec4(.8,.5,.65,0),null));

function composition(p,seed,scale,mossArh,soilArh,ctx,shoreDistance){
 const uv=vec2(p.x.mul(.8).add(p.y.mul(.6)),p.y.mul(.8).sub(p.x.mul(.6))).mul(scale).add(seed).toVar();
 const dx=dFdx(uv).toVar(),dy=dFdy(uv).toVar(),rotate=v=>vec2(v.y.negate(),v.x).mul(.57);
 const uv2=rotate(uv).add(vec2(.371,.619));
 const primary=mossArh.sample(uv).grad(dx.mul(1.35),dy.mul(1.35)).rgb.toVar();
 const secondary=mossArh.sample(uv2).grad(rotate(dx).mul(1.35),rotate(dy).mul(1.35)).rgb.toVar();
 const variation=desertMaterialNoise(vec3(p.x.mul(.18),6.3,p.y.mul(.18)));
 const h=primary.b.sub(secondary.b).add(variation.sub(.5).mul(.8)).toVar();
 const width=max(.055,fwidth(h).mul(1.2));
 const mossMix=smoothstep(width.negate(),width,h).toVar();
 const moss=mix(secondary,primary,mossMix).toVar();
 const noise=desertMaterialNoise(vec3(p.x.mul(.12),3.7,p.y.mul(.12))).toVar();
 const soil=soilArh.sample(uv).grad(dx,dy).rgb.toVar();
 const density=ctx.g.mul(.64).add(ctx.r.mul(.18)).add(noise.mul(.18)).sub(ctx.a.mul(.10));
 let cover=mix(.38,.98,smoothstep(.30,.50,density));
 if(shoreDistance){
  const bank=smoothstep(.2,3.2,shoreDistance).oneMinus().mul(smoothstep(.20,.75,noise));
  cover=mix(cover,.18,bank.mul(.85));
 }
 const hd=clamp(moss.b.sub(186/255).div(69/255),-.5,.5).sub(clamp(soil.b.sub(39/255).div(123/255),-.5,.5)).add(cover.mul(2).sub(1).mul(1.4)).toVar();
 const tw=max(.10,fwidth(hd).mul(1.5)),weight=smoothstep(tw.negate(),tw,hd).toVar();
 return vec4(mossMix,weight,mix(mix(.65,1,soil.r),mix(.45,1,moss.r),weight),mix(clamp(soil.g,.78,.96),clamp(moss.g,.5,.99),weight));
}
