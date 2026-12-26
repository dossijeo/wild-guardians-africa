import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {createFarTransitionDraw} from './webgpu-far-transition.js';
import {Fn,atan,attribute,cameraPosition,clamp,cos,float,floor,fract,length,materialReference,max,mix,modelWorldMatrix,output,select,sRGBTransferEOTF,sRGBTransferOETF,sin,smoothstep,uniform,uv,varying,vec2,vec3,vec4} from 'three/tsl';
import {impostorHullShape} from '../../tools/experiments/impostor-hull.js';

import {HORIZON_CARD_MIN_SLOPE,HORIZON_CARD_MAX_SLOPE} from '../../tools/experiments/far-impostor-math.js';
import {applyGroundFog,writeGroundFogColor} from './webgpu-ground-fog.js';
import {farVegetationProfile} from './far-vegetation-profile.js';
import {treeAtlasAnchor} from '../../tools/experiments/far-tree-sampling.js';
import {treeTransitionWeight} from '../../tools/experiments/tree-transition-range.js';

export const mangroveLargeTreeBand=farVegetationProfile({biome:'mangrove',quality:'media'}).transitionHeight;

// Absolute coordinates match the approved ground scatter. One immutable stream
// feeds both halves of a pair, including their sorted translucent copies.
export function createFarAtlasCenters(metadata,trees){
 if(metadata?.packBiome!=='mangrove')return null;
 if(!Array.isArray(metadata.localBase)||metadata.localBase.length!==3||!metadata.localBase.every(Number.isFinite))throw TypeError('Invalid far atlas anchor');
 const data=new Float32Array(trees.length*4);
 for(const [i,t] of trees.entries()){
  const a=treeAtlasAnchor({...t,sx:t.sx??t.scale,sy:t.sy??t.scale,sz:t.sz??t.scale},metadata.localBase);
  data.set([a.x,a.y,a.z,treeTransitionWeight(t,metadata.impostorHeight,mangroveLargeTreeBand)],4*i);
 }
 return new THREE.InstancedBufferAttribute(data,4);
}
const modelCoverageGraphs=[new WeakMap(),new WeakMap()],impostorGraphs=[];
function atlasCoverage(start,end){
 const anchor=attribute('wgFarAtlas','vec4'),delta=cameraPosition.sub(anchor.xyz),distance=length(delta.xz);
 const slope=max(delta.y,0).div(max(distance,.001)),angular=smoothstep(HORIZON_CARD_MIN_SLOPE,HORIZON_CARD_MAX_SLOPE,slope).oneMinus();
 const band=smoothstep(mix(start,mangroveLargeTreeBand.start,anchor.w),mix(end,mangroveLargeTreeBand.end,anchor.w),distance);
 return varying(band.mul(angular).mul(attribute('wgFarReady','float')));
}
function farCoverage(start,end){const base=attribute('wgFarBase','vec3'),radius=attribute('wgFarRadius','float'),enabled=attribute('wgFarReady','float'),worldBase=modelWorldMatrix.mul(vec4(base,1)).xyz;return varying(smoothstep(start,end,max(length(cameraPosition.xz.sub(worldBase.xz)).sub(radius),0)).mul(enabled));}

// Configure a *candidate* 3D material, not an already visible material. Its
// instance geometry must carry the same coverage inputs and readiness as the far
// batch. Both batches must be admitted and swapped under one world revision.
export function configureWebGpuFarModelCoverage(material,{start=60,end=90,partial=false,atlasCentered=false}={}){
 if(!material?.isNodeMaterial||!Number.isFinite(material.alphaTest)||material.alphaTest<=0||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start)throw TypeError('Invalid far model coverage');
 const original=material.outputNode??output;
 const cache=modelCoverageGraphs[Number(atlasCentered)];let graph=cache.get(original);
 if(!graph){
  const range=materialReference('_wgFarRange','vec2'),weight=(atlasCentered?atlasCoverage:farCoverage)(range.x,range.y).oneMinus();
  graph={full:weight.greaterThanEqual(.999),part:weight.greaterThanEqual(.002).and(weight.lessThan(.999)),output:vec4(original.rgb,original.a.mul(weight))};
  cache.set(original,graph);
 }
 material._wgFarRange=new THREE.Vector2(start,end);
 const coverage=partial?graph.part:graph.full;
 material.maskNode=material.maskNode?material.maskNode.and(coverage):coverage;
 if(partial){material.outputNode=graph.output;material.transparent=true;material.depthWrite=false;material.side=THREE.FrontSide;material.forceSinglePass=true;}
 return material;
}

