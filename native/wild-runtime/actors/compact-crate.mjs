import {createHash} from 'node:crypto';

// Only the original untextured, rigid components have these grids. Preserve
// replacement meshes and any future textured variants until reviewed.
const sources = new Map([
  [7, '97ba9014d340fb9a325c3b3b2e05358ddecaeed4d3d02253bb82d84405777c2a'],
  [8, 'ac92760bc9e9a8c1babd435489730dbcfe4c6bc252e0a5721ce88984457b1404'],
  [9, 'd662ec1d9ac244b724551ac5d74572a94b7ba1ea2d4fd9a3cf5c9917e1da879f'],
  [10, 'f02a4cd4f3c0d93e9ef3348d3feefd25394ec7f466917e72edfc2572c5eb639b'],
  [11, '51182153ec34df5792e0127041ab803ce3b5d99ee13b6454f0fb2d617b910300'],
  [12, '0c951ca3577c6edaac7a30953281db23378d31b7efeebeca2523568140f84ce6'],
  [13, '1e048e7f1bf06b4f646085b4348fc20164762037aec20a13444ec5b3c6954692'],
  [14, 'fd03941f6234b9941619698106805a37994cbd33b25edb685fa7f1d3adfb4900'],
  [15, 'cee1390555127324d5fe57d17d4bc99f94e4be9b923d76fe2b1f72871de89e0e'],
]);
const axes = [0,1,2];

// Intersect the three plank types at their original bevel samples. The floor
// and the lower side rails retain the sections reached by the fingertips.
function sections(id, low, high, center) {
  if (id === 9) {
    // The bottom four corners determine the exact resting plane.
    return [low[1],low[1]+.005,high[1]].map(y => {
      const inset = y === low[1] ? .005 : 0;
      return [[0,0],[1,0],[1,1],[0,1]].map(([x,z]) => [
        x ? high[0]-inset : low[0]+inset, y, z ? high[2]-inset : low[2]+inset
      ]);
    });
  }

  const longRail = id === 8 && high[0]-low[0] > high[2]-low[2];
  const u = longRail ? 2 : 0, w = 2-u;
  const radius = id === 7 ? .008 : longRail ? .007 : .006;
  const bottom = low[1], top = high[1];
  const profile = [];
  if (id === 7) {
    for (const side of [-1,1]) {
      const edge = side < 0 ? low[0] : high[0];
      const half = [[edge,top-radius],[edge,bottom+radius]];
      for (const angle of [.46,1.12,Math.PI/2])
        half.push([edge-side*radius*(1-Math.cos(angle)),bottom+radius*(1-Math.sin(angle))]);
      profile.push(...(side < 0 ? half : half.reverse()));
    }
  } else {
    const sign = center[u] < 0 ? -1 : 1;
    const outer = sign < 0 ? low[u] : high[u], inner = sign < 0 ? high[u] : low[u];
    profile.push([outer,bottom+radius],[outer,top-radius],[outer-sign*radius,top],[inner,top]);
    const grip = !longRail && center[1] < .04;
    if (grip) profile.push([inner,bottom+radius],[inner+sign*radius,bottom]);
    else profile.push([inner,bottom]);
    profile.push([outer-sign*radius,bottom]);
    if (grip) for (const angle of [1.12,Math.PI/4,.46])
      profile.push([outer-sign*radius*(1-Math.cos(angle)),bottom+radius*(1-Math.sin(angle))]);
  }
  return [low[w],high[w]].map(end => profile.map(([x,y],k) => {
    const innerEdge = id !== 7 && (k === 3 || k === 4);
    const z = innerEdge ? end : end+(end < center[w] ? radius : -radius);
    return longRail ? [z,y,x] : [x,y,z];
  }));
}

