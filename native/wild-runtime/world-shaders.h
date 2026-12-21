#pragma once
static constexpr const char *worldShaders = R"HLSL(
cbuffer Camera : register(b0,space1) {float4x4 vp;};
// Tras worldBounds: hasta 12 entradas {x,y,z,peso}; peso cero desactiva la luz.
cbuffer Scene : register(b0,space3) {float4 eyeNight;float4 visual;float4 fogColor;float4 worldBounds;float4 entranceLights[12];float4x4 sunVP;float4 footprints[12];};
struct DefenseIn{float3 p:TEXCOORD0;float4 color:TEXCOORD1;float4 normalTime:TEXCOORD2;};
struct DefenseOut{float4 p:SV_Position;float4 color:TEXCOORD0;float4 normalTime:TEXCOORD1;float3 world:TEXCOORD2;};
DefenseOut defenseVS(DefenseIn i){
    DefenseOut o;
    o.p=mul(vp,float4(i.p,1));o.color=i.color;o.normalTime=i.normalTime;o.world=i.p;
    // D3D perspective Z = A - B / depth, B = near*far/(far-near).
    // Pull guide depth towards the viewer by 0.85 m, preserving screen XY.
    if(i.normalTime.w<0 && o.p.w>1) o.p.z-=(.1*450/449.9)*.85/(o.p.w-.85);
    return o;
}
// Same spherical hex grid, scan and Fresnel coefficients as webgpu-vfx-geometry.js.
float4 defensePS(DefenseOut i):SV_Target {
    if(dot(i.normalTime.xyz,i.normalTime.xyz)<.01)return i.color;
    float3 n=normalize(i.normalTime.xyz);
    float rim=pow(saturate(1-abs(dot(n,normalize(eyeNight.xyz-i.world)))),2.3);
    float scan=pow(max(0,sin(i.world.y*5-i.normalTime.w*2.8)),16);
    float2 uv=float2(atan2(n.z,n.x),asin(clamp(n.y,-1,1)))*5.2;
    float q=uv.x*.6666667,r=uv.x*(-.3333333)+uv.y*.5773503;
    float3 cube=float3(q,-q-r,r),rounded=floor(cube+.5),err=abs(rounded-cube);
    bool fixX=err.x>err.y&&err.x>err.z;
    float rx=fixX?-rounded.y-rounded.z:rounded.x;
    float rz=(fixX||err.y>err.z)?rounded.z:-rounded.x-rounded.y;
    float2 hp=abs(uv-float2(rx*1.5,(rz+rx*.5)*1.7320508));
    float edge=abs(max(hp.y,hp.x*.8660254+hp.y*.5)-.8660254);
    float grid=(1-smoothstep(.018,max(fwidth(edge),.008)+.038,edge))*(1-smoothstep(.9,.995,n.y));
    return float4(i.color.rgb*(rim*.62+grid*.12+.74),
                  clamp(i.color.a*(rim*.72+grid*.23+scan*.022+.032),0,.85));
}
Texture2D map : register(t0,space2);SamplerState smp : register(s0,space2);
Texture2D<float> sunMap : register(t1,space2);SamplerComparisonState sunSampler : register(s1,space2);
// Los canales son matrices Skeleton.update column-major; los índices son
// offsets de float4, no bytes. Cada submalla conserva su bind e inversa.
// SDL D3D12 expone buffers de almacenamiento como SRV RAW de 32 bits.
ByteAddressBuffer actorMatrices : register(t0,space0);
cbuffer ActorPose : register(b1,space1){float4x4 actorBind;float4x4 actorInverse;float4 actorPlacement;float4 actorTiming;uint4 actorOffsets;uint4 actorOffsets2;};
Texture2D actorNormal : register(t2,space2);SamplerState actorNormalSampler : register(s2,space2);
Texture2D actorMR : register(t3,space2);SamplerState actorMRSampler : register(s3,space2);
cbuffer ActorMaterial : register(b1,space3){float4 actorFactor;float4 actorSurface;float4 actorPbr;};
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
struct GroundIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;float3 color:TEXCOORD3;float2 context:TEXCOORD4;};
struct PropIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;float4 placement:TEXCOORD3;float4 details:TEXCOORD4;};
struct Out{float4 p:SV_Position;float3 world:TEXCOORD0;float3 normal:TEXCOORD1;float2 uv:TEXCOORD2;float3 color:TEXCOORD3;float2 context:TEXCOORD4;};
Out terrainVS(GroundIn v){Out o;o.world=v.p;o.normal=v.n;o.uv=v.uv;o.color=v.color;o.context=v.context;o.p=mul(vp,float4(v.p,1));return o;}
Out propVS(PropIn v){Out o;float c=cos(v.details.x),s=sin(v.details.x);float3 p=v.p*v.placement.w,n=v.n;p.x*=v.details.z;n.x/=v.details.z;
 p.xz=float2(p.x*c+p.z*s,-p.x*s+p.z*c);n.xz=float2(n.x*c+n.z*s,-n.x*s+n.z*c);p+=v.placement.xyz;
 o.context=float2(v.details.w,0);
 o.color=float3(1,1,1);o.uv=v.uv;
 if(v.details.w>0){
    // x is the clump angle, y the visual clock, w the vegetation group.
    float t=v.details.y, height=max(0,p.y-v.placement.y);
    float wave=.65*sin(t*1.15+dot(v.placement.xz,float2(.21,.13)))+
               .35*sin(t*2.4+dot(v.placement.xz,float2(.57,-.31))+v.uv.y*4);
    p.xz+=normalize(float2(1,.38))*(height*height*wave*(v.details.w<1.5?.52:.22));
    if(v.details.w<1.5){
        o.uv=float2(dot(p.xz,float2(.8,.6)),dot(p.xz,float2(-.6,.8)))*.155;
        o.color=lerp(float3(.79,.76,.58),float3(1.40,1.38,1.20),saturate(v.uv.x));
        n=normalize(n*.27+float3(0,1,0));
    }else{
        o.color=sqrt(max(v.n,0));
        if(v.details.w<2.5)o.color*=lerp(float3(.72,.87,.58),float3(1,.94,.71),.5+.5*sin(p.x*1.7+p.z));
        n=float3(0,1,0);
    }
 }
 o.world=p;o.normal=n;o.p=mul(vp,float4(p,1));return o;}
