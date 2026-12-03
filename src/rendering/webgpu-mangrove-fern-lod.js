import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {attribute,cos,dot,length,mix,modelWorldMatrix,positionLocal,sRGBTransferOETF,select,sin,smoothstep,texture,vec2,vec3,vec4,varying} from 'three/tsl';
import {packWebGpuStaticVertexLayout} from './webgpu-static-vertex-layout.js';

export function createWebGpuFernLodMaterials({day,nightMap,shadowMap,night,far,cameraEye}){
  const anchor=attribute('coverageAnchor','vec4'),rotation=attribute('coverageData','vec4').x;
  const farSelected=attribute('fernDetailed','float').lessThan(.5);
  const uv=attribute('cardUv','vec2'),slope=attribute('coverageSlope','vec2');
  const worldAnchor=modelWorldMatrix.mul(vec4(anchor.xyz,1)).xyz;
  const growth=smoothstep(far.sub(12),far,length(cameraEye.xz.sub(worldAnchor.xz))).oneMinus();
  const c=cos(rotation),s=sin(rotation),p=positionLocal;
  const xz=vec2(c.mul(p.x).add(s.mul(p.z)),c.mul(p.z).sub(s.mul(p.x))).mul(growth);
  const position=anchor.xyz.add(vec3(xz.x,p.y.mul(anchor.w).mul(growth).add(dot(slope,xz)),xz.y));
  const atlasLayer=varying(rotation.div(.7853981634).add(.5).floor().add(8).mod(8));
  const atlasUV=vec2(atlasLayer.add(uv.x.clamp(.001,.999)).div(8),uv.y.clamp(.001,.999));
  const crown=new MeshBasicNodeMaterial({side:THREE.DoubleSide,toneMapped:false,alphaTest:.5});
  const baked=mix(texture(day,atlasUV),texture(nightMap,atlasUV),night);
  const graded=baked.rgb.mul(mix(vec3(1.12,1.02,.85),vec3(1),night));
  // The world writes to a LinearSRGB renderer output. Match the approved
  // foliage shader's display transfer after grading the decoded atlas.
  crown.colorNode=vec4(sRGBTransferOETF(graded),baked.a);
  crown.positionNode=select(farSelected,position,anchor.xyz);
  const shadow=new MeshBasicNodeMaterial({side:THREE.DoubleSide,toneMapped:false,transparent:true,
    alphaTest:.005,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  shadow.colorNode=vec4(0,0,0,texture(shadowMap,atlasUV).a.mul(.55).mul(night.oneMinus()));
  shadow.positionNode=crown.positionNode;
  return {crown,shadow};
}

function cardGeometry(source,flat){
  const geometry=new THREE.InstancedBufferGeometry();
  for(const name of ['coverageAnchor','coverageData','coverageSlope','fernDetailed']){
    geometry.setAttribute(name,source.getAttribute(name));
  }
  const positions=[],uv=[],indices=[];
  if(flat){
    positions.push(-1.4,.015,-1.4,1.4,.015,-1.4,1.4,.015,1.4,-1.4,.015,1.4);
    uv.push(0,0,1,0,1,1,0,1);
    indices.push(0,2,1,0,3,2);
  }else{
    for(let z=0;z<3;z++)for(let x=0;x<3;x++){
      const height=x===1&&z===1?.056:(x===1||z===1?.32:.22);
      positions.push((x-1)*1.4,height,(z-1)*1.4);
      uv.push(x/2,z/2);
    }
    for(let z=0;z<2;z++)for(let x=0;x<2;x++){
      const i=z*3+x;
      indices.push(i,i+3,i+1,i+1,i+3,i+4);
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('cardUv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.instanceCount=source.instanceCount;
  return packWebGpuStaticVertexLayout(geometry);
}

// All three passes share clump transforms and one dynamic selector. A
// deselected representation collapses its triangles at the instance anchor.
export function createWebGpuFernLod(near,materials){
  const source=near.geometry,anchors=source.getAttribute('coverageAnchor').array;
  const choice=new THREE.InstancedBufferAttribute(new Float32Array(source.instanceCount).fill(-1),1);
  choice.setUsage(THREE.DynamicDrawUsage);
  source.setAttribute('fernDetailed',choice);
  const crown=new THREE.Mesh(cardGeometry(source,false),materials.crown);
  const shadow=new THREE.Mesh(cardGeometry(source,true),materials.shadow);
  crown.name='fern-atlas-crown';shadow.name='fern-prebaked-shadow';
  crown.frustumCulled=shadow.frustumCulled=false;
  return {meshes:[crown,shadow],update(camera,scenePosition,height,low){
    const matrix=camera.matrixWorldInverse.elements,focalPixels=height*camera.projectionMatrix.elements[5];
    let first=choice.count,last=-1,nearCount=0;
    for(let i=0;i<choice.count;i++){
      const offset=4*i;
      const depth=-(matrix[2]*(anchors[offset]+scenePosition.x)+matrix[6]*(anchors[offset+1]+scenePosition.y)+
        matrix[10]*(anchors[offset+2]+scenePosition.z)+matrix[14]);
      const previous=choice.array[i],threshold=previous===1?60:previous===0?68:64;
      const next=low?0:Number(depth<=0||focalPixels>=threshold*depth);
      nearCount+=next;
      if(previous===next)continue;
      choice.array[i]=next;
      first=Math.min(first,i);last=i;
    }
    if(last>=first){choice.addUpdateRange(first,last-first+1);choice.needsUpdate=true;}
    near.visible=nearCount>0;
    crown.visible=shadow.visible=nearCount<choice.count;
  }};
}
