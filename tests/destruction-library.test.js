import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {UNUSED_LAB_MODELS} from '../tools/web-package.mjs';

const read = path => JSON.parse(readFileSync(new URL('../'+path,import.meta.url)));
test('Both destruction labs and the progressive game previews share the active house catalogue',()=>{
 const {buildings}=read('public/content/destruction.json');
 const {destruction}=read('public/library/manifest.json');
 const models=read('content/manifests/web-assets.json').records;
 const masters=read('content/manifests/destruction-native.json').buildings;
 assert.ok(buildings.length>0);
 for(const {dataId,culture,url} of buildings){
  assert.equal(destruction.payloads.find(row=>row.id===dataId)?.url,url);
  const source=url.slice(1);
  assert.ok(!UNUSED_LAB_MODELS.has(source));
  const preview=read('public/content/structure-preview/center-'+culture+'/package.json');
  assert.equal(models.find(entry=>entry.source===source)?.runtime,preview.sourceModel);
 }
 for(const {url} of masters)if(!buildings.some(b=>b.url===url))
  assert.ok(UNUSED_LAB_MODELS.has(url.slice(1)));
});
