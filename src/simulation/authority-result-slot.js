import {validAuthorityDispatchTicket} from './authority-dispatch-fence.js';

const HEADER_BYTES=2*Int32Array.BYTES_PER_ELEMENT;
const CAPACITY=128*1024;
const unsupported=Symbol('unsupported authority result');

// Only exact JSON values can use the slot. The ordinary structured-clone
// transport still carries full snapshots, large deltas and binary payloads.
function encode(result){
 let units=0;
 const seen=new WeakSet();
 return JSON.stringify(result,function(key,value){
  units+=key.length+1+(typeof value==='string'?value.length:0);
  if(units>CAPACITY||this[key]!==value||typeof value==='undefined'||typeof value==='bigint'||
     typeof value==='symbol'||typeof value==='function'||typeof value==='number'&&(!Number.isFinite(value)||Object.is(value,-0)))
   throw unsupported;
  if(value&&typeof value==='object'){
   const prototype=Object.getPrototypeOf(value);
   if(seen.has(value)||(Array.isArray(value)?Object.keys(value).length!==value.length:
      prototype!==Object.prototype&&prototype!==null))throw unsupported;
   seen.add(value);
  }
  return value;
 });
}

function canStage(result){
 // Terrain and world-resource commits have separate ordered channel data.
 return result?.snapshotDelta!==undefined&&result.authorityRecovery?.running===true&&
  result.terrainChanged===false&&result.terrainCheckpoint===undefined&&result.nativeWorldResources===undefined;
}

export function createAuthorityResultSlot(buffer=new SharedArrayBuffer(HEADER_BYTES+CAPACITY)){
 if(!(buffer instanceof SharedArrayBuffer)||buffer.byteLength!==HEADER_BYTES+CAPACITY)
  throw TypeError('Invalid authority result slot');
 const header=new Int32Array(buffer,0,2),bytes=new Uint8Array(buffer,HEADER_BYTES);
 const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
 return {
  buffer,
  write(ticket,result){
   if(!validAuthorityDispatchTicket(ticket)||!canStage(result))return false;
   let json;
   try{json=encode(result);}
   catch{return false;}
   if(json.length>CAPACITY)return false;
   const encoded=encoder.encode(json);
   if(encoded.length>CAPACITY)return false;
   // The next command cannot be posted until the receiver consumes this
   // result. Clearing the stamp also protects readers during a partial write.
   Atomics.store(header,0,0);
   bytes.set(encoded);
   Atomics.store(header,1,encoded.length);
   Atomics.store(header,0,ticket);
   return true;
  },
  read(ticket,session,sequence){
   if(!validAuthorityDispatchTicket(ticket)||Atomics.load(header,0)!==ticket)return null;
   const count=Atomics.load(header,1);
   if(count<1||count>CAPACITY)throw Error('Invalid shared authority result length');
   const copy=bytes.slice(0,count);
   if(Atomics.load(header,0)!==ticket)return null;
   const result=JSON.parse(decoder.decode(copy));
   if(result?.kind!=='result'||result.session!==session||result.sequence!==sequence||!canStage(result)||result.authorityRecovery.base!==sequence)
    throw Error('Invalid shared authority result identity');
   return result;
  }
 };
}
