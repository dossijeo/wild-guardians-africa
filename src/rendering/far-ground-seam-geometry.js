import {BufferAttribute} from 'three';
// Matching RGB context for the vertical edge bridge; evaluated only when its
// discrete rectangle changes. Alpha coverage remains fragment-sampled.
export function configureNativeFarSeamGeometry(geometry,map){
 const uv=geometry.attributes.uv.array,n=uv.length/2,colors=new Float32Array(n*3),normals=new Float32Array(n*3);
 for(let i=0;i<n;i++){
  const x=Math.max(0,Math.min(map.width-1,uv[i*2]*map.width-.5)),z=Math.max(0,Math.min(map.height-1,uv[i*2+1]*map.height-.5)),x0=Math.floor(x),z0=Math.floor(z),x1=Math.min(x0+1,map.width-1),z1=Math.min(z0+1,map.height-1),tx=x-x0,tz=z-z0;
  for(let c=0;c<3;c++){const a=map.data[(z0*map.width+x0)*4+c],b=map.data[(z0*map.width+x1)*4+c],d=map.data[(z1*map.width+x0)*4+c],e=map.data[(z1*map.width+x1)*4+c];colors[i*3+c]=((a+(b-a)*tx)*(1-tz)+(d+(e-d)*tx)*tz)/255;}
  normals[i*3+1]=1;
 }
 geometry.setAttribute('color',new BufferAttribute(colors,3));geometry.setAttribute('normal',new BufferAttribute(normals,3));geometry.setAttribute('aFarWater',new BufferAttribute(new Float32Array(n),1));
}
