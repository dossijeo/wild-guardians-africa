import {createServer} from 'vite';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const {chromium}=createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_CORE??'.cache/microevent-qa/node_modules/playwright-core'));
const snapshot=gunzipSync(readFileSync('tests/fixtures/gran-rio712-pressure-center-strike.json.gz')).toString();
const server=await createServer({cacheDir:'.cache/astra-vite-motion',optimizeDeps:{noDiscovery:true,include:['three','three/webgpu','three/tsl','three/src/math/Matrix4.js','three/src/math/Vector3.js','three/src/constants.js','three/src/math/Frustum.js','three/src/nodes/core/NodeUtils.js','three/src/math/Quaternion.js','three/addons/libs/ktx-parse.module.js']},server:{host:'127.0.0.1',port:5374,hmr:false},
 plugins:[{name:'audit',configureServer(s){s.middlewares.use('/probe.html',(_,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><link rel="icon" href="data:,"><title>Animal motion</title>');});}}]});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu']});
 const page=await browser.newPage();
 page.on('pageerror',e=>console.error(e.message));
 page.on('console',e=>{if(e.type()==='error')console.error(e.text().slice(0,600));});
 await page.goto(server.resolvedUrls.local[0]+'probe.html');
 const result=await page.evaluate(async data=>Promise.race([
  new Promise((resolve,reject)=>{
   const worker=new Worker('/tests/browser/animal-motion-webgpu.js',{type:'module'});
   worker.onmessage=({data})=>{worker.terminate();if(data.error)reject(Error(data.error));else resolve(data.result);};
   worker.onerror=event=>reject(Error(event.message));
   worker.postMessage(data);
  }),
  new Promise((_,reject)=>setTimeout(()=>reject(Error('Motion audit timed out')),90000))
 ]),snapshot);
 console.log(JSON.stringify(result,null,2));
}finally{await browser?.close();await server.close();}