struct ActorIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;uint4 joints:TEXCOORD3;float4 weights:TEXCOORD4;float4 color:TEXCOORD5;};
struct ActorOut{float4 p:SV_Position;float3 world:TEXCOORD0;float3 normal:TEXCOORD1;float2 uv:TEXCOORD2;float4 color:TEXCOORD3;};
float4x4 actorBone(uint bone,uint offset){
 uint i=offset+bone*4;
 return transpose(float4x4(asfloat(actorMatrices.Load4(i*16)),asfloat(actorMatrices.Load4((i+1)*16)),
                           asfloat(actorMatrices.Load4((i+2)*16)),asfloat(actorMatrices.Load4((i+3)*16))));
}
float4x4 actorSample(uint bone){
 float4x4 a=actorBone(bone,actorOffsets.x),b=actorBone(bone,actorOffsets.y);
 float4x4 result=lerp(a,b,actorTiming.y);
 if(actorTiming.z>0){
  float4x4 c=actorBone(bone,actorOffsets2.x),d=actorBone(bone,actorOffsets2.y);
  result=lerp(result,lerp(c,d,actorTiming.y),actorTiming.z);
 }
 return result;
}
ActorOut actorVS(ActorIn v){
 float4x4 local;
 if(actorOffsets.z!=0){
  local=actorSample(actorOffsets.w);
 }else{
  float4x4 skin=(float4x4)0;
  [unroll] for(uint j=0;j<4;j++){
   skin+=actorSample(v.joints[j])*v.weights[j];
  }
  // El shader emite directamente a la raíz del actor: la matriz de nodo y
  // su inversa canónica de Three se cancelan, queda skin * bind.
  local=mul(skin,actorBind);
 }
 float3 p=mul(local,float4(v.p,1)).xyz*actorPlacement.w;
 float3 n=mul((float3x3)local,v.n);
 float c=cos(actorTiming.x),s=sin(actorTiming.x);
 p.xz=float2(p.x*c+p.z*s,-p.x*s+p.z*c);n.xz=float2(n.x*c+n.z*s,-n.x*s+n.z*c);
 ActorOut o;o.world=p+actorPlacement.xyz;o.normal=n;o.uv=v.uv;o.color=v.color;o.p=mul(vp,float4(o.world,1));return o;
}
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
float3 surfaceLight(float3 color,float3 normal,float3 world){
 float3 surfaceNormal=normalize(normal);
 float n=saturate(dot(surfaceNormal,normalize(float3(-.4,.8,.6))));
 float visibility=1;
 [branch] if(eyeNight.w<.999) visibility=sunVisibility(world,n);
 float3 day=color*(.39+.74*n*lerp(.04,1,visibility)),dark=color*float3(.33,.46,.74)*(.78+.27*n);
 dark+=float3(.012,.024,.069)*(.35+.65*saturate(surfaceNormal.y));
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
 return lit;
}
float3 lighting(float3 color,float3 normal,float3 world,float2 pixel){
 return lerp(surfaceLight(color,normal,world),skyColor(pixel/visual.zw),fogAmount(world));
}
// Sombra suave en la tierra y las hojas que rodean al personaje.
float actorShade(float2 p){
 float shade=0;
 [loop] for(int j=0;j<12;j++){
  float4 f=footprints[j];
  if(f.z<=0) break;
  float2 delta=p-f.xy, axis=float2(.5,-.75)*f.w;
  float t=saturate(dot(delta,axis)/dot(axis,axis));
  float2 d=(delta-axis*t)/f.z;
  shade=max(shade,(1-smoothstep(.15,1.55,dot(d,d)))*(.43-.16*t));
 }
 return 1-shade*(1-eyeNight.w*.75);
}
float4 terrainPS(Out i):SV_Target{float3 textureColor=map.Sample(smp,i.uv).rgb;
 float wear=smoothstep(.15,.80,i.context.x+(textureColor.r-.5)*.24);
 float grass=smoothstep(.10,.60,i.context.y)*(1-wear);
 float3 field=lerp(i.color,textureColor*float3(.88,.9,.75),.78*grass)*lerp(.52,1.39,textureColor);
 float detail=map.Sample(smp,i.uv*2.65).g;
 float3 trail=lerp(i.color,float3(.84,.606,.36),.75)*(.55+.74*detail);
 float3 c=lerp(field,trail,wear)*actorShade(i.world.xz);
 return float4(saturate(lighting(c,i.normal,i.world,i.p.xy)),1);}
