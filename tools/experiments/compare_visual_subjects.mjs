import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import sharp from 'sharp';

const dir=process.argv[2]??'docs/qa/visual-parity-20261203/subjects';
const {subjects}=JSON.parse(await readFile(join(dir,'measurements.json'),'utf8'));
const linear=Array.from({length:256},(_,byte)=>{
 const c=byte/255;
 return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
});
const luma=(pixels,i)=>.2126*linear[pixels[i]]+.7152*linear[pixels[i+1]]+.0722*linear[pixels[i+2]];
const marked=(data,i)=>data[i]>=250&&data[i+1]<=5&&data[i+2]>=250;

async function panel(path,left,width,height){
 return sharp(path).extract({left,top:0,width,height}).removeAlpha().raw().toBuffer();
}
for(const [subject,{rect:{width,height}}] of Object.entries(subjects)){
 const frames=join(dir,subject+'.webp'),masks=join(dir,subject+'-masks.webp');
 const [gl,before,after,glMask,gpuMask]=await Promise.all([
  panel(frames,0,width,height),panel(frames,width,width,height),panel(frames,2*width,width,height),
  panel(masks,0,width,height),panel(masks,width,width,height)
 ]);
 const offsets=[0,-3,3,-3*width,3*width];
 let count=0,yGL=0,yBefore=0,yAfter=0,errorBefore=0,errorAfter=0;
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const i=3*(y*width+x);
  if(!offsets.every(d=>marked(glMask,i+d)&&marked(gpuMask,i+d)))continue;
  count++;
  yGL+=luma(gl,i);yBefore+=luma(before,i);yAfter+=luma(after,i);
  for(let c=0;c<3;c++){
   errorBefore+=Math.abs(before[i+c]-gl[i+c]);
   errorAfter+=Math.abs(after[i+c]-gl[i+c]);
  }
 }
 if(!count)throw Error('Empty common mask for '+subject);
 console.log(JSON.stringify({subject,count,maeBefore:errorBefore/(count*3),maeAfter:errorAfter/(count*3),
  luminance:{webgl:yGL/count,before:yBefore/count,after:yAfter/count}}));
}
