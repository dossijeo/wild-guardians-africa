cbuffer Model : register(b0,space1) { float4x4 vp; float4 centerScale; float4 translation; float4 options; };
Texture2D map : register(t0,space2); SamplerState smp : register(s0,space2);
cbuffer Contact : register(b0,space3) { float4 shadows[16]; float4 shadowCount; };
#include "crop-pose.hlsli"
struct V {float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;};
struct O {float4 p:SV_Position;float3 n:TEXCOORD0;float2 uv:TEXCOORD1;float height:TEXCOORD2;float damage:TEXCOORD3;float3 original:TEXCOORD4;};
O meshVS(V v){O o;
 [branch] if(translation.w<=-131072.0){
  PropIn crop=(PropIn)0;
  crop.p=v.p;crop.n=v.n;crop.uv=v.uv;crop.details.w=translation.w;
  cropPose(crop);
  v.p=crop.p;v.n=crop.n;v.uv=crop.uv;
 }
 float3 p=(v.p-centerScale.xyz)*centerScale.w;
 float3 original=p;
 float collapse=smoothstep(WILD_HOUSE_BREAK,1,options.x);
 float3 normal=v.n;
 if(collapse>0){
  // An approximate fixed spatial partition keeps the model's original base
  // and lets different areas fall at different times without extra assets.
  float3 anchor=(floor(original/0.6)+.5)*.6;
  float seed=frac(sin(dot(anchor,float3(12.9898,78.233,37.719)))*43758.5453);
  float start=(1-saturate(anchor.y/3.6))*.20+seed*.12;
  float t=saturate((collapse-start)/(1-start)),tt=t*t;
  float3 axis=normalize(float3(sin(seed*47.8),.12,cos(seed*32.9)));
  float angle=tt*(seed-.5)*2.8,cs=cos(angle),sn=sin(angle);
  float3 q=p-anchor;
  p=q*cs+cross(axis,q)*sn+axis*dot(axis,q)*(1-cs)+anchor;
  normal=normal*cs+cross(axis,normal)*sn+axis*dot(axis,normal)*(1-cs);
  p.xz+=float2(sin(seed*59),cos(seed*73))*tt*.32;
  p.y=max(p.y-anchor.y*tt*.92,.015+abs(sin(seed*27))*.02*t);
 }
 float c=cos(options.w),s=sin(options.w);p.xz=float2(p.x*c-p.z*s,p.x*s+p.z*c);
 normal=float3(normal.x*c-normal.z*s,normal.y,normal.x*s+normal.z*c);
 p+=translation.xyz;o.p=mul(vp,float4(p,1));o.n=normal;o.uv=v.uv;o.height=p.y;o.damage=options.x;o.original=original;return o;}
float4 meshPS(O i,bool front:SV_IsFrontFace):SV_Target {float4 c=map.Sample(smp,i.uv);clip(c.a-.12);
 float3 n=normalize(i.n)*(front?1:-1);float sun=saturate(dot(n,normalize(float3(3,5,4))));
 // The light rig does not change on impact. Scorch only the exposed edges.
 float soot=0;
 if(i.damage>.05){
  float r0=.45*smoothstep(.05,.72,i.damage),r1=.38*smoothstep(.22,.85,i.damage),r2=.35*smoothstep(.4,.96,i.damage);
  float field=min(length(i.original-float3(-.65,1.05,1.25))-r0,
              min(length(i.original-float3(.65,2.05,1.25))-r1,length(i.original-float3(0,2.7,-1.15))-r2));
  float jagged=sin(dot(i.original,float3(17,9,37)))*sin(dot(i.original,float3(43,31,3)));
  field+=jagged*.035;
  clip(field);
  soot=(1-smoothstep(0,.27,field))*smoothstep(.05,.45,i.damage)*.58;
 }
 float3 l=float3(.43,.39,.33)+sun*float3(.74,.67,.53);return float4(saturate(c.rgb*l*(1-soot)),1);}
struct G {float4 p:SV_Position;float2 world:TEXCOORD0;};
G groundVS(uint v:SV_VertexID){static const float2 q[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 G o;o.world=q[v]*6;o.p=mul(vp,float4(o.world.x,-.03,o.world.y,1));return o;}
float4 groundPS(G i):SV_Target{float2 cell=abs(frac(i.world*.5)-.5);float grid=1-smoothstep(.47,.50,max(cell.x,cell.y));
 float vignette=saturate(1-length(i.world)/9);float shadow=0;
 [loop] for(int j=0;j<int(shadowCount.x);j++){float2 d=i.world-shadows[j].xy;
  shadow=max(shadow,shadows[j].w*exp(-dot(d,d)*shadows[j].z));}
 float radius=length(i.world);
 float edge=1-smoothstep(5.72,5.97,radius);
 clip(edge-.001);
 float grain=frac(sin(dot(floor(i.world*92),float2(12.9898,78.233)))*43758.5453);
 float3 clay=lerp(float3(.29,.145,.07),float3(.67,.47,.29),smoothstep(0,.16,5.9-radius));
 float3 ground=clay*(.75+.23*vignette+.04*grain)*(.94+.06*grid)*(1-shadow);
 return float4(ground*edge,edge);}
struct Q {float4 p:SV_Position;float2 uv:TEXCOORD0;};
Q screenVS(uint id:SV_VertexID){Q o;float2 q=float2((id<<1)&2,id&2);o.p=float4(q*float2(2,-2)+float2(-1,1),0,1);o.uv=q;return o;}
Texture2D landscape : register(t1,space2);
SamplerState studioSampler : register(s1,space2);
float4 screenPS(Q i):SV_Target{
 float4 scene=map.Sample(smp,i.uv);
 return float4(scene.rgb+landscape.Sample(studioSampler,i.uv).rgb*(1-scene.a),1);
}
struct P {float4 p:SV_Position;float2 uv:TEXCOORD0;float4 color:COLOR0;};
P particleVS(uint v:SV_VertexID,uint instance:SV_InstanceID){
 static const float2 quad[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 float id=float(instance),age=frac(options.y*.32+id*.173),angle=id*2.39996;
 float3 p=float3(cos(angle)*(.35+age*.7),.3+age*2.7,sin(angle)*(.35+age*.7));
 P o;o.p=mul(vp,float4(p,1));o.p.xy+=quad[v]*(.1+age*.24)*float2(options.z,1)*2.9;
 o.uv=quad[v];o.color=float4(.54,.44,.36,(1-age)*options.x*.38);return o;}
float4 particlePS(P i):SV_Target{float d=dot(i.uv,i.uv);return float4(i.color.rgb,i.color.a*(1-smoothstep(.15,1,d)));}
