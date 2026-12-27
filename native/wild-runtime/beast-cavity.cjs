'use strict';

// Offline, linear RGB only. A fixed world-space hemisphere keeps matching
// vertices on either side of a UV seam in agreement. Ignore distant surfaces
// so an arm in the bind pose does not cast a permanent shadow on the torso.
function bakeCavity(vertices, indices) {
  const count = vertices.length / 60;
  const xyz = new Float32Array(count * 3);
  let low = Infinity, high = -Infinity;
  for (let i=0; i<count; ++i) {
    for (let j=0; j<3; ++j) xyz[3*i+j] = vertices.readFloatLE(i*60+4*j);
    low = Math.min(low,xyz[3*i+1]);
    high = Math.max(high,xyz[3*i+1]);
  }
  if (!(high>low)) return;
  const reach = (high-low)*.097, bias = reach*.018;
  const faces = Array.from({length:indices.length/12}, (_,i) => {
    const ids = [0,4,8].map(k=>3*indices.readUInt32LE(12*i+k));
    const [a,b,c] = ids;
    return {a,b,c, center:[0,1,2].map(j=>(xyz[a+j]+xyz[b+j]+xyz[c+j])/3)};
  });
  function build(start,end) {
    const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
    for (let i=start;i<end;++i) {
      const {a,b,c} = faces[i];
      for (let j=0;j<3;++j) {
        lo[j]=Math.min(lo[j],xyz[a+j],xyz[b+j],xyz[c+j]);
        hi[j]=Math.max(hi[j],xyz[a+j],xyz[b+j],xyz[c+j]);
      }
    }
    const node={lo,hi,start,end};
    if (end-start<=8) return node;
    let axis=0;
    for (let j=1;j<3;++j) if (hi[j]-lo[j]>hi[axis]-lo[axis]) axis=j;
    const sorted=faces.slice(start,end).sort((a,b)=>a.center[axis]-b.center[axis]);
    for (let i=0;i<sorted.length;++i) faces[start+i]=sorted[i];
    const mid=(start+end)>>1;
    node.left=build(start,mid);
    node.right=build(mid,end);
    return node;
  }
  const root=build(0,faces.length);
  const rays=Array.from({length:64},(_,i)=>{
    const y=(i+.5)/32-1, r=Math.sqrt(1-y*y), angle=(i+.5)*2.399963229728653;
    const d=[r*Math.cos(angle),y,r*Math.sin(angle)];
    return {d,inv:d.map(x=>1/x)};
  });
  const origin=[0,0,0];
  function hit(node,ray,limit) {
    let near=bias,far=limit;
    for (let j=0;j<3;++j) {
      const a=(node.lo[j]-origin[j])*ray.inv[j], b=(node.hi[j]-origin[j])*ray.inv[j];
      near=Math.max(near,Math.min(a,b));
      far=Math.min(far,Math.max(a,b));
      if (near>far) return limit;
    }
    if (node.left) return hit(node.right,ray,hit(node.left,ray,limit));
    const x=ray.d[0],y=ray.d[1],z=ray.d[2];
    for (let i=node.start;i<node.end;++i) {
      const {a,b,c}=faces[i];
      const u=xyz[b]-xyz[a],v=xyz[b+1]-xyz[a+1],w=xyz[b+2]-xyz[a+2];
      const l=xyz[c]-xyz[a],m=xyz[c+1]-xyz[a+1],n=xyz[c+2]-xyz[a+2];
      const px=y*n-z*m,py=z*l-x*n,pz=x*m-y*l,det=u*px+v*py+w*pz;
      if (Math.abs(det)<1e-12) continue;
      const s=origin[0]-xyz[a],t=origin[1]-xyz[a+1],r=origin[2]-xyz[a+2];
      const h=(s*px+t*py+r*pz)/det;
      if (h<0 || h>1) continue;
      const qx=t*w-r*v,qy=r*u-s*w,qz=s*v-t*u;
      const k=(x*qx+y*qy+z*qz)/det;
      if (k<0 || h+k>1) continue;
      const distance=(l*qx+m*qy+n*qz)/det;
      if (distance>bias && distance<limit) limit=distance;
    }
    return limit;
  }
  for (let i=0;i<count;++i) {
    const offset=i*60;
    const nx=vertices.readFloatLE(offset+12),ny=vertices.readFloatLE(offset+16),nz=vertices.readFloatLE(offset+20);
    origin[0]=xyz[3*i]+nx*bias;origin[1]=xyz[3*i+1]+ny*bias;origin[2]=xyz[3*i+2]+nz*bias;
    let total=0,blocked=0;
    for(const ray of rays) {
      const weight=nx*ray.d[0]+ny*ray.d[1]+nz*ray.d[2];
      if (!(weight>0)) continue;
      total+=weight;
      const d=hit(root,ray,reach)/reach;
      blocked+=weight*(1-d*d*(3-2*d));
    }
    if (!total) continue;
    const light=1-.36*blocked/total;
    for(let j=offset+56;j<offset+59;++j) vertices[j]=Math.round(vertices[j]*light);
  }
}
module.exports={bakeCavity};
