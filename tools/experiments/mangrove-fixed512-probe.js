import * as THREE from 'three';
import {MeshBasicNodeMaterial, QuadMesh, WebGPURenderer} from 'three/webgpu';
import {float, texture, vec2} from 'three/tsl';
import {mangroveComposition} from '../../src/rendering/webgpu-mangrove-composition.js';

// Run in a diagnostic page, with the original region's installed mask and bank.
// The packed RGBA8 stores material coefficients, including roughness in alpha.
export async function readMangroveSubstrate(inputs) {
  const renderer = new WebGPURenderer();
  const owned = [], bitmaps = [];
  let target, material;
  try {
    await renderer.init();
    if (!renderer.backend.isWebGPUBackend) throw Error('WebGPU required');
    const catalogue = await (await fetch('/content/ground-materials.json')).json();
    async function atlas(url) {
      const bitmap = await createImageBitmap(await (await fetch(url)).blob());
      bitmaps.push(bitmap);
      const image = new THREE.Texture(bitmap);
      owned.push(image);
      image.wrapS = image.wrapT = THREE.RepeatWrapping;
      image.minFilter = THREE.LinearMipmapLinearFilter;
      image.magFilter = THREE.LinearFilter;
      image.anisotropy = 8;
      image.generateMipmaps = true;
      image.flipY = false;
      image.needsUpdate = true;
      return texture(image);
    }
    function mask(data, format) {
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      const image = new THREE.DataTexture(bytes, 35, 35, format);
      owned.push(image);
      image.unpackAlignment = 1;
      image.minFilter = image.magFilter = THREE.LinearFilter;
      image.needsUpdate = true;
      return texture(image);
    }
    const size = 514;
    target = new THREE.RenderTarget(size, size, {depthBuffer: false});
    material = new MeshBasicNodeMaterial();
    material.toneMapped = material.depthWrite = material.depthTest = false;
    material.fragmentNode = mangroveComposition(
      await atlas(catalogue.mangrove.arh), await atlas(catalogue.mangrove.mudPatches.arh),
      mask(inputs.mask, THREE.RGBAFormat), mask(inputs.bank, THREE.RedFormat),
      vec2(...inputs.rect.slice(0, 2)), vec2(...inputs.seed), float(inputs.scale)
    );
    renderer.setRenderTarget(target);
    new QuadMesh(material).render(renderer);
    renderer.setRenderTarget(null);
    const raw = await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size);
    const rowBytes = size * 4;
    const stride = raw.length === size * rowBytes ? rowBytes : Math.ceil(rowBytes / 256) * 256;
    let packed = '';
    for (let y = 0; y < size; y++) packed += String.fromCharCode(...raw.subarray(y * stride, y * stride + rowBytes));
    if (packed.length !== size * rowBytes) throw Error('Incomplete RGBA8 readback');
    return btoa(packed);
  } finally {
    material?.dispose();
    target?.dispose();
    for (const image of owned) image.dispose();
    for (const bitmap of bitmaps) bitmap.close();
    renderer.dispose();
  }
}
