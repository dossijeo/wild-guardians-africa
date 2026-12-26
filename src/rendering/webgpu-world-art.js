import {abs,attribute,cameraPosition,clamp,diffuseColor,dot,emissive,faceDirection,float,Fn,fwidth,materialColor,materialMetalness,materialRoughness,max,min,mix,normalWorld,normalWorldGeometry,normalize,positionGeometry,positionView,positionWorld,pow,reference,reflect,roughness,smoothstep,sRGBTransferOETF,varying,vec3,vec4,vertexColor} from 'three/tsl';
import {desertToonColor as africanToonColor} from './webgpu-desert-toon.js';
import {sampleGroundSky} from './webgpu-sky-atmosphere.js';
import {ART_PROFILES} from './biome-material-source.js';
import {BIOME_IDS} from '../world/biome-ids.js';
import {DAYLIGHT_BIOMES} from './final-daylight.js';
import {globalNightLight} from './global-visual-lighting.js';

const luma=vec3(.2126,.7152,.0722);

// Soft atmospheric perspective for the painted terrain. No additional pass.
const daylightPalette={
 sabana:{canopy:[.46,.79,.78],air:[.83,.74,.62],haze:.24},
 'gran-rio':{canopy:[.69,.89,.76],air:[.81,.80,.58],haze:.28},
 'gran-canon':{canopy:[.58,.85,.82],air:[.91,.73,.60],haze:.24},
 manglares:{canopy:[.74,.90,.70],air:[.64,.81,.74],haze:.26},
 volcanes:{canopy:[.94,.83,.66],air:[.76,.58,.52],haze:.17},
 desierto:{canopy:[.88,.86,.81],air:[1,.76,.61],haze:.22}
};

function worldToonGrade(environment,shadowNode,albedo,surfaceRoughness,{metalness=null,matteWorker=false,nightLight,leaf=null,normal=normalize(normalWorld),world=positionWorld}){
 const view=normalize(cameraPosition.sub(world));
 const reflection=sampleGroundSky(environment,reflect(view.negate(),normal),surfaceRoughness,environment.night);
 return africanToonColor({albedo,normal,view,sun:environment.light,roughness:surfaceRoughness,metalness,matteWorker,
  visibility:shadowNode?.r??float(1),night:environment.night,nightLight,world,reflection,leaf});
}

// The raw destruction shader grades non-vegetation directly into display space.
export function worldAshOutput(environment,shadowNode){
 const grade=worldToonGrade(environment,shadowNode,diffuseColor.rgb,float(.9),{nightLight:1.12});
 return vec4(grade,diffuseColor.a);
}

// The destruction kernel stores authored display colors in each instance.
export function worldDebrisOutput(environment,world,normal,color){
 const albedo=pow(max(color,0),2.2);
 return vec4(worldToonGrade(environment,null,albedo,float(.9),{nightLight:1.12,world,normal}),1);
}

// Linear output leaves room for emissive blessing and selection before presentation.
export function worldToonLinear(biome,environment,shadowNode,{character=false,matteWorker=false}={}){
 const albedo=character?authoredCharacterAlbedo:diffuseColor.rgb;
 const surfaceRoughness=character?materialRoughness:roughness;
 const leaf=smoothstep(.018,.13,albedo.g.sub(albedo.r.mul(.87))).mul(smoothstep(.06,.20,albedo.g));
 const grade=worldToonGrade(environment,shadowNode,albedo,surfaceRoughness,{metalness:character?materialMetalness:null,matteWorker,nightLight:globalNightLight(true,biome),leaf});
 return vec4(pow(grade.max(0),2.2),diffuseColor.a);
}

// Three's standard shading removes the metallic fraction from diffuseColor.
// The original character shader grades the full base colour, including the authored vertex colours.
export const authoredCharacterAlbedo=Fn(({material,geometry})=>{
 const base=vec4(material.colorNode??materialColor);
 return material.vertexColors&&geometry.hasAttribute('color')?base.rgb.mul(vertexColor().rgb):base.rgb;
})();

export function presentWorldToon(linear){
 return vec4(sRGBTransferOETF(linear.rgb.add(emissive).max(0)),linear.a);
}

export function createWorldToonDecorator(biome,environment,shadowNode){
 const graphs=new Map();
 return (material,kind)=>{
  if(!environment||!material.isMeshStandardMaterial||material.transparent)return;
  const character=kind==='worker',matteWorker=character&&material.userData.matteWorkerBody===true;
  const key=matteWorker?'matte-worker':kind;
  let graph=graphs.get(key);
  if(!graph){
   graph=presentWorldToon(worldToonLinear(biome,environment,shadowNode,{character,matteWorker}));
   graphs.set(key,graph);
  }
  material.outputNode=graph;
 };
}

