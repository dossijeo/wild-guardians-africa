#pragma once
static constexpr const char *worldShaders = R"HLSL(
cbuffer Camera : register(b0,space1) {float4x4 vp;};
// Tras worldBounds: hasta 12 entradas {x,y,z,peso}; peso cero desactiva la luz.
cbuffer Scene : register(b0,space3) {float4 eyeNight;float4 visual;float4 fogColor;float4 worldBounds;float4 entranceLights[12];float4x4 sunVP;};
Texture2D map : register(t0,space2);SamplerState smp : register(s0,space2);
Texture2D<float> sunMap : register(t1,space2);SamplerComparisonState sunSampler : register(s1,space2);
struct FullOut {float4 p:SV_Position;float2 uv:TEXCOORD0;};
FullOut screenVS(uint id:SV_VertexID){FullOut o;float2 p=float2((id<<1)&2,id&2);o.p=float4(p*float2(2,-2)+float2(-1,1),0,1);o.uv=p;return o;}
float3 skyColor(float2 uv){
 float y=saturate(1-uv.y),night=eyeNight.w;
 float3 day=lerp(fogColor.rgb,lerp(fogColor.rgb,float3(.28,.55,.72),.38),smoothstep(.15,.95,y));
 float3 dark=lerp(fogColor.rgb,float3(.035,.065,.12),smoothstep(.1,1,y));
 float3 c=lerp(day,dark,night);
 float cloud=pow(saturate(.5+.5*sin(uv.x*13+sin(uv.y*19)*.8+visual.x*.015)*sin(uv.x*24-uv.y*11)),5);
 return saturate(c+cloud*lerp(.07,.018,night));
}
float4 skyPS(FullOut i):SV_Target{return float4(skyColor(i.uv),1);}
struct GroundIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;float3 color:TEXCOORD3;};
struct PropIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;float4 placement:TEXCOORD3;float4 details:TEXCOORD4;};
struct Out{float4 p:SV_Position;float3 world:TEXCOORD0;float3 normal:TEXCOORD1;float2 uv:TEXCOORD2;float3 color:TEXCOORD3;};
Out terrainVS(GroundIn v){Out o;o.world=v.p;o.normal=v.n;o.uv=v.uv;o.color=v.color;o.p=mul(vp,float4(v.p,1));return o;}
Out propVS(PropIn v){Out o;float c=cos(v.details.x),s=sin(v.details.x);float3 p=v.p*v.placement.w,n=v.n;p.x*=v.details.z;n.x/=v.details.z;
 p.xz=float2(p.x*c+p.z*s,-p.x*s+p.z*c);n.xz=float2(n.x*c+n.z*s,-n.x*s+n.z*c);p+=v.placement.xyz;
 o.world=p;o.normal=n;o.uv=v.uv;o.color=float3(1,1,1);o.p=mul(vp,float4(p,1));return o;}
float fogAmount(float3 world){
 float2 edge=min(world.xz-worldBounds.xy,worldBounds.zw-world.xz);
 return max(smoothstep(85,185,length(world-eyeNight.xyz)),1-smoothstep(0,32,min(edge.x,edge.y)));
}
float sunVisibility(float3 world,float n){
 float4 q=mul(sunVP,float4(world,1));float3 p=q.xyz/q.w;
 float2 uv=float2(p.x*.5+.5,.5-p.y*.5);
 if(any(uv<0)||any(uv>1)||p.z<0||p.z>1)return 1;
 float bias=lerp(.0016,.00055,n), sum=0;
 [unroll] for(int y=0;y<2;y++) [unroll] for(int x=0;x<2;x++){
  float2 offset=(float2(x,y)-.5)*(1.6/2048.0);
  sum+=sunMap.SampleCmpLevelZero(sunSampler,uv+offset,p.z-bias);
 }
 return sum*.25;
}
void sunPS(Out i){clip(map.Sample(smp,i.uv).a-.15);}
float3 lighting(float3 color,float3 normal,float3 world,float2 pixel){
 float3 surfaceNormal=normalize(normal);
 float n=saturate(dot(surfaceNormal,normalize(float3(-.4,.8,.45))));
 float visibility=1;
 [branch] if(eyeNight.w<.999) visibility=sunVisibility(world,n);
 float3 day=color*(.56+.52*n*lerp(.22,1,visibility)),dark=color*float3(.48,.56,.72)*(.78+.27*n);
 float3 lit=lerp(day,dark,eyeNight.w);
 // Luces suministradas exclusivamente por el host para entradas y centro.
 // La rama uniforme evita el bucle y las lecturas cuando es de día.
 [branch] if(eyeNight.w>0.001){
  float warmth=0;
  [loop] for(int j=0;j<12;j++){
   float4 light=entranceLights[j];
   if(light.w>0){
    float3 delta=light.xyz-world;float d2=dot(delta,delta);
    float facing=.35+.65*saturate(dot(surfaceNormal,delta*rsqrt(max(d2,.001))));
    float falloff=saturate(1-d2/64);falloff*=falloff;
    warmth+=light.w*falloff*facing;
   }
  }
  lit+=color*float3(.42,.22,.07)*min(warmth,1.35)*eyeNight.w;
 }
 return lerp(lit,skyColor(pixel/visual.zw),fogAmount(world));
}
float4 terrainPS(Out i):SV_Target{float3 textureColor=map.Sample(smp,i.uv).rgb;
 float3 c=i.color*lerp(.68,1.22,textureColor);return float4(saturate(lighting(c,i.normal,i.world,i.p.xy)),1);}
float4 propPS(Out i,bool front:SV_IsFrontFace):SV_Target{float4 c=map.Sample(smp,i.uv);clip(c.a-.15);
 return float4(saturate(lighting(c.rgb,i.normal*(front?1:-1),i.world,i.p.xy)),c.a);}
float4 waterPS(Out i):SV_Target{
 float wave=sin(i.world.x*.18+i.world.z*.13-visual.x*.65)*.5+.5;
 float shimmer=pow(saturate(.5+.5*sin(i.world.x*.68-i.world.z*.36-visual.x*1.3)*sin(i.world.z*.42+visual.x*.37)),9);
 float3 c=lerp(float3(.08,.27,.29),float3(.23,.43,.38),wave*.5)+shimmer*float3(.18,.19,.14);
 return float4(saturate(lighting(c,float3(0,1,0),i.world,i.p.xy)),lerp(.88,1,fogAmount(i.world)));
}
struct ShadowIn{float4 placement:TEXCOORD0;float4 details:TEXCOORD1;};
struct ShadowOut{float4 p:SV_Position;float2 uv:TEXCOORD0;};
ShadowOut shadowVS(ShadowIn i,uint v:SV_VertexID){static const float2 a[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 float radius=clamp(i.details.y,.35,4);float2 q=a[v];float3 p=i.placement.xyz+float3(q.x*radius,.035,q.y*radius);
 ShadowOut o;o.p=mul(vp,float4(p,1));o.uv=q;return o;}
float4 shadowPS(ShadowOut i):SV_Target{float r=dot(i.uv,i.uv);return float4(.10,.075,.045,.28*exp(-r*2.7)*(1-smoothstep(.7,1,r)));}
float4 screenPS(FullOut i):SV_Target{return map.Sample(smp,i.uv);}
)HLSL";
