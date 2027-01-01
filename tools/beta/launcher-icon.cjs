// Export the adaptive Android vector artwork into Windows resources and a Play listing icon.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const repo = path.resolve(__dirname, '../..');
const runtime = path.join(repo, 'native/wild-runtime');
const res = path.join(runtime, 'android/app/src/main/res/drawable');
const target = path.join(runtime, 'windows/guardians.ico');
const store = path.join(repo, 'beta/google-play/icono-512.png');
const attrs = tag => Object.fromEntries([...tag.matchAll(/android:(\w+)="([^"]+)"/g)].map(m=>[m[1],m[2]]));
let next = 0;
function layer(name) {
    const xml = fs.readFileSync(path.join(res, 'ic_launcher_'+name+'.xml'), 'utf8');
    const group = xml.match(/<group[^>]*>/);
    const paths = [...xml.matchAll(/<path\b([^>]*?)(?:\/>|>([\s\S]*?)<\/path>)/g)];
    if (paths.length !== (name === 'foreground' ? 33 : 4)) throw Error('Review vector path count');
    let body = '';
    for (const [,tag,child] of paths) {
        const a = attrs(tag);
        let fill = a.fillColor || 'none';
        if (child) {
            const g = attrs(child.match(/<gradient[^>]*>/)[0]);
            const id = 'g'+(++next);
            body += '<defs><linearGradient gradientUnits="userSpaceOnUse" id="'+id+'" x1="'+g.startX+
              '" y1="'+g.startY+'" x2="'+g.endX+'" y2="'+g.endY+'">'+
              [g.startColor,g.centerColor,g.endColor].map((c,i)=>'<stop offset="'+i/2+'" stop-color="'+c+'"/>').join('')+
              '</linearGradient></defs>';
            fill = 'url(#'+id+')';
        }
        const stroke = a.strokeColor ? ' stroke="'+a.strokeColor+'" stroke-width="'+a.strokeWidth+
          '" stroke-linecap="'+a.strokeLineCap+'" stroke-linejoin="'+a.strokeLineJoin+'"' : '';
        body += '<path d="'+a.pathData+'" fill="'+fill+'"'+stroke+'/>';
    }
    if (!group) return body;
    const g = attrs(group[0]);
    return '<g transform="rotate('+g.rotation+' '+g.pivotX+' '+g.pivotY+')">'+body+'</g>';
}
const layers = layer('background')+layer('foreground');
if (next !== 9 || /undefined|#[a-fA-F0-9]{8}/.test(layers)) throw Error('Unsupported vector style');
function artwork(rounded) {
    const mask = rounded ? '<clipPath id="frame"><rect x="18" y="18" width="72" height="72" rx="15"/></clipPath>' : '';
    return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="18 18 72 72">'+
        mask+(rounded?'<g clip-path="url(#frame)">':'<g>')+layers+'</g></svg>');
}
async function bitmap(side) {
    const rgba = await sharp(artwork(true)).resize(side,side).ensureAlpha().raw().toBuffer();
    const stride = Math.ceil(side/32)*4;
    const image = Buffer.alloc(40+rgba.length+stride*side);
    image.writeUInt32LE(40,0);
    image.writeUInt32LE(side,4);
    image.writeUInt32LE(side*2,8);
    image.writeUInt16LE(1,12);
    image.writeUInt16LE(32,14);
    image.writeUInt32LE(rgba.length,20);
    for(let y=0;y<side;y++) for(let x=0;x<side;x++) {
        const a = 4*((side-1-y)*side+x), b = 40+4*(y*side+x);
        image[b]=rgba[a+2]; image[b+1]=rgba[a+1]; image[b+2]=rgba[a]; image[b+3]=rgba[a+3];
        if (!rgba[a+3]) image[40+rgba.length+y*stride+(x>>3)] |= 128>>(x%8);
    }
    return image;
}
function deliver(file,data) {
    if (process.argv.includes('--check')) {
        if(!fs.readFileSync(file).equals(data)) throw Error('Re-export '+path.basename(file));
        return;
    }
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file,data);
}
async function main() {
    const sizes=[16,20,24,32,40,48,64,96,128,256];
    const head=Buffer.alloc(6+16*sizes.length);
    head.writeUInt16LE(1,2);
    head.writeUInt16LE(sizes.length,4);
    let offset=head.length;
    const images=[];
    for(const [i,n] of sizes.entries()) {
        const frame=await bitmap(n), row=6+16*i;
        head[row]=head[row+1]=n&255;
        head.writeUInt16LE(1,row+4);
        head.writeUInt16LE(32,row+6);
        head.writeUInt32LE(frame.length,row+8);
        head.writeUInt32LE(offset,row+12);
        images.push(frame);
        offset+=frame.length;
    }
    deliver(target,Buffer.concat([head,...images]));
    deliver(store,await sharp(artwork(false)).resize(512,512).ensureAlpha().png().toBuffer());
}
module.exports = {artwork};
if (require.main === module) main().catch(e=>{ console.error(e);process.exitCode=1; });
