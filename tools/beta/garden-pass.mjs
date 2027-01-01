import {readAsset} from './web-assets.js';
// WebGPU backend for garden-draw.h. Nothing in this pass advances the game.
// The WGSL is compiled from shaders/loading.hlsl by the normal DXC/Tint build.
export async function gardenPass(device, canvas, module, signal, heights) {
  const format=navigator.gpu.getPreferredCanvasFormat(), context=canvas.getContext('webgpu');
  const bitmap=async name=>{
    const response=await readAsset(new URL('./'+name+'.webp',import.meta.url),{signal});
    if(!response.ok)throw Error('Missing garden texture '+name);
    return createImageBitmap(await response.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
  };
  const assets=async()=>{
    const r=await readAsset(new URL('./garden.bin',import.meta.url),{signal});
    if(!r.ok)throw Error('Missing garden models');
    return new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  };
  const [data,soil,mesa]=await Promise.all([assets(),bitmap('soil'),bitmap('mesa')]);
  const objects=[], keep=obj=>{objects.push(obj);return obj;};
  let depth;
  function release(){
    depth?.destroy();
    for(const obj of objects)obj.destroy();
    context.unconfigure();
  }
  try {
    signal.throwIfAborted();
    const words=new DataView(data), u=p=>words.getUint32(p,true), morph=u(16);
    if(u(0)!==0x314c4757 || u(8)!==5 || u(12)!==1 || u(morph)!==0x314d4757 ||
       u(morph+8)!==4 || u(morph+12)!==88)throw Error('Invalid garden pack');
    const code=JSON.parse(new TextDecoder().decode(new Uint8Array(data,morph+u(morph+16))));
    const shaders=Object.fromEntries(Object.entries(code).map(([name,source])=>
      [name,device.createShaderModule({label:'garden-'+name,code:source})]));
    const group=entries=>device.createBindGroupLayout({entries});
    const {VERTEX,FRAGMENT}=GPUShaderStage;
    const empty=group([]), camera=group([{binding:0,visibility:VERTEX,buffer:{type:'uniform',hasDynamicOffset:true}}]);
    const texture=group([{binding:0,visibility:FRAGMENT,texture:{}},{binding:1,visibility:FRAGMENT,sampler:{}}]);
    const scene=group([{binding:0,visibility:FRAGMENT,buffer:{type:'uniform'}}]);
    const layout=device.createPipelineLayout({bindGroupLayouts:[empty,camera,texture,scene]});
    const bind=(layout,...resources)=>device.createBindGroup({layout,entries:resources.map((resource,binding)=>({binding,resource}))});
    const blank=bind(empty);
    const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
    function image(width,height,source){
      const size=[width,height];
      const tex=keep(device.createTexture({size,format:'rgba8unorm',
        usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}));
      if(source instanceof Uint8Array)device.queue.writeTexture({texture:tex},source,{bytesPerRow:width*4},size);
      else device.queue.copyExternalImageToTexture({source},{texture:tex},size);
      return bind(texture,tex.createView(),sampler);
    }
    const ground=image(soil.width,soil.height,soil), ridge=image(mesa.width,mesa.height,mesa);
    const t=24+5*96, maize=image(u(t),u(t+4),new Uint8Array(data,u(t+8),u(t+12)));
    const buffer=(size,usage)=>keep(device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST}));
    const geometry=buffer(morph+u(morph+16),GPUBufferUsage.VERTEX|GPUBufferUsage.INDEX);
    device.queue.writeBuffer(geometry,0,data,0,geometry.size);
    const meshes=Array.from({length:9},(_,i)=>{
      const p=i<5 ? 24+96*i+52 : morph+64+16*(i-5), base=i<5 ? 0 : morph;
      return {offset:base+u(p+8),indices:base+u(p+12),count:u(p+4)};
    });
    // C++ Commands packs two contact points per float4 and one uniform per plant.
    const capacity=784, sceneBytes=48+capacity*8;
    const align=device.limits.minUniformBufferOffsetAlignment;
    const stride=Math.ceil(144/align)*align, uniforms=buffer((capacity+1)*stride,GPUBufferUsage.UNIFORM);
    const view=bind(camera,{buffer:uniforms,size:144});
    const light=buffer(sceneBytes,GPUBufferUsage.UNIFORM), lighting=bind(scene,{buffer:light});
    const upload=new Uint8Array((capacity+1)*stride);
    function pipeline(vs,fs,bytes=0){
      const offsets=[0,12,24,32,44,56,72], widths=[3,3,2,3,3,4,4];
      const attributes=offsets.filter(offset=>offset<bytes).map((offset,i)=>
        ({offset,shaderLocation:i,format:'float32x'+widths[i]}));
      const spark=fs==='sparklePS', sky=fs==='skyPS';
      const blendPart={srcFactor:'src-alpha',dstFactor:spark?'one':'one-minus-src-alpha'};
      const blend=(spark||fs==='groundPS')?{color:blendPart,alpha:{...blendPart,srcFactor:'one'}}:undefined;
      return device.createRenderPipelineAsync({
        label:'garden-'+vs,layout,
        vertex:{module:shaders[vs],entryPoint:vs,buffers:bytes?[{arrayStride:bytes,attributes}]:[]},
        fragment:{module:shaders[fs],entryPoint:fs,targets:[{format,blend}]},
        depthStencil:{format:'depth24plus',depthWriteEnabled:!sky&&!spark,depthCompare:sky?'always':'less'}
      });
    }
    const [sky,earth,stalk,bridge,spark]=await Promise.all([
      pipeline('screenVS','skyPS'),pipeline('groundVS','groundPS'),pipeline('plantVS','plantPS',32),
      pipeline('bridgeVS','plantPS',88),pipeline('sparkleVS','sparklePS')]);
    signal.throwIfAborted();
    const radii=module._wildGardenRadii();
    for(let i=0;i<5;i++){
      const p=morph+24+i*8;
      module.HEAPU8.set(new Uint8Array(data,p,4),heights+i*4);
      module.HEAPU8.set(new Uint8Array(data,p+4,4),radii+i*4);
    }
    context.configure({device,format,alphaMode:'opaque'});
    signal.addEventListener('abort',release,{once:true});
    return function draw(dt,completed) {
      const {width,height}=canvas;
      if(depth?.width!==width || depth.height!==height){
        depth?.destroy();
        depth=device.createTexture({size:[width,height],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
      }
      const ptr=module._wildGardenFrame(width,height,dt,completed), mem=module.HEAPU8;
      const frame=new DataView(mem.buffer,ptr), n=frame.getFloat32(sceneBytes-16,true);
      if(!Number.isInteger(n)||n<0||n>capacity)throw Error("Invalid garden plant count");
      device.queue.writeBuffer(light,0,mem,ptr,sceneBytes);
      for(let i=0;i<=n;i++){
        const start=ptr+sceneBytes+i*144;
        upload.set(mem.subarray(start,start+144),i*stride);
      }
      device.queue.writeBuffer(uniforms,0,upload,0,(n+1)*stride);
      const cmd=device.createCommandEncoder();
      const pass=cmd.beginRenderPass({
        colorAttachments:[{view:context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}],
        depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}
      });
      pass.setBindGroup(0,blank);
      pass.setBindGroup(1,view,[0]);
      pass.setBindGroup(3,lighting);
      pass.setPipeline(sky);pass.setBindGroup(2,ridge);pass.draw(3);
      pass.setPipeline(earth);pass.setBindGroup(2,ground);pass.draw(6);
      pass.setBindGroup(2,maize);
      for(let i=0;i<n;i++){
        const id=frame.getInt32(sceneBytes+(capacity+1)*144+i*4,true), mesh=meshes[id];
        pass.setPipeline(id<5?stalk:bridge);
        pass.setBindGroup(1,view,[(i+1)*stride]);
        pass.setVertexBuffer(0,geometry,mesh.offset);
        pass.setIndexBuffer(geometry,'uint32',mesh.indices,mesh.count*4);
        pass.drawIndexed(mesh.count);
      }
      pass.setPipeline(spark);pass.draw(6,24);
      pass.end();
      device.queue.submit([cmd.finish()]);
      canvas.dataset.plants=String(n);
      return frame.getFloat32(16,true);
    };
  } catch(e) {
    release();
    throw e;
  } finally {
    soil.close();mesa.close();
  }
}
