import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSkyPixels} from '../src/rendering/sky-pixels.js';
import {waterSkyPreview} from '../src/rendering/water-sky-preview.js';

test('the water preview uses the average radiance of the actual day and night skies',()=>{
 const catalogue=JSON.parse(readFileSync(new URL('../public/content/skies.json',import.meta.url)));
 for(const [index,entry] of catalogue.panoramas.entries()){
  const data=readFileSync(new URL('../public'+entry.url,import.meta.url));
  const {pixels,width,height}=prepareSkyPixels(data,index).environment;
  const sum=[0,0,0];let total=0;
  for(let y=0;y<height/2;y++){
   const solidAngle=Math.sin((y+.5)*Math.PI/height);
   for(let x=0;x<width;x++){
    total+=solidAngle;
    for(let k=0;k<3;k++)sum[k]+=pixels[(y*width+x)*4+k]*solidAngle;
   }
  }
  const expected=index===0?waterSkyPreview.day:waterSkyPreview.night;
  for(let k=0;k<3;k++)assert.ok(Math.abs(4*sum[k]/(255*total)-expected[k])<.000001);
 }
});
