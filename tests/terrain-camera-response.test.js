import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {configureTerrainControls,focusTerrainCamera,installTerrainCameraIntent,updateTerrainCamera} from '../src/rendering/terrain-camera.js';

test('drag follows a reversal immediately and releases without a long glide',()=>{
 for(const pan of [false,true]){
  const field={surface:()=>0},camera=new PerspectiveCamera(42,1.6,.1,500),controls=new OrbitControls(camera,null);
  configureTerrainControls(controls);controls.enableDamping=true;
  const release=installTerrainCameraIntent(camera,controls,()=>field);
  const tick=()=>updateTerrainCamera(camera,controls,field);
  focusTerrainCamera(camera,controls,field,{x:0,z:0});tick();
  const start=controls.target.clone(),azimuth=controls.getAzimuthalAngle();
  const distance=()=>pan?controls.target.distanceTo(start):(azimuth-controls.getAzimuthalAngle())/.025;
  function drag(direction){
   if(pan)controls._panLeft(direction,camera.matrix);
   else controls._rotateLeft(direction*.025);
   controls.update(); // synchronous pointer handler
   tick();
  }
  for(let i=0;i<30;i++)drag(1);
  const peak=distance();
  assert.ok(peak>29&&peak<30,'follow the drag with a little smoothing');
  drag(-1);
  assert.ok(distance()<peak,'reverse on the first frame');
  for(let i=0;i<6;i++)tick();
  assert.ok(Math.abs(distance()-29)<.05,'settle near the requested pose');
  release();
 }
});
