// Offline conversion of world maps outside the original biomes/ground/far batches.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {encodeNativeTexture} from './encode-native-texture.mjs';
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
const records=[];
for(const [url,srgb,flipY=false] of maps){
 const source='public'+assetUrl(url),input=readFileSync(source),sourceSha256=digest(input);
 const {bytes,width,height}=await encodeNativeTexture(input,{source,srgb,flipY,format:'bc7'});
 const outputSha256=digest(bytes),output=outputDir+'/'+outputSha256+'.ktx2';
 writeFileSync(output,bytes);
 records.push({source,sourceSha256,width,height,kind:srgb?'color':'data',flipY,output,outputSha256});
 console.log(source,width,height,bytes.length);
}
writeFileSync(outputDir+'/maps.json',JSON.stringify({records},null,2)+'\n');
