import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {observeMemory} from '../tools/guardian/webgpu-campaign-memory.mjs';

test('campaign observer counts BC blocks, layers, multisampling and buffer retirement once', () => {
  class GPUTexture {}
  class GPUBuffer {}
  class GPUDevice {}
  const self = {};
  const hooks = new Map();
  const observe = (prototype, method, callback) => {
    if (!hooks.has(prototype)) hooks.set(prototype, {});
    hooks.get(prototype)[method] = callback;
  };
  runInNewContext('('+observeMemory+')(observe)', {GPUDevice,GPUBuffer,GPUTexture,self,observe});
  const {createTexture,createBuffer} = hooks.get(GPUDevice.prototype);
  const texture = {format:'bc7-rgba-unorm',width:8,height:8,depthOrArrayLayers:2,mipLevelCount:4,sampleCount:1};
  createTexture(texture);
  const astc = {...texture,format:'astc-4x4-unorm-srgb'};
  createTexture(astc);
  assert.equal(Object.values(self.resourceCensus()).reduce((sum,b)=>sum+b.bytes,0),2*(4+1+1+1)*16*2);
  hooks.get(GPUTexture.prototype).destroy(null,astc);
  createTexture({...texture,format:'depth24plus',depthOrArrayLayers:1,mipLevelCount:1,sampleCount:4});
  const buffer = {usage:76,size:64};
  createBuffer(buffer);
  const bytes = () => Object.values(self.resourceCensus()).reduce((sum,b)=>sum+b.bytes,0);
  const imageBytes = (4+1+1+1)*16*2 + 8*8*4*4;
  assert.equal(bytes(),imageBytes+64);
  hooks.get(GPUBuffer.prototype).destroy(null,buffer);
  hooks.get(GPUBuffer.prototype).destroy(null,buffer);
  assert.equal(bytes(),imageBytes);
  hooks.get(GPUTexture.prototype).destroy(null,texture);
  assert.equal(bytes(),8*8*4*4);
});
