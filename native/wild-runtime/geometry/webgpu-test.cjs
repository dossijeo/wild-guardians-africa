'use strict';
// Browser equivalent of selection-test.cpp. Only this test maps the results.
const fs = require('node:fs');
const http = require('node:http');
const [file, lib, channel = 'msedge', worldShaders] = process.argv.slice(2);
if (!file) throw Error('Expected generated geometry-selectCS.wgsl');
const {chromium} = require(lib || 'playwright-core');

async function verify({code, reset}) {
  const adapter = await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  if (!adapter) throw Error('WebGPU unavailable');
  const indirect = adapter.features.has('indirect-first-instance');
  const device = await adapter.requestDevice({requiredFeatures: indirect ? ['indirect-first-instance'] : []});
  const U = GPUBufferUsage;
  const buffer = (size,usage) => device.createBuffer({size,usage});
  const input = (data,usage) => {
    const b = buffer(data.byteLength, usage | U.COPY_DST);
    device.queue.writeBuffer(b,0,data);
    return b;
  };
  const check = (v,reason) => {if (!v) throw Error(reason);};
  device.pushErrorScope('validation');
  const module = device.createShaderModule({code});
  const diagnostics = await module.getCompilationInfo();
  for (const msg of diagnostics.messages) check(msg.type !== 'error',msg.message);
  const pipeline = await device.createComputePipelineAsync({
    layout:'auto',compute:{module,entryPoint:'selectCS'}
  });
  const group = (index,...buffers) => device.createBindGroup({
    layout:pipeline.getBindGroupLayout(index),
    entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))
  });
  const clusters = new Float32Array(48);
  const fields = new Uint32Array(clusters.buffer);
  for (let i=0;i<3;i++) {
    const start = 16*i;
    clusters.set([i===2?5:0,0,.5,.05, 0,0,.5,.05, 0,0,.5,.05,
                  i===1?.1:0,i===0?.1:3.402823466e38],start);
    fields.set([i===0?0:i===1?6:9,i===0?6:3],start+14);
  }
  const transforms = new Float32Array(260*8);
  for (let i=0;i<260;i++) transforms.set([i%3===0?2:0,0,0,1, 0,0,1,0],8*i);
  const inputs = group(0,input(clusters,U.STORAGE),input(transforms,U.STORAGE));
  const draws = buffer(9*20,U.INDIRECT | U.STORAGE | U.COPY_SRC);
  const compact = buffer(522*4,U.VERTEX | U.STORAGE | U.COPY_SRC);
  const outputs = group(1,draws,compact);
  const read = buffer(draws.size+compact.size,U.MAP_READ | U.COPY_DST);
  for (const local of [false,true]) for (const near of [true,false,true]) {
    const command = device.createCommandEncoder();
    const pass = command.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,inputs);
    pass.setBindGroup(1,outputs);
    for (const [n,start,count,draw,slot,tiles] of [[3,0,0,0,0,1],[2,1,2,3,0,1],[2,1,259,5,4,2]]) {
      const view = new Float32Array(36);
      view.set([1,0,0,1,-1,0,0,1,0,1,0,1,0,-1,0,1,0,0,1,0,0,0,-1,1,0,0,near?0:-50,100]);
      new Uint32Array(view.buffer).set([0,n,start,count,draw | (local ? 0x80000000 : 0),slot,tiles],28);
      pass.setBindGroup(2,group(2,input(view,U.UNIFORM)));
      pass.dispatchWorkgroups(count>8?n:1,tiles);
    }
    pass.end();
    command.copyBufferToBuffer(draws,0,read,0,draws.size);
    command.copyBufferToBuffer(compact,0,read,draws.size,compact.size);
    device.queue.submit([command.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const all = new Uint32Array(read.getMappedRange());
    const ids = all.subarray(45), active = near?0:1;
    const instances = i => all[i*5+1];
    check(instances(active)===1 && instances(1-active)===0 && instances(2)===0,'projected error or frustum');
    check(instances(3+active)===2 && !instances(4-active) &&
          all[(3+active)*5+4]===(local?0:active*2) && ids[active*2]===1 && ids[active*2+1]===2,'small batch');
    for(let tile=0;tile<2;tile++) {
      const d = 5+2*active+tile, base = 4+active*259+tile*256;
      check(all[d*5+4]===(local?0:base) && all[d*5+2]===active*6 &&
            all[d*5]===(near?6:3) && !all[d*5+3] && !instances(5+2*(1-active)+tile),'draw layout');
      let n=0;
      for(let j=1+tile*256;j<(tile?260:257);j++)
        if(j%3) check(ids[base+n++]===j,'instance order');
      check(instances(d)===n,'partial tile');
    }
    read.unmap();
  }
  if (reset) {
    const format = 'depth32float', size = [64,64];
    const depth = device.createTexture({size,format,
      usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    const clear = await device.createRenderPipelineAsync({
      layout:'auto',
      vertex:{module:device.createShaderModule({code:reset.vertex}),entryPoint:'screenVS'},
      fragment:{module:device.createShaderModule({code:reset.fragment}),entryPoint:'resetSunPS',targets:[]},
      depthStencil:{format,depthWriteEnabled:true,depthCompare:'always'}
    });
    const output = buffer(64*64*4,U.COPY_DST | U.MAP_READ);
    const encoder = device.createCommandEncoder();
    const view = depth.createView();
    const begin = depthLoadOp => encoder.beginRenderPass({colorAttachments:[],
      depthStencilAttachment:{view,depthLoadOp,depthClearValue:.25,depthStoreOp:'store'}});
    begin('clear').end();
    const patch = begin('load');
    patch.setPipeline(clear);
    patch.setScissorRect(7,11,23,17);
    patch.draw(3);
    patch.end();
    encoder.copyTextureToBuffer({texture:depth,aspect:'depth-only'},{buffer:output,bytesPerRow:256},size);
    device.queue.submit([encoder.finish()]);
    await output.mapAsync(GPUMapMode.READ);
    const pixels = new Float32Array(output.getMappedRange());
    for (let y=0;y<64;y++) for (let x=0;x<64;x++) {
      const inside = x>=7 && x<30 && y>=11 && y<28;
      check(pixels[y*64+x] === (inside ? 1 : .25),'shadow depth at '+x+','+y);
    }
    output.unmap();
  }
  const error = await device.popErrorScope();
  if (error) throw Error(error.message);
  const info = adapter.info;
  device.destroy();
  return {vendor:info.vendor,architecture:info.architecture,description:info.description,
          fallback:info.isFallbackAdapter,indirectFirstInstance:indirect,localInstances:true,shadowReset:!!reset};
}
async function main() {
  const server = http.createServer((_,response)=>response.end('<!doctype html><title>Geometry</title>'));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({channel,headless:true,timeout:20000});
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port);
    const reset = worldShaders && {
      vertex:fs.readFileSync(worldShaders+'/world-screenVS.wgsl','utf8'),
      fragment:fs.readFileSync(worldShaders+'/world-resetSunPS.wgsl','utf8')
    };
    const result = await page.evaluate(verify,{code:fs.readFileSync(file,'utf8'),reset});
    console.log('PASS WebGPU selector',browser.version(),result);
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
