// Imported by the Node/Playwright audit, not by product or the Worker.
// A single request is processed at a time; pointer input follows published,
// enabled Wild HUD coordinates. Never invoke product controls or submit here.
export async function installWildCampaignHiring(page,{timeout=15000}={}){
 let busy=false;
 await page.exposeBinding('__wildCampaignHire',async (_source,count)=>{
  if(busy)throw Error('Overlapping campaign hiring request');
  if(!Number.isSafeInteger(count)||count<0)throw Error('Invalid hiring count');
  busy=true;
  try{
   const click=async (id,screen='hiring')=>{
    const locator=page.locator('#wild-hud');
    await page.waitForFunction(({id,screen})=>{
     const canvas=document.querySelector('#wild-hud');if(canvas?.dataset.screen!==screen)return false;
     try{return JSON.parse(canvas.dataset.controls??'[]').some(row=>Array.isArray(row)&&row[0]===id&&Number.isFinite(row[1])&&Number.isFinite(row[2]));}catch{return false;}
    },{id,screen},{timeout});
    const point=await locator.evaluate((canvas,id)=>{
     if(canvas.dataset.screen!=='hiring')return null;
     try{const row=JSON.parse(canvas.dataset.controls??'[]').find(row=>row[0]===id);return row&&[row[1],row[2]];}catch{return null;}
    },id);
    if(!point||!point.every(Number.isFinite))throw Error(`Hiring control disappeared: ${id}`);
    await page.mouse.click(point[0],point[1]);

   };
   const waitForCount=value=>page.waitForFunction(count=>{
    const crew=JSON.parse(document.querySelector('#wild-hud')?.dataset.crew??'[]');
    return crew.length===4&&crew.every((n,i)=>n===(i===3?count:0));
   },value,{timeout});
   await click('hireClear');
   await waitForCount(0);
   // native-hud NPC_TYPES order: olderFemale is index 3.
   for(let i=0;i<count;i++){
    await click('crew-plus-3');await waitForCount(i+1);
   }
   await click('hireConfirm');
   await page.waitForFunction(()=>document.querySelector('#wild-hud')?.dataset.screen!=='hiring',null,{timeout});
  }finally{busy=false;}
 });
 await page.evaluate(()=>{
  const link=self.crewChannel=new BroadcastChannel('hire');
  link.onmessage=({data})=>{self.__wildCampaignHire(data).catch(error=>console.error('PILOT hiring UI '+error.stack));};
 });
}
