#pragma once
// GuardianVortexWebGPU. Procedural triangles replace both attribute buffers.
// One additive draw per spirit, with depth testing and no depth writes.
static constexpr const char *vortexShaders = R"HLSL(
cbuffer Vortex : register(b0,space1) {
 float4x4 vp;
 float4 originTime; // xyz origin, visual clock
 float4 tintAge;    // linear tint, envelope age (held at .7 for guides)
 float4 dimensions; // height, bottom, radius multiplier, HUD projection
 float4 pixel;      // reciprocal logical viewport, mote scale
};
struct Glow {
 float4 pos:SV_Position;
 float4 tint:TEXCOORD0;
 float2 uv:TEXCOORD1;
 nointerpolation uint mote:TEXCOORD2;
};
Glow vortexVS(uint id:SV_VertexID) {
 const uint strands=3*48*6;
 uint c=id%6;
 float2 q=float2(c==1||c==2||c==4,c==2||c==4||c==5);
 float age=tintAge.w,flow=originTime.w;
 float strength=1-smoothstep(1.8,2.2,age);
 float height,theta,radius,size=0,rise=0;
 Glow o;
 o.mote=id>=strands?1:0;
 if(id<strands){
  height=((id/6)%48+q.x)/48.;
  float curve=sin(height*3.14159265);
  radius=(1.05+.3*curve)*(1-.32*smoothstep(0,.35,age))+.5*smoothstep(1.45,2.2,age);
  radius+=(q.y*2-1)*.045*curve;
  theta=(id/288)*2.094395+height*8.5-flow*5;
  strength*=smoothstep(0,.12,age)*(1-.7*smoothstep(.5,.95,age));
  o.uv=float2(q.y,height);
 }else{
  uint index=(id-strands)/6;
  float3 seed=float3(index/96.,(index*37%97)/97.,(index*53%101)/101.);
  float end=smoothstep(1.4,2.2,age);
  height=frac(seed.x+flow*(.45+seed.z*.2));
  radius=lerp(1.8,.4,smoothstep(0,.55,age))*(.4+seed.y*.6)+end*seed.z;
  theta=seed.y*6.283185+flow*4+height*5;
  rise=end*.6;
  size=12+seed.z*10;
  strength*=smoothstep(0,.1,age)*sin(height*3.14159265);
  o.uv=q;
 }
 radius*=dimensions.z;
 float3 p=float3(cos(theta)*radius,dimensions.y+height*dimensions.x+rise,sin(theta)*radius);
 o.pos=dimensions.w>0?float4(p.xy/.56,.5-p.z*.4,1):mul(vp,float4(p+originTime.xyz,1));
 if(id>=strands){
  float diameter=clamp(size/max(1,o.pos.w)*8,1,14)*pixel.z;
  o.pos.xy+=(q*2-1)*diameter*pixel.xy*o.pos.w;
 }
 o.tint=float4(tintAge.rgb*(o.mote?1.6:1.5),strength);
 return o;
}
float4 vortexPS(Glow i):SV_Target{
 float alpha;
 if(i.mote){
  float d=saturate(1-2*length(i.uv-.5));
  alpha=d*d;
 }else{
  alpha=pow(saturate(1-abs(i.uv.x*2-1)),.7)*sin(i.uv.y*3.14159265);
 }
 return float4(i.tint.rgb,saturate(alpha*i.tint.a));
}
)HLSL";
