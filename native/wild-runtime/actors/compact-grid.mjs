import {createHash} from 'node:crypto';

// Each tool chart is pinned to the original topology. Replaced artwork
// takes the normal path even if its attachment has the same name.
const hashes = new Map([
  ['Can_badge_geometry_5', 'ddd0a7c7ff445e1f0dc51ce7dd28f6864d5d3435d2d5c7127a6ecbe5515286d8'],
  ['Can_badge_geometry_6', '6c098e90aab8bd62fd34a442199648acccea41d6eb5f23f11dccff7e2af6a764'],
  ['Can_Nozzle_geometry_3', 'f03266dc72e503cef64563551de6135c0e79634d5ef17e93f7a201e53e91ca64'],
  ['Can_Nozzle_geometry_4', '20c59384e22ea4cc00050f2671993e0d75d7e50d56bfde525a154295d82cc57f'],
  ['Prop_WateringCan_geometry_1', '86121db80b13ea9db7a413440802f88593f1871f235e91b8df4ce2c90cff1251'],
  ['Prop_WateringCan_geometry_2', 'a4533220d4ac30715a484865b3d4d567c1ae8b9d4be5d67c3095bf8b0673d02c'],
]);

export function compactGrid(name, vertices, indices) {
  const hash = hashes.get(name);
  if (!hash || createHash('sha256').update(vertices).update(indices).digest('hex') !== hash)
    return {vertices, indices};

  const map = new Map(), out = [];
  function triangle(a,b,c) {
    for (const v of [a,b,c]) {
      if (!map.has(v)) map.set(v,map.size);
      out.push(map.get(v));
    }
  }
  const range = (n,step=1) => Array.from({length:1+n/step},(_,i) => i*step);
  // Revolved parts and tubes have opposite winding. The first and last
  // rows of a capped chart repeat its poles for the UV seam.
  function grid(start,width,rows,columns,reverse=false,capFirst=false,capLast=false) {
    for (let y=1;y<rows.length;y++) for (let x=1;x<columns.length;x++) {
      const l=columns[x-1], r=columns[x];
      const a=start+width*rows[y-1], b=start+width*rows[y];
      if (!capFirst || y>1) {
        if (reverse) triangle(a+l,b+l,a+r);
        else triangle(a+l,a+r,b+l);
      }
      if (!capLast || y<rows.length-1) {
        if (reverse) triangle(a+r,b+l,b+r);
        else triangle(a+r,b+r,b+l);
      }
    }
  }
  switch (name) {
    case 'Can_badge_geometry_5':
      grid(0,17,[0,3,5,7,10],range(16,2),false,true,true);
      break;
    case 'Can_badge_geometry_6':
      grid(0,5,[0,8],range(4));
      break;
    case 'Can_Nozzle_geometry_3':
      // Retain every point on the outlet and its attachment axis.
      grid(0,21,range(3),range(20),true,true,true);
      break;
    case 'Can_Nozzle_geometry_4':
      for (let start=0;start<486;start+=54)
        grid(start,9,[0,2,3,5],range(8,2),false,true,true);
      break;
    case 'Prop_WateringCan_geometry_1':
      grid(0,29,range(5),[0,1,3,4,6,7,8,10,11,13,14,15,17,18,20,21,22,24,25,27,28],true,true);
      grid(174,11,[0,5,8,12,16,19,22],range(10));
      break;
    case 'Prop_WateringCan_geometry_2':
      grid(0,7,range(72,4),[0,1,3,5,6]);
      // Keep every ring at the hand and every cross-section vertex.
      grid(511,9,[0,4,6,8,10,11,12,13,14,15,16,17,18,20,21,22,24,28],range(8));
      break;
    default:
      return {vertices, indices};
  }
  const data = Buffer.alloc(map.size*60), packed = Buffer.alloc(out.length*4);
  for (const [v,k] of map) vertices.copy(data,k*60,v*60,v*60+60);
  out.forEach((v,k) => packed.writeUInt32LE(v,4*k));
  return {vertices:data, indices:packed};
}
