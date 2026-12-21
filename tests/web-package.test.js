import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {publicText,RETIRED_MENU_ASSETS,UNUSED_WORKER_LAB_MODELS} from '../tools/web-package.mjs';
import {assetUrl} from '../src/rendering/asset-url.js';
const manifest=JSON.parse(readFileSync(new URL('../content/manifests/web-assets.json',import.meta.url)));
test('all original GLBs resolve to one distinct runtime variant',()=>{
 const originals=readdirSync(new URL('../public/assets/',import.meta.url)).filter(name=>name.endsWith('.glb')).map(name=>'assets/'+name).sort();
 assert.deepEqual(manifest.records.map(r=>r.source).sort(),originals);
 assert.equal(new Set(manifest.records.map(r=>r.source)).size,originals.length);
 assert.equal(new Set(manifest.records.map(r=>r.runtime)).size,originals.length);
 for(const item of manifest.records){assert.equal(assetUrl('/'+item.source),'/'+item.runtime);assert(item.afterBytes<item.beforeBytes);}
});
test('Wild UI crop portraits leave room for the circular rim in the released menu',async()=>{
 const {default:sharp}=await import('sharp');
 const catalog='content/crop-thumbnails.json';
 const {crops:lab}=JSON.parse(readFileSync(new URL('../public/library/manifest.json',import.meta.url)));
 assert.equal(lab.payloads.find(p=>p.id==='thumbnailData')?.path,'/'+catalog);
 const images=JSON.parse(readFileSync(new URL('../content/manifests/image-runtime.json',import.meta.url)));
 const crops=JSON.parse(publicText(readFileSync(new URL('../public/'+catalog,import.meta.url),'utf8'),catalog,images));
 const previous=JSON.parse(readFileSync(new URL('../content/manifests/retired-crop-thumbnails.json',import.meta.url)));
 assert.deepEqual(Object.keys(crops).sort(),Object.keys(previous).sort());
 assert.equal(new Set(Object.values(crops)).size,8);
 for(const [id,path] of Object.entries(crops)){
  assert(RETIRED_MENU_ASSETS.has(previous[id].slice(1)));
  assert.equal(path,'assets/ui/crop-portraits/'+id+'.webp');
  const {data,info:{width,height}}=await sharp(readFileSync(new URL('../public/'+path,import.meta.url)))
   .extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
  assert.equal(width,height);
  let radius=0;
  for(let i=0;i<data.length;i++)if(data[i]>24){
   radius=Math.max(radius,Math.hypot(i%width+.5-width/2,Math.floor(i/width)+.5-height/2));
  }
  assert(radius>0&&radius<width/2-1,id+' silhouette must fit inside the medallion');
 }
});

