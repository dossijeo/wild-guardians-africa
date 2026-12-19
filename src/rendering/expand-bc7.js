import {RGBAFormat} from 'three';

// Lazy, worker-local decoder. The package's public wrapper constructs its JS
// import at runtime, which Vite cannot include in a worker's dependency graph.
let decoder;
export async function expandBc7(texture){
 decoder??=import('../../node_modules/texture2ddecoder.js/dist/wasm/texture2ddecoder.js')
  .then(({default:create})=>create({locateFile:()=>new URL('../../node_modules/texture2ddecoder.js/dist/wasm/texture2ddecoder.wasm',import.meta.url).href}));
 const wasm=await decoder;
 let size=0;
 const mipmaps=texture.mipmaps.map(({width,height})=>{
  const offset=size,length=width*height*4;size+=length;
  return {width,height,offset,length};
 });
 const rgba=new Uint8Array(size);
 for(const [index,mip] of texture.mipmaps.entries()){
  const src=wasm.decodeBc7(new Uint8Array(texture.buffer,mip.offset,mip.length),mip.width,mip.height);
  const {offset,length}=mipmaps[index];
  if(src.length!==length)throw Error('BC7 decode failed');
  // The decoder returns BGRA. Keep unassociated alpha and all offline mips.
  for(let i=0;i<length;i+=4){
   rgba[offset+i]=src[i+2];rgba[offset+i+1]=src[i+1];
   rgba[offset+i+2]=src[i];rgba[offset+i+3]=src[i+3];
  }
 }
 return {...texture,format:RGBAFormat,buffer:rgba.buffer,mipmaps};
}
