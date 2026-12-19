import {ANIMAL_ACTIONS} from './animal-actions-data.js';
import {openCharacterPreviewStream} from '../rendering/character-preview-stream.js';
import {decodeCharacterPreview} from '../rendering/decode-character-preview.js';

// The web package omits the authoring GLBs. Its texture-free model contains
// the same skin, skeleton and clips. Read it directly, even without Draw.
const sources=new Map();
export async function readPackagedPhysicsGlb(species,url){
 const stream=await openCharacterPreviewStream(url);
 try{
  if(stream.id!==species)throw Error('Physics model species mismatch');
  const bytes=await decodeCharacterPreview(await stream.loadPreview());
  return parsePhysicsGlb(bytes.buffer);
 }finally{stream.close();}
}

export async function loadWorkerPhysicsGlb(species){
 const url=ANIMAL_ACTIONS.animals[species]?.url;if(!url)throw Error('Unsupported physics species');
 if(import.meta.env?.PROD){
  // Per simulation Worker, on demand. Share only immutable bytes, never poses.
  if(!sources.has(species))sources.set(species,readPackagedPhysicsGlb(species,
   `/content/character-preview/${species}/package.json`).catch(error=>{sources.delete(species);throw error;}));
  return sources.get(species);
 }
 const response=await fetch(url);if(!response.ok)throw Error(`Physics GLB fetch: ${response.status}`);
 return parsePhysicsGlb(await response.arrayBuffer());
}

function parsePhysicsGlb(bytes){
 const view=new DataView(bytes);
 if(bytes.byteLength<28||view.getUint32(0,true)!==0x46546c67)throw Error('Invalid physics GLB');
 const jsonSize=view.getUint32(12,true),document=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,jsonSize)));
 return {view,document,binOffset:28+jsonSize};
}