function propSurface(shape){
 // Bounds are in model space and come from LOD 0. Chunk bounds describe
 // hundreds of instances and would make colour depend on the batch.
 const box=reference('userData.artMinCrown','vec4'),size=reference('userData.artSizeLeaf','vec4');
 const param=reference('userData.artWetGlow','vec2');
 const rel=positionGeometry.sub(box.xyz).div(max(size.xyz,vec3(.01)));
 const height=varying(clamp(rel.y,0,1));
 const scale=attribute('wgScale','vec3'),yaw=attribute('wgRotation','vec2');
 const envelope=normalize(vec3(rel.x.sub(.5).mul(1.8),rel.y.sub(box.w).mul(2.5).add(.1301),rel.z.sub(.5).mul(1.8))).div(scale);
 const canopy=normalize(varying(normalize(vec3(yaw.x.mul(envelope.x).add(yaw.y.mul(envelope.z)),envelope.y,yaw.x.mul(envelope.z).sub(yaw.y.mul(envelope.x))))));
 const texel=pow(max(diffuseColor.rgb,vec3(0)),1/2.2);
 const leaf=smoothstep(.013,.115,texel.g.sub(texel.r.mul(.85))).mul(smoothstep(.028,.12,texel.g.sub(texel.b.mul(.85)))).mul(size.w);
 const wet=param.x.mul(smoothstep(.04,.3,height).oneMinus());
 const tinted=diffuseColor.rgb.mul(pow(mix(vec3(1),vec3(.63,.66,.54),wet.mul(leaf.mul(.5).oneMinus())),2.2));
 const geometric=normalWorldGeometry.mul(faceDirection);
 const normal=normalize(mix(normalize(mix(geometric,normalWorld,mix(.68,.1,leaf))),canopy,leaf.mul(shape[0])));
 return {base:sRGBTransferOETF(tinted),leaf,height,normal,geometric,ao:mix(.8,1,smoothstep(0,.22,height)),glow:param.y};
}

// The ordinary artLighting416 branch for village units and instanced biome
// props. Both use the same presentation colours and the existing solar shadow.
export function worldArtOutput(biome,{light,night},shadowNode,{props=false}={}){
 const art=ART_PROFILES[BIOME_IDS[biome]];
 const lightAtNight=globalNightLight(true,biome);
 const sunColor=vec3(...art.sun).mul(DAYLIGHT_BIOMES.has(biome)?vec3(1.35,1.12,.75):1);
 const shade=mix(vec3(...art.shade),vec3(.065,.105,.19).mul(lightAtNight),night);
 const middle=mix(vec3(.70,.77,.71),vec3(.14,.235,.42).mul(lightAtNight),night);
 const sun=mix(sunColor,vec3(.31,.48,.78).mul(lightAtNight),night);
 const surface=props?propSurface(art.shape):null;
 const normal=surface?.normal??normalWorld,geometric=surface?.geometric??normal;
 const drive=clamp(props?dot(normal,light).add(surface.leaf.mul(clamp(normal.y,0,1)).mul(art.shape[2])):dot(normal,light),0,1);
 function artStep(edge,width){
  const aa=max(width,min(fwidth(drive).mul(.8),.13));
  return smoothstep(float(edge).sub(aa),float(edge).add(aa),drive);
 }
 const bands=mix(mix(shade,middle,artStep(.27,art.shape[1])),sun,artStep(.66,art.shape[1]*.90));
 const coverage=shadowNode?shadowNode.r.oneMinus():float(0);
 const illumination=mix(bands,shade,smoothstep(.16,.79,coverage).mul(art.params[2]));
 const base=surface?.base??sRGBTransferOETF(diffuseColor.rgb);
 let albedo=base;
 if(props){
  const botanical=vec3(...art.foliage).mul(clamp(dot(base,luma).sub(.30).mul(.55).add(.83),.72,1.17));
  albedo=mix(base,botanical,surface.leaf.mul(art.params[0]));
 }
 let lit=pow(clamp(albedo,0,1),2.2).mul(illumination);
 const palette=daylightPalette[biome];
 if(palette){
  // Keep the roof and the work houses on one exposure curve. Protect
  // sunlit highlights and cool the yellow in the canopy at midday.
  const exposure=props?mix(vec3(.87,.86,.93),vec3(...palette.canopy),surface.leaf):vec3(.72,.74,.87);
  lit=lit.mul(mix(exposure,vec3(1),night));
 }
 if(props){
  const hot=smoothstep(.65,.93,base.r).mul(smoothstep(.12,.34,base.r.sub(base.g))).mul(smoothstep(.18,.35,base.b).oneMinus());
  lit=lit.mul(mix(1,surface.ao,.52)).mul(mix(1,smoothstep(.26,.91,surface.height).mul(.17).add(.83),surface.leaf)).add(pow(base,2.2).mul(hot).mul(1.65).mul(surface.glow.greaterThan(.5).select(1,0)));
 }
 const filmic=pow(clamp(lit.mul(lit.mul(2.51).add(.03)).div(lit.mul(lit.mul(2.43).add(.59)).add(.14)),0,1),1/2.2);
 const graded=mix(vec3(dot(filmic,luma)),filmic,palette ? .93:art.params[3]);
 const view=normalize(cameraPosition.sub(positionWorld));
 let ink=smoothstep(.015,.10,abs(dot(geometric,view))).oneMinus().mul(art.shape[3]);
 if(props)ink=ink.mul(surface.leaf.mul(.86).oneMinus());
 const display=clamp(mix(graded,graded.mul(vec3(.48,.53,.53)),ink),0,1);
 const air=palette?smoothstep(37,114,positionView.z.negate()).mul(palette.haze).mul(night.oneMinus()):null;
 const toned=air?mix(display,vec3(...palette.air),air):display;
 return vec4(sRGBTransferOETF(pow(toned,2.2)),diffuseColor.a);
}
