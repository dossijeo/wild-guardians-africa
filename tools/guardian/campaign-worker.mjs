// Bundle the same Worker entry as the WebGPU client. Only the browser I/O
// (module URL, local asset fetch and MessagePort) is supplied by Node.
export async function openCampaignWorker(initial,session='campaign',binary=null){
 const {createHash}=await import('node:crypto');
 const {build}=await import('esbuild');
 const {Worker}=await import('node:worker_threads');
 const {createSimulationAuthorityClient}=await import('../../src/simulation/simulation-authority-client.js');
 const plugin={name:'wasm-url',setup(builder){
  builder.onResolve({filter:/\.wasm\?url$/},()=>({path:'wasm-url',namespace:'test-url'}));
  builder.onLoad({filter:/.*/,namespace:'test-url'},()=>({contents:'export default "wild-engine.wasm"',loader:'js'}));
 }};
 const bundle=await build({entryPoints:['src/simulation/simulation-authority-worker.js'],bundle:true,write:false,platform:'node',format:'iife',define:{'import.meta.env':'{"DEV":false}', 'import.meta.url':'"file:///simulation-authority-worker.js"'},plugins:[plugin]});
 const shim=`const {parentPort,workerData}=require('node:worker_threads');const {readFileSync}=require('node:fs');
 globalThis.self=globalThis;
 globalThis.fetch=async path=>new Response(path==='wild-engine.wasm'&&workerData ? workerData : readFileSync(path==='wild-engine.wasm'?'src/world/wild-engine/spatial-savanna.wasm':'public'+path));
 globalThis.postMessage=(value,transfer)=>parentPort.postMessage(value,transfer);
 globalThis.close=()=>parentPort.close();
 ${bundle.outputFiles[0].text}
 parentPort.on('message',data=>self.onmessage({data}));`;
 function workerFactory(){
  const thread=new Worker(shim,{eval:true,workerData:binary});
  const wrapper={postMessage:(data,transfer)=>thread.postMessage(data,transfer),terminate:()=>thread.terminate()};
  thread.on('message',data=>wrapper.onmessage?.({data}));
  thread.on('error',error=>wrapper.onerror?.({message:error.message}));
  return wrapper;
 }
 const client=createSimulationAuthorityClient({...initial,session,workerFactory,
  nativeAuthorityCheckpoints:true,presentation:'none',dynamicPhysics:true});
 try{await client.ready;}catch(error){client.dispose();throw error;}
 return {client,authorityBundleSha256:createHash('sha256').update(bundle.outputFiles[0].contents).digest('hex'),submit:command=>client.submit(command).result,dispose:()=>client.dispose()};
}
