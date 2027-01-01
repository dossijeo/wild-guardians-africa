import * as THREE from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {disposeWildRenderer} from '../../src/ui/wild-ui/renderer.js';
import {decode} from './lab-pages.mjs';

// A small independent scene. Loading input never targets the campaign or its clock.
export function garden(english) {
  const box=document.createElement('section'), canvas=document.createElement('canvas');
  const label=document.createElement('div'), prompt=document.createElement('span');
  box.id='loading-garden';
  box.style.cssText='position:fixed;inset:0;background:#b58055 url(./menu/art/sanctuary-valley-v1.webp) center/cover;overflow:hidden';
  label.style.cssText='position:absolute;top:5%;left:50%;transform:translateX(-50%);white-space:nowrap;pointer-events:none;text-align:center;padding:8px 26px;background:#281103de;border:1px solid #ffc96e;border-radius:22px;font:clamp(20px,4vh,36px) "Ga Maamli",serif;color:#ffebaf';
  prompt.style.cssText='display:block;font:600 clamp(13px,2.1vh,18px) system-ui;color:#fff4db';
  label.append(english?'Growing maize…':'Cultivando maíz…',prompt);
  prompt.textContent=english?'Preparing the soil…':'Preparando la tierra…';
  box.append(canvas,label);
  document.body.append(box);
  const life=new AbortController(), {signal}=life;
  const renderer=new WebGPURenderer({canvas,alpha:true,antialias:false});
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(42,1,.1,80);
  const ray=new THREE.Raycaster(), plane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  const soil=new THREE.Mesh(new THREE.CircleGeometry(20,72),new THREE.MeshStandardMaterial({color:0xe1b07b}));
  soil.rotation.x=-Math.PI/2;
  scene.add(soil,new THREE.HemisphereLight(0xfff9df,0xeab682,1.7));
  const sun=new THREE.DirectionalLight(0xffda8c,2.4);
  sun.position.set(-5,8,2);
  scene.add(sun);
  const plants=[],stages=[],resources=new Set([soil.geometry,soil.material]);
  const start=performance.now(), motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame=0,last=start,shown=start,finished=false,initialized=false,resolve;
  const done=new Promise(r=>resolve=r);
  function close(){
    if(signal.aborted)return;
    life.abort();cancelAnimationFrame(frame);box.remove();
    for(const obj of resources)obj.dispose();
    if(initialized)disposeWildRenderer(renderer);
    resolve();
  }
  function resize(){
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,Math.sqrt(8294400/(innerWidth*innerHeight))));
    renderer.setSize(innerWidth,innerHeight,false);
  }
  function plant(x,z,time){
    if(plants.length>=18||Math.hypot(x,z)>9)return;
    if(plants.some(p=>Math.hypot(p.x-x,p.z-z)<1.25))return;
    plants.push({x,z,time});
    last=time;
  }
  function tick(now){
    if(signal.aborted)return;
    const a=motion?(now-start)*.00005:0;
    camera.position.set(9*Math.sin(a),4.3,9*Math.cos(a));
    camera.lookAt(0,1.05,0);
    for(const p of plants){
      const age=Math.min(1,Math.max(0,(now-p.time)/1500));
      const i=Math.min(4,Math.floor(age*5));
      if(!p.obj) {
        p.obj=stages[i].clone();
        p.obj.position.set(p.x,0,p.z);
        p.obj.rotation.y=p.x;
        scene.add(p.obj);
        const shade=new THREE.Mesh(shadow,dark);
        shade.rotation.x=-Math.PI/2;
        shade.position.set(p.x,.012,p.z);
        scene.add(shade);
      }
      p.obj.geometry=stages[i].geometry;
      p.obj.scale.setScalar(Math.min(1,.22+age*1.6));
    }
    canvas.dataset.plants=String(plants.length);
    renderer.render(scene,camera);
    frame=requestAnimationFrame(tick);
  }
  const dark=new THREE.MeshBasicMaterial({color:0x301b0c,transparent:true,opacity:.32});
  const shadow=new THREE.CircleGeometry(.52,20);
  resources.add(dark);resources.add(shadow);
  async function prepare(){
    const response=await fetch(new URL('./garden.bin',import.meta.url),{signal});
    if(!response.ok)throw Error('Garden unavailable');
    const buf=await new Response(response.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
    if(signal.aborted)return;
    await renderer.init();
    initialized=true;
    if(signal.aborted){disposeWildRenderer(renderer);return;}
    const v=new DataView(buf),u=p=>v.getUint32(p,true),t=24+96*u(8);
    const map=new THREE.DataTexture(new Uint8Array(buf,u(t+8),u(t+12)),u(t),u(t+4));
    map.colorSpace=THREE.SRGBColorSpace;map.magFilter=THREE.LinearFilter;
    map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.needsUpdate=true;
    const mat=new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide});
    resources.add(map);resources.add(mat);
    for(let i=0;i<5;i++){
      const g=decode(buf,24+i*96,false);
      resources.add(g);stages.push(new THREE.Mesh(g,mat));
    }
    const tex=new THREE.TextureLoader().load(new URL('./soil.webp',import.meta.url).href);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(8,8);
    tex.colorSpace=THREE.SRGBColorSpace;soil.material.map=tex;resources.add(tex);
    resize();
    window.addEventListener('resize',resize,{signal});
    shown=performance.now();
    plant(-2,-.8,shown-900);plant(2,-.8,shown-600);plant(0,0,shown);
    prompt.textContent=english?'Tap the soil to sow more':'Toca la tierra para sembrar';
    canvas.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},camera);
      const at=ray.ray.intersectPlane(plane,new THREE.Vector3());
      if(at)plant(at.x,at.z,performance.now());
    },{signal});
    tick(performance.now());
    shown=performance.now();
  }
  const ready=prepare().catch(e=>{if(!signal.aborted)console.warn('Garden',e);close();});
  return {close,async finish(){
    if(!finished){
      finished=true;
      const wait=ms=>new Promise(r=>setTimeout(r,ms));
      await Promise.race([ready,done,wait(4000)]);
      const limit=performance.now()+3600;
      while(!signal.aborted&&performance.now()<Math.min(limit,Math.max(shown+1700,last+1150)))
        await Promise.race([wait(100),done]);
      close();
    }
    return done;
  }};
}
