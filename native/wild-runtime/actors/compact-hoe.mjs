import {createHash} from 'node:crypto';

// Hash the decoded streams, not a particular glTF container.
const hashes = [
  '45cccbf6e4df93f6003cd3532132d5c334ccaee7bf4d3e16a0d8e2de1cc42569',
  'e6fc319361585baa477fae35c5f424f6666d4e71ed99d78beb821afbeb62e7a0',
  '0793a722cd90672f10a3208b71f2ba7812cbd3adb4d8c450d882fa76d0f1ddb5',
  '5053113e1f103dff2dc6cac71870bd70dc1921af9cb4353d1a9777ad658bf7e8',
];

export function compactHoe(part, slot) {
  const {positions,normals,uv,indices} = part;
  if (!uv || !hashes[slot]) return part;
  const hash = createHash('sha256').update(positions).update(normals).update(uv).update(indices);
  if (hash.digest('hex') !== hashes[slot]) return part;

  const map = new Map(), out = [];
  function triangle(a,b,c) {
    for (const v of [a,b,c]) {
      if (!map.has(v)) map.set(v,map.size);
      out.push(map.get(v));
    }
  }
  if (slot < 2) {
    // Shaft and binding. Only remove the collapsed cap triangles.
    for (let i=0;i<indices.length;i+=3) {
      const [a,b,c] = indices.subarray(i,i+3);
      if ((i<96 && i%6===0) || (i>=192 && i%6!==0)) continue;
      triangle(a,b,c);
    }
  } else {
    // Each face has a 6x6 grid; keep both boundaries of its bevel.
    for (let face=0; face<indices.length; face+=216) {
      const alongU = uv[2*indices[face+1]] > uv[2*indices[face]];
      const samples = new Map();
      for (let j=face;j<face+216;j++) {
        const v=indices[j];
        samples.set(Math.round(uv[2*v]*6)+7*Math.round(uv[2*v+1]*6), v);
      }
      // Preserve the lower lip between the two bevel boundaries at the
      // cutting end of both the strip and the plate. Split both neighbours.
      const lip = face === (slot===2 ? 5 : 11)*216;
      function emit(a,b,c) {
        const add = (i,j,k) => alongU ? triangle(samples.get(i),samples.get(j),samples.get(k))
                                     : triangle(samples.get(i),samples.get(k),samples.get(j));
        if (lip) for (const [i,j,k] of [[a,b,c],[b,c,a],[c,a,b]]) {
          const u = Math.min(i,j);
          if ((u===2 || u===4) && Math.abs(i-j)===14) {
            add(i,u+7,k);
            add(u+7,j,k);
            return;
          }
        }
        add(a,b,c);
      }
      for (let y=0;y<6;y+=2) for (let x=0;x<6;x+=2) {
        const a=y*7+x;
        emit(a,a+2,a+14);
        emit(a+2,a+16,a+14);
      }
    }
  }
  const compact = (source,width) => {
    const target = new Float32Array(map.size*width);
    for (const [old,k] of map)
      target.set(source.subarray(old*width,(old+1)*width),k*width);
    return target;
  };
  return {...part,positions:compact(positions,3),normals:compact(normals,3),
    uv:compact(uv,2),indices:Uint32Array.from(out)};
}