// The far atlas contains premultiplied linear colour encoded as sRGB: blend
// in linear space, then unpremultiply exactly once before the opaque draw.
// The owner must coordinate the complementary 3D coverage before publishing.
export function createWebGpuFarImpostor({metadata,day,night,trees,exterior=false,radii=null,centers=null,fogColor=null,start=60,end=90}={}){
 if(!metadata||metadata.views!==8||metadata.rotationViews!==8||metadata.viewResolution!==128||metadata.atlasWidth!==1024||metadata.atlasHeight!==1024||metadata.prelitAlphaEncoding!=='srgb-encoded-linear-premultiplied'||![metadata.impostorWidth,metadata.impostorHeight,metadata.baseV,start,end].every(Number.isFinite)||metadata.impostorWidth<=0||metadata.impostorHeight<=0||start<0||end<=start||!day?.isTexture||!night?.isTexture||!Array.isArray(trees)||trees.some(t=>typeof t?.id!=='string'||!t.id||![t.x,t.y,t.z,t.yaw,t.sx??t.scale,t.sy??t.scale,t.sz??t.scale].every(Number.isFinite)||Math.min(t.sx??t.scale,t.sy??t.scale,t.sz??t.scale)<=0)||new Set(trees.map(t=>t.id)).size!==trees.length||trees.some(t=>!Number.isFinite(Math.fround(metadata.impostorWidth*.5*Math.max(t.sx??t.scale,t.sz??t.scale))))||radii!==null&&(!Array.isArray(radii)||radii.length!==trees.length||radii.some((radius,i)=>!Number.isFinite(radius)||radius<Math.fround(metadata.impostorWidth*.5*Math.max(trees[i].sx??trees[i].scale,trees[i].sz??trees[i].scale)))))throw TypeError('Invalid WebGPU far impostor');
 const localBase=metadata.localBase??[0,0,0];
 if(!Array.isArray(localBase)||localBase.length!==3||!localBase.every(Number.isFinite))throw TypeError('Invalid far atlas anchor');
 for(const atlas of [day,night])if(atlas.colorSpace!==THREE.SRGBColorSpace||atlas.premultiplyAlpha){atlas.colorSpace=THREE.SRGBColorSpace;atlas.premultiplyAlpha=false;atlas.needsUpdate=true;}
 const hull=metadata.impostorHull?impostorHullShape(metadata.impostorHull).shape:new THREE.PlaneGeometry(1,1),geometry=new THREE.InstancedBufferGeometry();
 geometry.index=hull.index;for(const [name,value] of Object.entries(hull.attributes))geometry.setAttribute(name,value);geometry.setDrawRange(hull.drawRange.start,hull.drawRange.count);geometry.instanceCount=trees.length;
 const bases=new Float32Array(trees.length*3),scales=new Float32Array(trees.length*3),yaws=new Float32Array(trees.length),farRadii=new Float32Array(trees.length),ready=new Float32Array(trees.length).fill(1),ids=new Map();
 for(let i=0;i<trees.length;i++){const t=trees[i];ids.set(t.id,i);bases.set([t.x,t.y,t.z],i*3);scales.set([t.sx??t.scale,t.sy??t.scale,t.sz??t.scale],i*3);yaws[i]=t.yaw;farRadii[i]=radii?.[i]??metadata.impostorWidth*.5*Math.max(t.sx??t.scale,t.sz??t.scale);}
 geometry.setAttribute('wgFarBase',new THREE.InstancedBufferAttribute(bases,3));geometry.setAttribute('wgFarRadius',new THREE.InstancedBufferAttribute(farRadii,1));geometry.setAttribute('wgFarScale',new THREE.InstancedBufferAttribute(scales,3));geometry.setAttribute('wgFarYaw',new THREE.InstancedBufferAttribute(yaws,1));geometry.setAttribute('wgFarReady',new THREE.InstancedBufferAttribute(ready,1));
 if(!exterior)centers??=createFarAtlasCenters(metadata,trees);
 if(centers)geometry.setAttribute('wgFarAtlas',centers);
 const phase=uniform(0),graph=impostorGraph(!!centers,exterior),material=new MeshBasicNodeMaterial({side:THREE.DoubleSide,alphaTest:.35,toneMapped:false});Object.assign(material,{_wgFarPhase:phase,_wgFarAnchor:new THREE.Vector3(...localBase),_wgFarSize:new THREE.Vector3(metadata.impostorWidth,metadata.impostorHeight,metadata.baseV),_wgFarRange:new THREE.Vector2(start,end),_wgFarDay:day,_wgFarNight:night,positionNode:graph.position,colorNode:graph.color,maskNode:graph.full});
 material._wgFarFog=fogColor??writeGroundFogColor(new THREE.Color(),0);
 if(exterior){
  // Outside the published 3D footprint there is no model to cross-fade.
  const mesh=new THREE.Mesh(geometry,material);
  mesh.frustumCulled=false;mesh.raycast=()=>{};mesh.name='regional-trees';
  return {mesh,setNight(value){phase.value=value;},dispose(){geometry.dispose();material.dispose();}};
 }
 // Only intermediate weights enter the sorted transparent pass.
 const fadeMaterial=new MeshBasicNodeMaterial({side:THREE.FrontSide,transparent:true,depthWrite:false,alphaTest:.35,toneMapped:false,forceSinglePass:true});
 Object.assign(fadeMaterial,{_wgFarPhase:phase,_wgFarAnchor:material._wgFarAnchor,_wgFarSize:material._wgFarSize,_wgFarRange:material._wgFarRange,_wgFarDay:day,_wgFarNight:night,positionNode:graph.position,colorNode:graph.color,maskNode:graph.part,outputNode:graph.partColor});
 fadeMaterial._wgFarFog=material._wgFarFog;
 const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;mesh.castShadow=false;mesh.visible=false;let closed=false;
 const transition=createFarTransitionDraw(mesh,fadeMaterial,trees.length);
 return {mesh,fade:transition.mesh,writeTransition:transition.write,phase,setNight(value){if(closed||!Number.isFinite(value)||value<0||value>1)throw TypeError('Invalid impostor night');if(!fogColor&&phase.value!==value)writeGroundFogColor(material._wgFarFog,value);phase.value=value;},setEnabled(id,value){if(closed||typeof value!=='boolean')throw TypeError('Invalid impostor visibility');const i=ids.get(id);if(i===undefined)return false;const attr=geometry.getAttribute('wgFarReady');if(attr.getX(i)===(value?1:0))return false;attr.setX(i,value?1:0);attr.addUpdateRange(i,1);attr.needsUpdate=true;return true;},dispose(){if(closed)return;closed=true;mesh.removeFromParent();geometry.dispose();material.dispose();transition.dispose();}};
}