test('Wild UI menu and selector assets resolve through the real release manifests',()=>{
 const images=JSON.parse(readFileSync(new URL('../content/manifests/image-runtime.json',import.meta.url)));
 const audio=JSON.parse(readFileSync(new URL('../content/manifests/audio-runtime.json',import.meta.url)));
 const sfx=JSON.parse(readFileSync(new URL('../content/manifests/sfx-runtime.json',import.meta.url)));
 const all={...manifest,records:[...manifest.records,...audio.records,...sfx.records,...images.records]};
 const read=name=>readFileSync(new URL('../public/content/'+name,import.meta.url),'utf8');
 const menu=JSON.parse(read('menu.json')),selector=JSON.parse(read('selector.json'));
 const mappedMenu=JSON.parse(publicText(JSON.stringify(menu),'content/menu.json',all));
 const mappedSelector=JSON.parse(publicText(JSON.stringify(selector),'content/selector.json',all));
 const check=(original,packaged)=>{
  assert(original.startsWith('/assets/'));assert(existsSync(new URL('../public/'+original.slice(1),import.meta.url)),original);
  assert.equal(packaged,assetUrl(original).replace(/^\//,''));
  assert(!packaged.startsWith('/'));assert(!packaged.includes('..'));
 };
 for(const key of ['music','logo','totem'])check(menu[key],mappedMenu[key]);
 for(const key of ['biomes','cultures']){
  assert(selector[key].length>1);assert.equal(selector[key].length,mappedSelector[key].length);
  selector[key].forEach((row,i)=>{assert.equal(mappedSelector[key][i].id,row.id);check(row.src,mappedSelector[key][i].src);});
 }
});
test('release paths resolve from the root game document and nested stylesheets',()=>{
 assert.equal(publicText('{"url":"/assets/x.webp"}','content/models.json',manifest),'{"url":"assets/x.webp"}');
 assert.equal(publicText('url(/assets/font.woff2)','content/hud.css',manifest),'url(../assets/font.woff2)');
 assert.equal(publicText('url(/assets/font.woff2)','content/ui/fonts/type.css',manifest),'url(../../../assets/font.woff2)');
 assert.equal(publicText('<script src="./assets/chunk.js">','index.html',manifest),'<script src="./assets/chunk.js">');
});
test('the package omits retired lab rigs and houses while retaining gameplay models',()=>{
 const workers=JSON.parse(readFileSync(new URL('../public/content/worker-actions.json',import.meta.url)));
 for(const worker of Object.values(workers))assert(!UNUSED_WORKER_LAB_MODELS.has(worker.url.slice(1)));
 const current=readFileSync(new URL('../public/content/destruction.json',import.meta.url),'utf8');
 const houses=JSON.parse(current).buildings.map(house=>house.url.slice(1));
 const masters=JSON.parse(readFileSync(new URL('../content/manifests/destruction-native.json',import.meta.url))).buildings;
 const retired=new Set([...UNUSED_WORKER_LAB_MODELS,...masters.map(house=>house.url.slice(1)).filter(url=>!houses.includes(url))]);
 const runtime=source=>manifest.records.find(record=>record.source===source).runtime;
 const original=readFileSync(new URL('../public/content/models.json',import.meta.url),'utf8');
 const expected=JSON.parse(original).map(model=>model.url.slice(1)).filter(url=>!retired.has(url));
 const packaged=JSON.parse(publicText(original,'content/models.json',manifest));
 assert.deepEqual(packaged.map(model=>model.url),expected.map(runtime));
 const lab=JSON.parse(publicText(current,'content/destruction.json',manifest));
 assert.deepEqual(lab.buildings.map(house=>house.url),houses.map(runtime));
});

test('editable facial sources remain repository provenance, never runtime download routes',()=>{
 const source=JSON.parse(readFileSync(new URL('../public/content/models.json',import.meta.url),'utf8'));
 const packed=JSON.parse(publicText(JSON.stringify(source),'content/models.json',manifest));
 let count=0;for(const model of source.filter(m=>m.facialEdit?.editable?.startsWith('content/source/'))){
  const result=packed.find(m=>m.source===model.source);assert.ok(result);assert.equal(result.facialEdit.editable,'repository:'+model.facialEdit.editable);
  assert.equal(result.url,assetUrl(model.url).replace(/^\//,''));count++;
 }
 assert.equal(count,4);
});

test('character LOD reports identify decoded authoring inputs as repository provenance',()=>{
 const directory=new URL('../public/content/character-lod/',import.meta.url);
 const reports=readdirSync(directory).filter(name=>name.endsWith('.json'));
 assert(reports.includes('buffalo.json'));
 for(const name of reports){
  const original=readFileSync(new URL(name,directory),'utf8'),report=JSON.parse(original);
  const packed=JSON.parse(publicText(original,'content/character-lod/'+name,manifest));
  assert(report.decoded.startsWith('content/source/character-lod/'));
  assert.equal(packed.decoded,'repository:'+report.decoded);
  assert.equal(packed.url,report.url.slice(1));
  assert.equal(packed.triangles,report.triangles);
  assert(readFileSync(new URL(name.replace(/\.json$/,'.glb'),directory)).length>0);
 }
});
