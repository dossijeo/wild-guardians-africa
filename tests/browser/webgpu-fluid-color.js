import * as T from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {texture,uniform} from 'three/tsl';
import {paintedWaterMaterial} from '/src/rendering/african-toon.js';
import {createWebGpuWaterMaterial} from '/src/rendering/webgpu-water-material.js';
import {createWebGpuLavaMaterial} from '/src/rendering/webgpu-lava-material.js';
import {createWaterSlopeTexture} from '/src/rendering/global-water-surface.js';
import {approvedVisualSearch} from '/src/rendering/approved-visual-profile.js';
globalThis.renderFluid=async function(kind,backend){
 const canvas=document.querySelector('canvas'),renderer=backend==='gpu'?new WebGPURenderer({canvas,antialias:false}):new T.WebGLRenderer({canvas,antialias:false,preserveDrawingBuffer:true});if(backend==='gpu'){await renderer.init();if(!renderer.backend.isWebGPUBackend)throw Error('Expected WebGPU backend');}
 renderer.outputColorSpace=backend==='gpu'?T.LinearSRGBColorSpace:T.SRGBColorSpace;if(backend==='gl')renderer.toneMapping=T.ACESFilmicToneMapping;
 renderer.setSize(256,192,false);const make=()=>{const t=new T.DataTexture(new Uint8Array([68,88,120,255]),1,1);t.needsUpdate=true;return t;};
 const envs=[make(),make()],dark=kind==='lava',biome=dark?'volcanes':'manglares',pack=await(await fetch('/content/biome-'+(dark?'volcanoes':'mangrove')+'.json')).json(),color=pack.profile.colors.water,seed=712;
 const dir=new T.Vector3(-30,55,25).normalize(),clockNode=uniform(0);
 const material=backend==='gl'?paintedWaterMaterial(color,dark,seed,null,{visualSearch:approvedVisualSearch(biome),biome,regionalWaterBiome:biome,globalWaterSurface:true,textures:envs,uniforms:{uNight:{value:0},uLightDir:{value:dir},uNightLight:{value:1.55}}}):dark?createWebGpuLavaMaterial({color,seed,clockNode,clip:false}):createWebGpuWaterMaterial({color,seed,clockNode,globalSurface:true,biome,environment:{day:texture(envs[0]),dark:texture(envs[1]),slope:texture(createWaterSlopeTexture()),light:uniform(dir),night:uniform(0),blend:uniform(1)}});
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,256/192,.1,100);camera.position.set(1,8,7);camera.lookAt(0,0,0);
 const mesh=new T.Mesh(new T.PlaneGeometry(90,90).rotateX(-Math.PI/2),material);scene.add(mesh);renderer.render(scene,camera);if(backend==='gpu')await renderer.backend.device.queue.onSubmittedWorkDone();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return [renderer.outputColorSpace,renderer.toneMapping,color];
};