float4 propPS(Out i,bool front:SV_IsFrontFace):SV_Target{float4 c=map.Sample(smp,i.uv);
 if(i.context.x>0){
    float3 pigment=i.color*actorShade(i.world.xz)*float3(.88,.90,.94);
    if(i.context.x<1.5)pigment*=lerp(float3(.64,.60,.34),c.rgb,.28);
    return float4(saturate(lighting(pigment,i.normal,i.world,i.p.xy)),1);
 }
 clip(c.a-.15);
 return float4(saturate(lighting(c.rgb,i.normal*(front?1:-1),i.world,i.p.xy)),c.a);}
float4 actorPS(ActorOut i,bool front:SV_IsFrontFace):SV_Target{
 float4 tex=map.Sample(smp,i.uv)*actorFactor*i.color;
 float3 sampled=actorNormal.Sample(actorNormalSampler,i.uv).xyz*2-1;
 float4 mr=actorMR.Sample(actorMRSampler,i.uv);
 float3 dx=ddx(i.world),dy=ddy(i.world);float2 du=ddx(i.uv),dv=ddy(i.uv);
 if(actorSurface.x<.5&&!front)discard;
 if(actorSurface.z>.5&&actorSurface.z<1.5)clip(tex.a-actorSurface.w);
 float3 n=normalize(i.normal)*(front?1:-1);
 float det=du.x*dv.y-du.y*dv.x;
 if(actorSurface.y>0&&abs(det)>1e-8){
  float3 t=(dx*dv.y-dy*du.y)/det;t=t-n*dot(n,t);
  float3 b=(dy*du.x-dx*dv.x)/det;
  if(dot(t,t)>1e-12&&dot(b,b)>1e-12){
   t=normalize(t);b=normalize(cross(n,t))*(dot(cross(n,t),b)<0?-1:1);
   sampled.xy*=actorSurface.y;n=normalize(t*sampled.x+b*sampled.y+n*sampled.z);
  }
 }
 // Misma separación que en webgpu-desert-toon.js y webgpu-beast-toon.js.
 // La luz y la curva fílmica trabajan sobre el albedo lineal del modelo.
 float3 sun=normalize(float3(-.4,.8,.6)),view=normalize(eyeNight.xyz-i.world);
 // Guardian reveal and breakup from webgpu-guardian-material.js. This actor
 // uses the PBR slots for cast time, origin height and gesture index.
 if(actorPbr.w>1.5){
  float age=actorPbr.x,h=saturate((i.world.y-actorPbr.y)/2.284+.5);
  bool attack=actorPbr.w<2.5;
  float3 tint=attack?float3(1,.624,.191):actorPbr.w<3.5?float3(.258,.807,.839):
              actorPbr.w<4.5?float3(.392,.847,.258):float3(.784,.456,1);
  float glowTime=(age-(attack?.24:.48))/.14,glow=.13+.65*exp(-glowTime*glowTime);
  float reveal=1.12*(attack?smoothstep(.02,.14,age):smoothstep(.16,.56,age));
  float dissolve=smoothstep(1.5,2.2,age)*1.05;
  float noise=frac(sin(dot(floor(i.world*55),float3(12.9898,78.233,37.719)))*43758.5453);
  float boundary=h*.75+noise*.25;
  clip(boundary+.02-dissolve);
  float shade=smoothstep(-.15,.75,dot(n,sun)),rim=pow(saturate(1-abs(dot(n,view))),2);
  float3 light=lerp(lerp(float3(.55,.51,.45),float3(1.3,1.24,1.08),shade),
                    float3(.3,.4,.48)+saturate(dot(n,sun))*.25,eyeNight.w);
  float breakup=smoothstep(boundary-.07,boundary,dissolve)*step(.001,dissolve);
  float3 c=lerp(tint*(rim*.55+shade*.16+.18),tex.rgb*(light+tint*glow),1-smoothstep(reveal-.06,reveal+.06,h));
  c+=tint*(exp(-abs(h-reveal)*35)*1.5+breakup*1.4);
  if(actorPbr.z>.5)c=lerp(c*12.92,1.055*pow(max(0,c),1.0/2.4)-.055,step(.0031308,c));
  return float4(lerp(saturate(c),skyColor(i.p.xy/visual.zw),fogAmount(i.world)),1);
 }
 float roughness=saturate(actorPbr.y*mr.g),metallic=saturate(actorPbr.x*mr.b),night=eyeNight.w;
 float nv=saturate(dot(n,view)),ns=saturate(dot(n,sun));
 float visibility=night>.999?1:sunVisibility(i.world,ns);
 float3 albedo=max(0,tex.rgb),lit;
 bool worker=actorPbr.w>.5;
 if(worker){
  float band=floor(ns*visibility*3.9999)/3,fill=floor(saturate(n.y*.5+.5)*2.9999)*.5;
  float3 warm=lerp(float3(1.42,1.06,.62),float3(.28,.36,.58)*1.12,night);
  float3 shade=lerp(float3(.46,.36,.22),float3(.10,.14,.24)*1.12,night);
  float3 base=lerp(shade*.46,warm,band*.76+.24);
  float rim=smoothstep(.18,.72,1-nv)*(.20-roughness*.12);
  float spec=pow(saturate(dot(reflect(-sun,n),view)),lerp(34,18,roughness));
  float shine=smoothstep(.62,.88,spec)*(1-.40*roughness)*(.30-.14*metallic);
  lit=albedo*base*(.76+fill*.24)+albedo*rim*lerp(float3(.44,.24,.10),float3(.10,.16,.26),night);
  lit+=shine*lerp(float3(.92,.78,.46),float3(.70,.78,.96),night)*lerp(1,.04,smoothstep(.8,.88,roughness));
 }else{
  float3 keyDir=normalize(view*.62+float3(0,.82,0)+sun*.16);
  float key=smoothstep(-.18,.92,dot(n,keyDir));
  float3 keyColor=lerp(float3(1.16,1.04,.88),float3(.70,.61,.49),night);
  float3 fillColor=lerp(float3(.22,.23,.25),float3(.15,.17,.21),night);
  float rim=pow(1-nv,2.8)*smoothstep(-.30,.55,n.y);
  lit=albedo*(fillColor+keyColor*(key*.78+.22)*lerp(.58,1,visibility));
  // El atlas no incluye el atributo opcional de pelo. Estimar su relleno
  // solo en los tonos oscuros para no perder la silueta bajo la sombra.
  float dark=1-smoothstep(.015,.09,max(albedo.r,max(albedo.g,albedo.b)));
  lit+=float3(.04,.039,.037)*(.35+.65*key)*dark*lerp(.58,1,visibility);
  lit+=sqrt(albedo)*float3(.11,.15,.21)*rim*lerp(.45,.85,night);
 }
 // Aproximación de la reflexión del cielo a falta del cubo WebGPU.
 lit+=lerp(float3(.60,.66,.72),float3(.08,.10,.18),night)*(.5+.5*n.y)*(worker?.024:.012);
 float3 grade=pow(saturate(lit*(lit*2.51+.03)/(lit*(lit*2.43+.59)+.14)),1/2.2);
 float lum=dot(grade,float3(.299,.587,.114)),edge=length(fwidth(n))*2;
 grade=lerp(lum.xxx,grade,worker?1.12:1.08);
 if(worker){
  float ink=max(max(1-smoothstep(.10,.36,nv),smoothstep(.26,.58,edge)),smoothstep(.30,.62,length(fwidth(albedo))*4)*.35);
  grade=lerp(grade,lerp(float3(.28,.18,.07),float3(.08,.09,.13),night),ink*.38);
 }else{
  grade=lerp(grade,saturate((grade-.40)*1.10+.40),smoothstep(.02,.14,grade));
  grade*=1-.10*smoothstep(.30,.68,edge);
 }
 lit=pow(max(0,grade),2.2);
 // Solo UNORM requiere codificación manual antes de la niebla del mundo.
 if(actorPbr.z>.5){
  float3 c=max(lit,0);
  lit=lerp(12.92*c,1.055*pow(c,1.0/2.4)-.055,step(.0031308,c));
 }
 lit=lerp(lit,skyColor(i.p.xy/visual.zw),fogAmount(i.world));
 return float4(saturate(lit),actorSurface.z<1.5?1:tex.a);
}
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
