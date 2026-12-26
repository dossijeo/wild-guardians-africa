import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const bundle=JSON.parse(read('public/content/fonts.json'));
function table(bytes,tag){for(let i=0;i<bytes.readUInt16BE(4);i++){const at=12+i*16;if(bytes.toString('ascii',at,at+4)===tag)return bytes.subarray(bytes.readUInt32BE(at+8),bytes.readUInt32BE(at+8)+bytes.readUInt32BE(at+12));}return null;}
function names(bytes){const data=table(bytes,'name'),out=new Map(),strings=data.readUInt16BE(4);for(let i=0;i<data.readUInt16BE(2);i++){const at=6+i*12,platform=data.readUInt16BE(at);if(platform!==0&&platform!==3)continue;const id=data.readUInt16BE(at+6),length=data.readUInt16BE(at+8),offset=strings+data.readUInt16BE(at+10);let text='';for(let p=offset;p<offset+length;p+=2)text+=String.fromCharCode(data.readUInt16BE(p));if(!out.has(id)||data.readUInt16BE(at+4)===0x409)out.set(id,text);}return out;}

test('supplied font bytes identify actual families, licenses and variable weight ranges',()=>{
 assert.equal(bundle.fonts.length,3);
 for(const font of bundle.fonts){
  const bytes=read('public'+font.data.url),name=names(bytes),hash=createHash('sha256').update(bytes).digest('hex');
  assert.ok(font.data.url.includes(hash));assert.equal(bytes.length,font.bytes);assert.equal(name.get(16)??name.get(1),font.family);
  assert.equal(name.get(13),font.license);assert.equal(name.get(14),font.licenseURL);assert.equal(name.get(0),font.copyright);
  const fvar=table(bytes,'fvar');
  if(font.weightRange){assert.ok(fvar);const start=fvar.readUInt16BE(4),size=fvar.readUInt16BE(10);let weight;for(let i=0;i<fvar.readUInt16BE(8);i++){const at=start+i*size;if(fvar.toString('ascii',at,at+4)==='wght')weight=[fvar.readInt32BE(at+4)/65536,fvar.readInt32BE(at+12)/65536];}assert.deepEqual(weight,[200,800]);assert.deepEqual(weight,font.weightRange);}
  else assert.equal(fvar,null);
  assert.equal(table(bytes,'post').readInt32BE(4)/65536,font.style==='italic'?-8:0);
 }
});

test('Banga normal and italic expose independent 200–800 faces and full bundled notices',()=>{
 const main=read('src/app/main.js').toString();
 assert.ok(main.includes('new FontFace('));
 for(const font of bundle.fonts){
  const hash=font.data.url.split('/').pop().split('.')[0];
  const face=[font.family,hash,font.weightRange?'200 800':'400',font.style];
  assert.ok(main.includes(face.map(value=>"'"+value+"'").join(',')));
 }
 for(const [name,text] of Object.entries(bundle.licences)){assert.equal(read(`public/licenses/${name}.txt`).toString().replace(/\r\n/g,'\n'),text.replace(/\r\n/g,'\n'));}
 assert.ok(bundle.licences.ga.includes('SIL OPEN FONT LICENSE Version 1.1'));assert.ok(bundle.licences.banga.includes('SIL OPEN FONT LICENSE Version 1.1'));
});

test('Wild UI uses approved families and exposes the bundled notices',()=>{
 const skin=read('src/ui/wild-ui/skin.js').toString(),menu=read('src/ui/wild-ui/menu.js').toString();
 for(const family of ['Banga','Ga Maamli'])assert.ok(skin.includes(family));
 for(const notice of ['ga','banga','bangaAuthors'])assert.ok(menu.includes("'"+notice+"'"));
 assert.ok(read('src/ui/wild-ui/index.js').toString().includes("'./licenses/'+id+'.txt'"));
});
