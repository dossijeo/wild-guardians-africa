import {LinearFilter,Scene,OrthographicCamera,PlaneGeometry,Mesh,MeshBasicMaterial,Texture,DataTexture,RGBAFormat,UnsignedByteType,SRGBColorSpace} from 'three';

// Drawn by the owner; coordinates are in the camera's orthographic space.
const PLATES=['menu/art/sanctuary-valley-v1.png','menu/art/sanctuary-foreground-v1.png'];
function aborted(){return new DOMException('Sanctuary loading cancelled','AbortError');}
async function readPlate(url,signal){
 if(signal?.aborted)throw aborted();
 const response=await fetch(url,{signal});if(!response.ok)throw Error(`Sanctuary image HTTP ${response.status}: ${url}`);
 const blob=await response.blob();if(signal?.aborted)throw aborted();
 const bitmap=await createImageBitmap(blob,{imageOrientation:'flipY',colorSpaceConversion:'none',premultiplyAlpha:'none'});
 if(signal?.aborted){bitmap.close();throw aborted()}return bitmap;
}
export async function createSanctuary({renderer,assetUrl,signal}={}){
 if(!renderer||typeof assetUrl!=='function')throw TypeError('Sanctuary requires renderer and assetUrl');
 if(signal?.aborted)throw aborted();
 const results=await Promise.allSettled(PLATES.map(path=>readPlate(assetUrl(path),signal)));
 const images=results.filter(r=>r.status==='fulfilled').map(r=>r.value),failure=results.find(r=>r.status==='rejected');
 if(failure||signal?.aborted){for(const image of images)image.close();throw failure?.reason??aborted()}
 let disposed=false;const scene=new Scene(),camera=new OrthographicCamera(-1,1,1,-1,.1,20);camera.position.z=10;
 const geometry=new PlaneGeometry(1,1),textures=images.map(image=>{const t=new Texture(image);t.colorSpace=SRGBColorSpace;t.flipY=false;t.needsUpdate=true;return t});
 const plate=(map,order)=>{const material=new MeshBasicMaterial({map,transparent:order>0,depthTest:false,depthWrite:false,toneMapped:false});const mesh=new Mesh(geometry,material);mesh.renderOrder=order;scene.add(mesh);return mesh};
 const background=plate(textures[0],0),foreground=plate(textures[1],1);
 // Keep foliage and the children in front of the ground, at every aspect.
 const front=new Scene();
 front.add(foreground);
 const veilData=new Uint8Array(64*64*4);
 for(let y=0;y<64;y++)for(let x=0;x<64;x++){
  const edge=Math.min(1,Math.hypot((x-32)/44,(y-32)/40));
  veilData.set([18,10,19,Math.round(104*edge**4+92*(1-y/63)**6)],(y*64+x)*4);
 }
 const veil=new DataTexture(veilData,64,64,RGBAFormat,UnsignedByteType);
 veil.colorSpace=SRGBColorSpace;veil.magFilter=LinearFilter;veil.needsUpdate=true;
 const shade=plate(veil,2);front.add(shade);
 function update(seconds,width,height,style={},trip={}){
  if(disposed)return;if(!Number.isFinite(seconds)||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw TypeError('Invalid sanctuary viewport');
  background.material.color.setScalar(.76+(style.sun??.24));
  const aspect=width/height;camera.left=-aspect;camera.right=aspect;camera.top=1;camera.bottom=-1;camera.updateProjectionMatrix();
  const {progress=0,sway=0}=trip;
  // The valley is almost at infinity. The children pass close to the eye
  // and leave the frame before the camera reaches the terrace.
  function layer(mesh,image,zoom,dx,dy){
   const ratio=image.width/image.height;
   const cover=Math.max(2,2*aspect/ratio)*zoom;
   mesh.scale.set(cover*ratio,cover,1);
   mesh.position.set(dx*aspect,dy,0);
  }
  layer(background,images[0],1.035+.14*progress,Math.sin(seconds*.08)*.012+sway*.018,-progress*.045);
  layer(foreground,images[1],1.05+3.5*progress,Math.sin(seconds*.11+.8)*.018-sway*.32,
   Math.sin(seconds*.09)*.008-progress*.55);
  shade.scale.set(2*aspect,2,1);
 }
 function dispose(){if(disposed)return;disposed=true;scene.clear();front.clear();geometry.dispose();for(const mesh of [background,foreground,shade])mesh.material.dispose();veil.dispose();for(const texture of textures)texture.dispose();for(const image of images)image.close()}
 update(0,16,9);return {scene,front,camera,update,dispose,landscape:images[0]};
}
