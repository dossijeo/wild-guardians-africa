// Offline conversion of world maps outside the original biomes/ground/far batches.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {NodeBasisEncoder} from 'ktx2-encoder';
import {packNativeBc7} from './experiments/pack_native_bc7.mjs';
import {assetUrl} from '../src/rendering/asset-url.js';

const json=name=>JSON.parse(readFileSync('public/content/'+name+'.json'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const maps=[
 ...json('villages').map(v=>[v.textures.color,true]),
 [json('walls').texture,true],[json('vfx').atlas,false,true],['/content/microevents/atlas.webp',false,true],
 ...Object.keys(json('far-vegetation').biomes).map(name=>['/assets/far-vegetation/'+name+'-hq-backdrop.webp',true,true]),
 ...['cliff_side-Diffuse.jpg','aerial_beach_01-color.png','aerial_beach_01-normal.png'].map(file=>['/assets/visual-lab/'+file,false]),
 ...['color','normal'].map(name=>['/assets/visual-lab/holly-fern-frond-20261023/'+name+'.png',name==='color',true]),
 ...['fern-day','fern-night','shadow-solar'].map(name=>['/assets/visual-lab/holly-fern-lod-20261023/'+name+'.png',name!=='shadow-solar',true])
];
const outputDir='content/ktx2-native/world';
mkdirSync(outputDir,{recursive:true});
const basis=await new NodeBasisEncoder().init();
const target=basis.transcoder_texture_format.cTFBC7_RGBA.value;
const records=[];
for(const [url,srgb,flipY=false] of maps){
 const source='public'+assetUrl(url),input=readFileSync(source),sourceSha256=digest(input);
 const {data:rgba,info:{width,height}}=await sharp(input).flip(flipY).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 if(width%4||height%4)throw Error('Unaligned image '+source);
 const encoder=new basis.BasisEncoder();
 let file;
 try{
  encoder.setCreateKTX2File(true);encoder.setUASTC(true);encoder.setPackUASTCFlags(2);
  encoder.setKTX2UASTCSupercompression(false);encoder.setCheckForAlpha(true);
  encoder.setKTX2AndBasisSRGBTransferFunc(srgb);encoder.setPerceptual(srgb);encoder.setMipSRGB(srgb);
  encoder.setMipGen(true);encoder.setMipSmallestDimension(1);
  if(encoder.setSliceSourceImage(0,new Uint8Array(rgba),width,height,0)===false)throw Error(source);
  const bytes=new Uint8Array(Math.ceil(width*height*16/3)+65536);
  const size=encoder.encode(bytes);if(!size)throw Error('Encoding failed '+source);
  file=new basis.KTX2File(bytes.subarray(0,size));
 }finally{encoder.delete();}
 const levels=[];
 try{
  if(!file.isValid()||file.isSRGB()!==srgb||!file.startTranscoding())throw Error('Invalid UASTC '+source);
  for(let l=0;l<file.getLevels();l++){
   const data=new Uint8Array(file.getImageTranscodedSizeInBytes(l,0,0,target));
   if(!file.transcodeImage(data,l,0,0,target,0,-1,-1))throw Error('Conversion failed '+source);
   levels.push({data,width:Math.max(width>>l,1),height:Math.max(height>>l,1)});
  }
 }finally{file.close();file.delete();}
 const bytes=packNativeBc7({width,height,colorSpace:srgb?'srgb':'srgb-linear',levels});
 const outputSha256=digest(bytes),output=outputDir+'/'+outputSha256+'.ktx2';
 writeFileSync(output,bytes);
 records.push({source,sourceSha256,width,height,kind:srgb?'color':'data',flipY,output,outputSha256});
 console.log(source,width,height,bytes.length);
}
writeFileSync(outputDir+'/maps.json',JSON.stringify({records},null,2)+'\n');
