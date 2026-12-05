import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import sharp from 'sharp';

const root=process.argv[2]??'docs/qa/visual-parity-20261203';
const dir=join(root,'scenes');
const water=new Set(['gran-canon','manglares','gran-rio','sabana']);
const names={desierto:'Desierto',sabana:'Sabana','gran-rio':'Gran Río',manglares:'Manglares','gran-canon':'Gran Cañón',volcanes:'Volcanes'};
const periods={day:'Día',twilight:'Atardecer',night:'Noche'};
const lut=Array.from({length:256},(_,i)=>{const a=i/255;return a<=.04045?a/12.92:((a+.055)/1.055)**2.4;});
const round=x=>Number(x.toFixed(5));
async function compare(a,b,region){
 const files=[a,b].map(x=>join(dir,x));
 const [gl,gpu]=await Promise.all(files.map(async p=>JSON.parse(await readFile(p+'.json','utf8'))));
 if(gl.sha256!==gpu.sha256||['position','target','time','elapsed','quality'].some(k=>JSON.stringify(gl.state[k])!==JSON.stringify(gpu.state[k])))throw Error('Mismatched inputs: '+a+' / '+b);
 if(gl.pose.backend!=='gl'||gpu.state.backend!=='WebGPU'||gl.errors.length||gpu.errors.length||!gpu.state.sky.ready||!gpu.state.resident)throw Error('Incomplete scene: '+b);
 const [x,y]=await Promise.all(files.map(async path=>{let im=sharp(path+'.png');if(region)im=im.extract(region);return im.removeAlpha().raw().toBuffer();}));
 if(!x.length||x.length!==y.length)throw Error('Mismatched dimensions');
 let total=0,lx=0,ly=0,dy=0;const channelDiff=Array(256).fill(0);
 for(let i=0;i<x.length;i+=3){
  for(let k=0;k<3;k++){const d=Math.abs(x[i+k]-y[i+k]);channelDiff[d]++;total+=d;}
  const a=lut[x[i]]*.2126+lut[x[i+1]]*.7152+lut[x[i+2]]*.0722;
  const b=lut[y[i]]*.2126+lut[y[i+1]]*.7152+lut[y[i+2]]*.0722;
  lx+=a;ly+=b;dy+=Math.abs(a-b);
 }
 let cum=0;const p95=channelDiff.findIndex(n=>(cum+=n)>=x.length*.95),n=x.length/3;
 return {reference:a,candidate:b,region,meanAbsRGB8:round(total/x.length),p95AbsRGB8:p95,meanLinearY:[round(lx/n),round(ly/n)],meanAbsLinearY:round(dy/n),resident:gpu.state.resident};
}
await mkdir(root,{recursive:true});
const result={scenePairs:{},nativeSaveComparisons:{},regions:{}};
const label=(s,w=800,h=30)=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#202327"/><text x="12" y="21" font-family="Arial" font-size="16" fill="white">'+s+'</text></svg>');
for(const [phase,hour] of Object.entries(periods)){
 const layers=[];let row=0;
 for(const [biome,title] of Object.entries(names)){
  const a=biome+'-gl-'+phase,b=biome+'-gpu-'+phase+'-art';
  (result.scenePairs[biome]??={})[phase]=await compare(a,b);
  layers.push({input:label(title+' · '+hour+' · WebGL',384),left:0,top:row},{input:label('WebGPU',384),left:384,top:row});row+=30;
  for(const [i,p] of [a,b].entries())layers.push({input:await sharp(join(dir,p+'.png')).resize(384,236).toBuffer(),left:i*384,top:row});
  row+=236;
 }
 await sharp({create:{width:768,height:row,channels:3,background:'#202327'}}).composite(layers).jpeg({quality:90}).toFile(join(root,phase+'.jpg'));
}
for(const biome of Object.keys(names)){
 const ref=biome+'-gl-current';
 result.nativeSaveComparisons[biome]={before:await compare(ref,biome+'-gpu-current'),after:await compare(ref,biome+(water.has(biome)?'-gpu-water':'-gpu-art'))};
}
for(const [key,biome,roi] of [['arena','desierto',[30,290,100,140]],['aldea','desierto',[192,200,138,130]],['canal','gran-canon',[420,240,45,38]]]){
 const region={left:roi[0],top:roi[1],width:roi[2],height:roi[3]};
 result.regions[key]={before:await compare(biome+'-gl-current',biome+'-gpu-current',region),after:await compare(biome+'-gl-current',biome+(water.has(biome)?'-gpu-water':'-gpu-art'),region)};
}
const region={left:420,top:240,width:45,height:38};
result.regions.canal.sinPanorama=await compare('gran-canon-gl-current','gran-canon-gpu-art',region);
const cards=[];let y=0;
for(const [biome,title] of Object.entries(names)){
 const rows=result.nativeSaveComparisons[biome];
 const namesAndSources=[['WebGL',rows.after.reference],['WebGPU inicial',rows.before.candidate],['WebGPU actual',rows.after.candidate]];
 for(const [i,[header,source]] of namesAndSources.entries()){
  cards.push({input:label(title+' · '+header,384),left:i*384,top:y});
  cards.push({input:await sharp(join(dir,source+'.png')).resize(384,236).toBuffer(),left:i*384,top:y+30});
 }
 y+=266;
}
await sharp({create:{width:1152,height:y,channels:3,background:'#202327'}}).composite(cards).jpeg({quality:90}).toFile(join(root,'before-after.jpg'));
await writeFile(join(root,'metrics.json'),JSON.stringify(result,null,2)+'\n');
