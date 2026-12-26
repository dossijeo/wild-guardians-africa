import {isNativeTexture} from './character-preview-package.js';
const cancelled=()=>new DOMException('Character preview cancelled','AbortError');

export function createCharacterPreviewDataClient({workerFactory=()=>new Worker(new URL('./character-preview-data-worker.js',import.meta.url),{type:'module'})}={}){
 if(typeof workerFactory!=='function')throw TypeError('Invalid character data worker factory');
 const worker=workerFactory(),sessions=new Map(),pending=new Map();let nextSession=1,nextRequest=1,closed=false,failure=null;
 function fail(error,voluntary=false){if(closed)return;closed=true;if(!voluntary)failure=error;for(const item of pending.values())item.reject(error);pending.clear();for(const item of sessions.values())item.signal?.removeEventListener('abort',item.onAbort);sessions.clear();worker.terminate();}
 worker.onerror=event=>fail(Error(event.message||'Character data worker failed'));worker.onmessageerror=()=>fail(Error('Character data transfer failed'));
 worker.onmessage=({data})=>{const item=pending.get(data?.id);if(!item||item.session!==data.session){if(data?.kind==='bitmap')data.result?.close?.();if(data?.kind==='bitmaps'&&Array.isArray(data.result))for(const entry of data.result)entry?.[1]?.close?.();if(data?.kind==='embedded-glb'&&Array.isArray(data.result?.images))for(const image of data.result.images)image?.close?.();return;}pending.delete(data.id);if(data.error){const error=Error(String(data.error.message??'Character data request failed'));error.name=String(data.error.name??'Error');item.reject(error);}else item.resolve(data.result);};
 function request(session,kind,extra={}){if(failure)return Promise.reject(failure);if(closed||!sessions.has(session))return Promise.reject(cancelled());const id=nextRequest++;return new Promise((resolve,reject)=>{pending.set(id,{session,resolve,reject});try{worker.postMessage({id,session,kind,...extra});}catch(error){pending.delete(id);reject(error);}});}
 function begin(url,signal,invalidMessage,invalidOptions=false){
  const target=typeof url==='string'?url:url instanceof URL?url.href:'';
  if((closed&&!failure)||!target||invalidOptions||signal!==undefined&&(typeof signal?.addEventListener!=='function'||typeof signal?.removeEventListener!=='function'))throw TypeError(invalidMessage);
  if(signal?.aborted)throw cancelled();
  if(failure)throw failure;
  const session=nextSession++,item={signal,ended:false,onAbort:()=>closeSession(session)};
  sessions.set(session,item);
  signal?.addEventListener('abort',item.onAbort,{once:true});
  if(signal?.aborted){closeSession(session);throw cancelled();}
  return {target,session,item};
 }
 function closeSession(session){const item=sessions.get(session);if(!item)return;item.ended=true;sessions.delete(session);item.signal?.removeEventListener('abort',item.onAbort);for(const [id,request] of pending)if(request.session===session){pending.delete(id);request.reject(cancelled());}if(!closed)try{worker.postMessage({id:nextRequest++,session,kind:'close'});}catch(error){fail(error);}}
 return {
  async loadNativeTexture(url,{signal,sha256,format='bc7',expand=false}={}){
   const {target,session}=begin(url,signal,'Invalid native KTX2 request', typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256));
   try{return await request(session,'native-ktx2',{url:target,sha256,format,...(expand?{expand:true}:{})});}finally{closeSession(session);}
  },
  async loadArrayBuffer(url,{signal}={}){
   const {target,session}=begin(url,signal,'Invalid binary request');
   try{return await request(session,'array-buffer',{url:target});}finally{closeSession(session);}
  },
  async loadBitmap(url,{signal}={}){
   const {target,session}=begin(url,signal,'Invalid bitmap request');
   try{return await request(session,'bitmap',{url:target});}finally{closeSession(session);}
  },
  async prepareEmbeddedGlb(url,{signal}={}){
   const {target,session}=begin(url,signal,'Invalid embedded GLB request');
   try{return await request(session,'embedded-glb',{url:target});}finally{closeSession(session);}
  },
  async open(url,{features=[],signal}={}){
   const {target,session,item}=begin(url,signal,'Invalid character data session', !Array.isArray(features));
   try{
    const sessionRequest=(kind,extra)=>item.ended||item.signal?.aborted?Promise.reject(cancelled()):request(session,kind,extra);const info=await sessionRequest('open',{url:target,features});if(item.ended||item.signal?.aborted)throw cancelled();if(failure)throw failure;if(!sessions.has(session))throw cancelled();const metadataIds=new WeakMap();
    return {id:info.id,variant:info.variant,async loadPreview(){return new Uint8Array(await sessionRequest('preview'));},async loadMetadata(){const result=await sessionRequest('metadata');metadataIds.set(result.metadata,result.metadataId);return result.metadata;},async loadTextures(metadata){const metadataId=metadataIds.get(metadata);if(!metadataId)throw Error('Invalid character texture request');const entries=await sessionRequest('textures',{metadataId});return new Map(entries.map(([path,buffer])=>[path,new Uint8Array(buffer)]));},...(info.variant==='webp'&&info.supportsBitmaps===true?{async loadBitmaps(metadata){const metadataId=metadataIds.get(metadata);if(!metadataId)throw Error('Invalid character texture request');return new Map(await sessionRequest('bitmaps',{metadataId}));}}:{}),...(isNativeTexture(info.variant)?{async loadCompressedTextures(metadata){const metadataId=metadataIds.get(metadata);if(!metadataId)throw Error('Invalid character texture request');return new Map(await sessionRequest('compressed',{metadataId}));}}:{}),close(){item.ended=true;closeSession(session);}};
   }catch(error){closeSession(session);throw error;}
  },
  dispose(){fail(Error('Character data worker disposed'),true);},
  status(){return {closed,sessions:sessions.size,pending:pending.size};},
 };
}