function plank(id, vertices, indices, first, records, out) {
  // Six faces with a 6 x 6 quad grid. Keep coincident UV charts separate.
  const samples = new Map();
  for (let j=first; j<first+1296; ++j) {
    const offset = indices.readUInt32LE(4*j)*60;
    const p = axes.map(k => vertices.readFloatLE(offset+4*k));
    const key = p.join(',');
    if (!samples.has(key)) samples.set(key, {p, offsets:new Set()});
    samples.get(key).offsets.add(offset);
  }
  const points = [...samples.values()];
  const low = axes.map(k => Math.min(...points.map(a => a.p[k])));
  const high = axes.map(k => Math.max(...points.map(a => a.p[k])));
  const center = axes.map(k => (low[k]+high[k])/2);
  function nearest(target) {
    let best = Infinity, chosen;
    for (const sample of points) {
      const p = sample.p;
      const d = (p[0]-target[0])**2 + (p[1]-target[1])**2 + (p[2]-target[2])**2;
      if (d < best) { best = d; chosen = sample; }
    }
    return chosen;
  }

  // Flat panel normals avoid shading the wide boards as rounded tubes.
  function panel(poly, bevel = false) {
    const [p,q,r] = poly.map(s => s.p);
    const a = axes.map(i => q[i]-p[i]), b = axes.map(i => r[i]-p[i]);
    const n = axes.map((_,i) => a[(i+1)%3]*b[(i+2)%3] - a[(i+2)%3]*b[(i+1)%3]);
    const scale = Math.hypot(...n), front = n.reduce((d,v,k) => d+v*(p[k]-center[k]),0)>0;
    if (!scale) throw Error('Collapsed plank');
    const base = records.length;
    for (const {offsets} of poly) {
      let best = -Infinity, source;
      for (const offset of offsets) {
        const score = n.reduce((d,v,k) => d+v*vertices.readFloatLE(offset+12+4*k),0)*(front ? 1 : -1);
        if (score > best) { best = score; source = offset; }
      }
      const vertex = Buffer.from(vertices.subarray(source,source+60));
      if (!bevel) n.forEach((v,k) => vertex.writeFloatLE(v/scale*(front ? 1 : -1),12+4*k));
      records.push(vertex);
    }
    for (let i=1;i<poly.length-1;i++)
      out.push(base,base+i+(front ? 0 : 1),base+i+(front ? 1 : 0));
  }
  const rings = sections(id,low,high,center).map(ring => ring.map(nearest));
  panel(rings[0]);
  panel(rings.at(-1));
  for (let i=1;i<rings.length;++i) {
    const a = rings[i-1], b = rings[i];
    for (let j=0;j<a.length;++j) {
      const k = (j+1)%a.length;
      // Smooth the narrow outer bevel with its authored endpoint normals.
      const bevel = id === 8 && (j === 1 || (a.length === 6 && k === 0));
      panel([a[j],a[k],b[k],b[j]],bevel);
    }
  }
}

function produce(id, vertices, records, out) {
  const remap = new Map();
  function triangle(...corners) {
    for (const k of corners) {
      if (!remap.has(k)) {
        remap.set(k,records.length);
        records.push(vertices.subarray(k*60,k*60+60));
      }
      out.push(remap.get(k));
    }
  }
  // Buried fasteners, stems, leaves and fruit. Retain the seam and the
  // smooth normals of each fruit, including its individual pole samples.
  const width = id===10 ? 9 : id===12 ? 6 : id===13 ? 11 : 19;
  const rows = id===10 ? 6 : id===12 || id===13 ? 7 : 13;
  for (let start=0;start<vertices.length/60;start+=width*rows) {
    if (id===10) {
      const a=start, b=a+27, c=b+3, d=b+5;
      triangle(a,c,b); triangle(a,d,c); triangle(a,b,d); triangle(b,c,d);
      continue;
    }
    const rings = id===12 ? [0,6] : id===13 ? [0,3,6] : [0,2,5,8,12];
    // The highest stem sets both ground-pose height bounds across profiles.
    const stem = start===2*width*rows ? [0,1,2,4,5] : [0,2,3,5];
    const columns = id===12 ? stem : id===13 ? [0,2,5,7,10] : [0,2,4,6,8,10,12,14,16,18];
    for (let y=1;y<rings.length;y++) for (let x=1;x<columns.length;x++) {
      const a=start+width*rings[y-1], b=start+width*rings[y], l=columns[x-1], r=columns[x];
      if (id===12 || y>1) triangle(a+l,a+r,b+l);
      if (id===12 || y<rings.length-1) triangle(a+r,b+r,b+l);
    }
  }
}

export function compactCrate(name, vertices, indices, material) {
  const part = /^Prop_FruitCrate_geometry_(\d+)$/.exec(name);
  if (!part || material.albedo !== -1 || material.normal !== -1 || material.metallicRoughness !== -1)
    return {vertices, indices};
  const id = Number(part[1]);
  const digest = createHash('sha256').update(vertices).update(indices).digest('hex');
  if (sources.get(id) !== digest) return {vertices, indices};

  const out = [], records = [];
  if (id < 10) {
    for (let first=0; first<indices.length/4; first+=1296)
      plank(id, vertices, indices, first, records, out);
  } else produce(id, vertices, records, out);
  const packed = Buffer.alloc(4*out.length);
  out.forEach((v,i) => packed.writeUInt32LE(v,4*i));
  return {vertices:Buffer.concat(records), indices:packed};
}
