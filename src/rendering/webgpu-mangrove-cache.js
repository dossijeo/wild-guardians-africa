import {DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RenderTarget, RGBAFormat, Vector2} from 'three';
import {MeshBasicNodeMaterial, QuadMesh} from 'three/webgpu';
import {float, materialReference, texture} from 'three/tsl';
import {mangroveComposition} from './webgpu-mangrove-composition.js';

const cacheSize = 514;
let mipBytes = 0;
for (let size = cacheSize; size > 0; size = Math.floor(size / 2)) mipBytes += size * size * 4;

function mask(bytes, format) {
  const image = new DataTexture(bytes, 35, 35, format);
  image.unpackAlignment = 1;
  image.minFilter = image.magFilter = LinearFilter;
  image.needsUpdate = true;
  return image;
}

// Each target belongs to exactly one material revision. Until Draw submits its
// bake, every packet that samples the target includes the bake before its reader.
export function createMangroveCache({moss, soil, seed, scale}) {
  const pending = new Map();
  const output = mangroveComposition(texture(moss), texture(soil),
    materialReference('groundMask','texture'), materialReference('bankMask','texture'),
    materialReference('bankOrigin','vec2'), seed, float(scale));
  let recorded = null, completed = 0;
  function attach(material, payload, bank) {
    if (!(payload.groundMask instanceof Uint8Array) || payload.groundMask.length !== 35 * 35 * 4 ||
        !(bank instanceof Uint8Array) || bank.length !== 35 * 35) throw TypeError('Invalid mangrove substrate masks');
    const ground = mask(payload.groundMask, RGBAFormat), shore = mask(bank, RedFormat);
    const target = new RenderTarget(cacheSize, cacheSize, {
      minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false
    });
    const bake = new MeshBasicNodeMaterial();
    bake.toneMapped = bake.depthTest = bake.depthWrite = false;
    bake.bankOrigin = new Vector2(payload.cx * 48 - 24, payload.cz * 48 - 24);
    bake.groundMask = ground;
    bake.bankMask = shore;
    bake.fragmentNode = output;
    const region = {quad: new QuadMesh(bake), target};
    material.substrate = target.texture;
    material.userData.ownedTerrainTextureBytes = mipBytes + bank.byteLength + payload.groundMask.byteLength;
    pending.set(target.texture, region);
    material.addEventListener('dispose', () => {
      pending.delete(target.texture);
      recorded?.textures.delete(target.texture);
      ground.dispose();
      shore.dispose();
      bake.dispose();
      target.dispose();
    });
  }
  function presented(sequence) {
    if (!recorded || recorded.sequence !== sequence) return;
    for (const image of recorded.textures) if (pending.delete(image)) completed++;
    recorded = null;
  }
  function render(renderer, scene, sequence) {
    if (!pending.size) return;
    const textures = new Set();
    scene.traverseVisible(object => {
      const image = object.material?.substrate;
      if (pending.has(image)) textures.add(image);
    });
    if (!textures.size) return;
    const previous = renderer.getRenderTarget();
    try {
      for (const image of textures) {
        const {target, quad} = pending.get(image);
        renderer.setRenderTarget(target);
        quad.render(renderer);
      }
    } finally { renderer.setRenderTarget(previous); }
    recorded = {sequence, textures};
    if (sequence === null) presented(null);
  }
  return {attach, render, presented, status: () => ({pending: pending.size, completed})};
}
