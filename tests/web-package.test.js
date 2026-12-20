import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {publicText,UNUSED_WORKER_LAB_MODELS} from '../tools/web-package.mjs';
import {assetUrl} from '../src/rendering/asset-url.js';
const manifest=JSON.parse(readFileSync(new URL('../content/manifests/web-assets.json',import.meta.url)));
test('all original GLBs resolve to one distinct runtime variant',()=>{
 const originals=readdirSync(new URL('../public/assets/',import.meta.url)).filter(name=>name.endsWith('.glb')).map(name=>'assets/'+name).sort();
 assert.deepEqual(manifest.records.map(r=>r.source).sort(),originals);
 assert.equal(new Set(manifest.records.map(r=>r.source)).size,originals.length);
 assert.equal(new Set(manifest.records.map(r=>r.runtime)).size,originals.length);
 for(const item of manifest.records){assert.equal(assetUrl('/'+item.source),'/'+item.runtime);assert(item.afterBytes<item.beforeBytes);}
});
test('native pages, injected scripts, JSON and stylesheets use their actual resolution context',()=>{
 assert.equal(publicText('<img src="/assets/x.webp"><iframe src="/selector/index.html">','menu/index.html',manifest),'<img src="../assets/x.webp"><iframe src="../selector/index.html">');
 assert.equal(publicText('fetch("/library/x.json")','library/worker/script.js',manifest),'fetch("library/x.json")');
 assert.equal(publicText('{"url":"/assets/x.webp"}','content/models.json',manifest),'{"url":"assets/x.webp"}');
 assert.equal(publicText('url(/assets/font.woff2)','content/hud.css',manifest),'url(../assets/font.woff2)');
 assert.equal(publicText('url(/assets/font.woff2)','content/ui/fonts/type.css',manifest),'url(../../../assets/font.woff2)');
 assert.equal(publicText('<script src="../../assets/chunk.js">','tests/browser/qa.html',manifest),'<script src="../../assets/chunk.js">');
 assert.equal(publicText('<script src="./assets/chunk.js">','index.html',manifest),'<script src="./assets/chunk.js">');
});
test('native menu and library receive local decoding before their original parsers',()=>{
 const menu=publicText(readFileSync(new URL('../public/menu/index.html',import.meta.url),'utf8'),'menu/index.html',manifest);
 assert(menu.includes("from '../runtime/glb-legacy.js'"));assert(menu.includes('window.decodeWebGlb=decodeWebGlb'));
 const loader=publicText(readFileSync(new URL('../public/library.html',import.meta.url),'utf8'),'library.html',manifest);
 assert(loader.includes('decodeWebGlb(result,new URL(url,document.baseURI).href)'));assert(!loader.includes("fetch('/"));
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
