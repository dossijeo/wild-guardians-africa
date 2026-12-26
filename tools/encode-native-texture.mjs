import sharp from 'sharp';
import {NodeBasisEncoder} from 'ktx2-encoder';
import {packNative4x4} from './experiments/pack_native_bc7.mjs';

// Offline only. Generate both targets from authored pixels with identical mip settings.
let init;
export async function encodeNativeTexture(input,{source,srgb,flipY=false,format}){
 const basis=await (init??=new NodeBasisEncoder().init());
 const targets=basis.transcoder_texture_format;
 const target=(format==='astc'?targets.cTFASTC_4x4_RGBA:targets.cTFBC7_RGBA).value;
 const {data:rgba,info:{width,height}}=await sharp(input).flip(flipY).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 if(width%4||height%4)throw Error('Unaligned image '+source);
 const encoder=new basis.BasisEncoder();
 let file;
 try{
  encoder.setDebug(false);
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
 const bytes=packNative4x4({width,height,colorSpace:srgb?'srgb':'srgb-linear',levels},format);
 return {bytes,width,height};
}