// Atlas, dimensions, night phase and distance are data, not graph identity.
function impostorGraph(atlasCentered,exterior){const key=exterior?2:Number(atlasCentered);if(impostorGraphs[key])return impostorGraphs[key];
 const phase=materialReference('_wgFarPhase.value','float'),size=materialReference('_wgFarSize','vec3'),range=materialReference('_wgFarRange','vec2'),day='_wgFarDay',night='_wgFarNight',base=attribute('wgFarBase','vec3'),scale=attribute('wgFarScale','vec3'),yaw=attribute('wgFarYaw','float');
 // Frame the rendered quad on the transformed base of the baked source bounds.
 const offset=materialReference('_wgFarAnchor','vec3').mul(scale),c=cos(yaw),s=sin(yaw);
 const anchor=base.add(vec3(offset.x.mul(c).add(offset.z.mul(s)),offset.y,offset.z.mul(c).sub(offset.x.mul(s))));
 const worldBase=modelWorldMatrix.mul(vec4(anchor,1)).xyz,delta=cameraPosition.xz.sub(worldBase.xz),distance=length(delta),direction=select(distance.greaterThan(.0001),delta.div(max(distance,.0001)),vec2(0,1)),right=vec3(direction.y,0,direction.x.negate()),relative=atan(direction.x,direction.y).sub(yaw),projected=vec2(cos(relative).mul(scale.x),sin(relative).mul(scale.z)),width=length(projected),cell=uv(),local=anchor.add(right.mul(cell.x.sub(.5)).mul(size.x).mul(width)).add(vec3(0,cell.y.sub(size.z).mul(size.y).mul(scale.y),0));
 const angle=atan(projected.y,projected.x).add(2*Math.PI).mod(2*Math.PI),view=varying(angle.mul(8/(2*Math.PI))),rotation=varying(yaw.add(2*Math.PI).mod(2*Math.PI).mul(8/(2*Math.PI))),coverage=(atlasCentered?atlasCoverage:farCoverage)(range.x,range.y);
 const coordinate=clamp(cell,vec2(.5/128),vec2(127.5/128));
 const sample=(atlas,column,row)=>materialReference(atlas,'texture').context({getUV:()=>vec2(column.mod(8).add(coordinate.x).div(8),float(7).sub(row.mod(8)).add(coordinate.y).div(8))});
 const at=(atlas,row)=>mix(sample(atlas,floor(view),row),sample(atlas,floor(view).add(1),row),fract(view));
 const colorFor=atlas=>mix(at(atlas,floor(rotation)),at(atlas,floor(rotation).add(1)),fract(rotation));
 const color=mix(colorFor(day),colorFor(night),phase);
 // WebGL applies regional fog after the atlas's display transfer. An sRGB
 // output target needs linear RGB back from the material for its final transfer.
 const output=Fn(([sample],{renderer})=>{
  const rgb=sample.rgb.div(max(sample.a,.0001));
  const display=applyGroundFog(sRGBTransferOETF(rgb),materialReference('_wgFarFog','color'));
  return vec4(renderer.outputColorSpace===THREE.LinearSRGBColorSpace?display:sRGBTransferEOTF(display),sample.a);
 })(color);
 if(exterior){
  const show=attribute('wgFarReady','float').greaterThan(.5).and(distance.lessThan(range.y));
  return impostorGraphs[key]={position:select(show,local,anchor),color:output,full:null};
 }
 return impostorGraphs[key]={position:local,color:output,full:coverage.greaterThanEqual(.999),part:coverage.greaterThanEqual(.002).and(coverage.lessThan(.999)),partColor:vec4(output.rgb,coverage)};
}
