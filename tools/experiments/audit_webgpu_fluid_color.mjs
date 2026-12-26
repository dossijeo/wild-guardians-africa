import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import sharp from 'sharp';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const base=process.env.QA_BASE_URL??'http://127.0.0.1:5173';
const folder=process.env.QA_CAPTURE_DIR??'.cache/webgpu-fluid-color';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({channel:process.env.QA_BROWSER??'msedge',args:['--enable-unsafe-webgpu']});
try {
 for(const kind of ['water','lava']){
  const samples=[];
  for(const backend of ['gl','gpu']){
   const page=await browser.newPage({viewport:{width:256,height:192}});
   await page.route(base+'/fluid-probe',r=>r.fulfill({contentType:'text/html',body:'<style>*{margin:0}</style><canvas width="256" height="192"></canvas>'}));
   await page.goto(base+'/fluid-probe');
   await page.addScriptTag({type:'module',url:base+'/tests/browser/webgpu-fluid-color.js'});
   await page.waitForFunction(()=>window.renderFluid);
   const meta=await page.evaluate(([kind,backend])=>renderFluid(kind,backend),[kind,backend]);
   const bytes=await page.screenshot({path:join(folder,kind+'-'+backend+'.png')});
   samples.push(await sharp(bytes).removeAlpha().raw().toBuffer());
   console.log(kind,backend,meta);
   await page.close();
  }
  const [reference,candidate]=samples;
  let error=0,refSum=0,candidateSum=0;
  for(let i=0;i<reference.length;i++){
   error+=Math.abs(reference[i]-candidate[i]);refSum+=reference[i];candidateSum+=candidate[i];
  }
  const count=reference.length;
  console.log(JSON.stringify({kind,mean:[refSum/count,candidateSum/count],mae:error/count}));
  if(error/count>1)throw Error(kind+' display transfer differs by more than one mean RGB level');
 }
}finally{await browser.close();}
