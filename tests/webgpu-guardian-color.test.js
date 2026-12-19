import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MeshStandardNodeMaterial, WebGPURenderer} from 'three/webgpu';
import {attribute, uniform} from 'three/tsl';
import {createWebGpuGuardianStyle} from '../src/rendering/webgpu-guardian-material.js';

test('spirit shading reads the authored albedo and encodes exactly once for each canvas contract', () => {
  const renderer = new WebGPURenderer({canvas: {width: 1, height: 1, style: {}, addEventListener() {}, removeEventListener() {}, getContext() { return null; }}});
  renderer.hasFeature = () => true;
  const geometry = new THREE.BoxGeometry();
  geometry.setAttribute('guardianBase', geometry.attributes.position);
  const lighting = {light: uniform(new THREE.Vector3(1, 0, 0)), night: uniform(.75)};
  try {
    for (const outputColorSpace of [THREE.LinearSRGBColorSpace, THREE.SRGBColorSpace]) {
      renderer.outputColorSpace = outputColorSpace;
      const style = createWebGpuGuardianStyle({lighting, outputColorSpace});
      const material = new MeshStandardNodeMaterial({metalness: 1});
      try {
        material.colorNode = attribute('guardianBase', 'vec3');
        style.configure(material);
        style.update({state: {day: 1, time: 0}, age: .5, originY: 0, modelBottom: 0, modelHeight: 3, impact: .48});
        assert.equal(lighting.night.value, .75);
        const builder = renderer.backend.createNodeBuilder(new THREE.Mesh(geometry, material), renderer);
        builder.scene = new THREE.Scene();
        builder.camera = new THREE.PerspectiveCamera();
        builder.build();
        assert.ok(builder.uniforms.fragment.some(({node}) => node === lighting.light));
        assert.ok(builder.uniforms.fragment.some(({node}) => node === lighting.night));
        const fragment = builder.fragmentShader;
        assert.match(builder.vertexShader, /guardianBase/);
        // The sRGB canvas uses Three's output pass. The direct linear canvas
        // needs the material's transfer after it has added the spirit emission.
        assert.equal(fragment.includes('sRGBTransferOETF'), outputColorSpace === THREE.LinearSRGBColorSpace);
        assert.match(fragment, /discard/);
      } finally { material.dispose(); }
    }
  } finally { geometry.dispose(); }
});
