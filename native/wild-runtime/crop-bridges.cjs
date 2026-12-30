'use strict';
// CULT V4 uses dual topology. Keep POSITION and indices intact. Five finite
// float words replace N.xyz and UV.xy on bridge meshes only, retaining the
// same WGL, geometry streaming and vertex layouts as the other world props.
const ids = ['maiz','algodon','girasol','platano','sorgo','mijo','yuca','batata'];
const marks = [.065,.27,.53,.78,1];

function dimensions(doc, crops) {
  const rows = new Array(40);
  for (const {extras:m} of doc.nodes) {
    if (!m?.crop) continue;
    const k = ids.indexOf(m.crop), i = m.stage - 1;
    if (k < 0 || !Number.isInteger(i) || i < 0 || i > 4 || m.cropIndex !== k ||
        !(m.height > .1 && m.foliageRadius > 0) || rows[5*k+i]) throw Error('Invalid crop stage');
    const seconds = crops.find(c=>c.id===m.crop)?.growth_seconds;
    if (!(seconds > 0)) throw Error('Missing crop duration');
    const width = i < 4 ? Math.min(.34,2/((marks[i+1]-marks[i])*seconds)) : 0;
    rows[5*k+i] = 'float3(' + [m.height,m.foliageRadius,width].map(x=>x.toFixed(9)).join(',') + ')';
  }
  if (rows.filter(Boolean).length !== 40) throw Error('Incomplete stage table');
  // Avoid a dynamically indexed array: DXC emitted an unconditional
  // 480-byte function-local store for every vertex, even static scenery.
  function choose(start, count, indent) {
    if (count===1)
      return rows.slice(start*5,start*5+5).map((value,i)=>indent+'s'+i+'='+value+';').join('\n');
    const mid=start+count/2;
    return [indent+'[branch] if(species<'+mid+'u){',choose(start,count/2,indent+'    '),
            indent+'}else{',choose(mid,count/2,indent+'    '),indent+'}'].join('\n');
  }
  return choose(0,8,'    ');
}
function quant(value, n) {
  if (!(value>=-.00001 && value<=1.00001)) throw Error('CULT V4 attribute outside quantization range');
  return Math.max(0,Math.min(n,Math.round(value*n)));
}
function root(a, i) {
  return quant(a.get(i,0)+.5,510) | (quant(a.get(i,1)*.5,2047)<<9) | (quant(a.get(i,2)+.5,510)<<20);
}
function spin(a, i) {
  // Store the three smaller components. Restore the positive-w convention
  // after decoding so the interpolation from identity follows the short arc.
  let k=0;
  for (let j=1;j<4;++j) if (Math.abs(a.get(i,j))>Math.abs(a.get(i,k))) k=j;
  const sign = a.get(i,k)<0 ? -1 : 1;
  let word=k<<27;
  for (let j=1;j<=3;++j) {
    const v=a.get(i,(k+j)%4)*sign;
    word |= quant(.5+v*Math.SQRT1_2,510)<<((j-1)*9);
  }
  return word;
}
function normal(n, part, i) {
  const x=n.get(i,0), y=n.get(i,1), z=n.get(i,2);
  const length=Math.abs(x)+Math.abs(y)+Math.abs(z);
  const u=z>=0?x/length:(1-Math.abs(y/length))*(x<0?-1:1);
  const v=z>=0?y/length:(1-Math.abs(x/length))*(y<0?-1:1);
  const role=part.get(i,0), kind=part.get(i,1);
  if (![0,1].includes(role) || ![0,1,2].includes(kind)) throw Error('Unknown crop part');
  const phase=quant(.5+part.get(i,2)/1.3,62);
  return quant(.5+.5*u,1023) | (quant(.5+.5*v,1023)<<10) | (role<<20) | (kind<<21) | (phase<<23);
}
function finiteWord(word) {
  // 28 payload bits and a sign bit. The exponent is never zero or 255.
  return 0x30000000 | (word & 0x0fffffff) | ((word & 0x10000000)<<3);
}
function channels(data) {
  const code=new Uint32Array(5), floats=new Float32Array(code.buffer);
  let cached=-1;
  function get(i,k) {
    if (cached!==i) {
      code[0]=finiteWord(normal(data.NORMAL,data._APART,i));
      code[1]=finiteWord(root(data._AROOT,i));
      code[2]=finiteWord(root(data._APEERROOT,i));
      code[3]=finiteWord(spin(data._ASPIN,i));
      code[4]=finiteWord(quant(data.TEXCOORD_0.get(i,0),16383) | (quant(data.TEXCOORD_0.get(i,1),16383)<<14));
      cached=i;
    }
    return floats[k];
  }
  const count=data.POSITION.count;
  return [{count,get},{count,get:(i,k)=>get(i,k+3)}];
}
function appendBridges(glb, meshes, append) {
  const seen=new Set();
  for (const node of glb.doc.nodes) {
    const index=node.extras?.bridgeIndex;
    if (!Number.isInteger(index)||index<0||index>=32||seen.has(index)) throw Error('Invalid bridge index');
    seen.add(index);
    const k=Math.floor(index/4), i=index%4, a=5*k+i;
    if (node.extras.a!==a||node.extras.b!==a+1) throw Error('Bridge endpoints changed');
    const name='crop:'+ids[k]+':', mesh=meshes.find(x=>x.name===name+(i+1));
    if (!mesh||mesh.textureId!==meshes.find(x=>x.name===name+(i+2))?.textureId)
      throw Error('Bridge requires an atlas shared by both stages');
    const parts=glb.doc.meshes[node.mesh].primitives;
    if (parts.length!==1||parts[0].mode!==4) throw Error('Unexpected bridge topology');
    const p=parts[0], attrs={};
    for (const [key,type] of Object.entries({POSITION:'VEC3',NORMAL:'VEC3',TEXCOORD_0:'VEC2',
         _AROOT:'VEC3',_APEERROOT:'VEC3',_ASPIN:'VEC4',_APART:'VEC4'})) {
      attrs[key]=glb.accessor(p.attributes[key],type);
      if (attrs[key].count!==attrs.POSITION.count) throw Error('Mismatched bridge channels');
    }
    append(name+'b'+(i+1),attrs.POSITION,...channels(attrs),glb.accessor(p.indices,'SCALAR'),mesh.textureId);
  }
  if (seen.size!==32) throw Error('Missing growth bridge');
}
module.exports={appendBridges,channels,dimensions};
