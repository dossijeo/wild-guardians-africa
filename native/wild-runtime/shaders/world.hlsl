cbuffer Camera : register(b0,space1) {float4x4 vp;};
// Tras worldBounds: hasta 12 entradas {x,y,z,peso}; peso cero desactiva la luz.
cbuffer Scene : register(b0,space3) {
 float4 eyeNight, visual, fogColor, worldBounds, entranceLights[12];
 float4x4 sunVP;
 float4 footprints[12], viewForward, viewRight, viewUp, fluidOffset;
};
struct DefenseIn{float3 p:TEXCOORD0;float4 color:TEXCOORD1;float4 normalTime:TEXCOORD2;};
struct DefenseOut{float4 p:SV_Position;float4 color:TEXCOORD0;float4 normalTime:TEXCOORD1;float3 world:TEXCOORD2;};
DefenseOut defenseVS(DefenseIn i){
    DefenseOut o;
    o.p=mul(vp,float4(i.p,1));o.color=i.color;o.normalTime=i.normalTime;o.world=i.p;
    if(i.normalTime.w < -1.5){
        // Signed corners span a full reference diameter plus ten pixels
        // of local glow on each side. Depth is the unmodified source depth.
        float depth=max(.1,o.p.w);
        float size=i.normalTime.w < -2.5 ? clamp(850*i.color.z/depth,6,160) : clamp(168/depth,5,16);
        // Trade the imperceptible outer glow for a broader core, without
        // increasing fragment coverage at any camera distance.
        float extent=(i.normalTime.w < -2.5 ? size : clamp(95/depth,2,11))+20;
        o.p.xy+=i.color.xy*i.normalTime.xy*extent*o.p.w;
        o.normalTime.xy=i.color.xy*(extent/size);
        // Variance of the authored five-tap blur with a three-pixel step.
        float variance=size*size/40;
        o.normalTime.z=variance/(variance+24.1);
        return o;
    }
    // D3D perspective Z = A - B / depth, B = near*far/(far-near).
    // Pull guide depth towards the viewer by 0.85 m, preserving screen XY.
    if(i.normalTime.w<0 && o.p.w>1) o.p.z-=(.1*450/449.9)*.85/(o.p.w-.85);
    return o;
}
// Same spherical hex grid, scan and Fresnel coefficients as webgpu-vfx-geometry.js.
float4 defensePS(DefenseOut i):SV_Target {
    bool plain=dot(i.normalTime.xyz,i.normalTime.xyz)<.01;
    float3 n=normalize(plain ? float3(1,0,0) : i.normalTime.xyz);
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
    if(i.normalTime.w < -1.5){
        // Local approximation of AwakeningGlow. Keep the existing alpha
        // blend and leave unrelated turquoise surfaces untouched.
        float r2=dot(i.normalTime.xy,i.normalTime.xy);
        float core=exp(-28*r2), body=exp(-5*r2)*(1-smoothstep(.7,1,sqrt(r2)));
        float k=i.normalTime.z;
        float glow=1.5*k*exp(-5*k*r2);
        float3 tint=i.normalTime.w < -2.5 ? float3(.02,1,.70) : float3(.18,.95,.75)+.75*core;
        float3 rgb=(body*tint+glow*float3(.015,1,.68))/max(body+glow,.00001);
        return float4(sqrt(saturate(rgb)),saturate(i.color.a*(body+glow)));
    }
    float4 shaded=float4(i.color.rgb*(rim*.62+grid*.12+.74),clamp(i.color.a*(rim*.72+grid*.23+scan*.022+.032),0,.85));
    return plain?i.color:shaded;
}
Texture2D map : register(t0,space2);SamplerState smp : register(s0,space2);
Texture2D<float> sunMap : register(t1,space2);SamplerComparisonState sunSampler : register(s1,space2);
// Los canales son matrices Skeleton.update column-major; los índices son
// offsets de float4, no bytes. Cada submalla conserva su bind e inversa.
// SDL D3D12 expone buffers de almacenamiento como SRV RAW de 32 bits.
ByteAddressBuffer vertexData : register(t0,space0);
cbuffer ActorPose : register(b1,space1){float4x4 actorBind;float4 neckPivot;uint4 lookJoints;float4 actorPlacement;float4 actorTiming;uint4 actorOffsets;uint4 actorOffsets2;uint upperBody;uint lowerSpine;float2 torso;uint faceTraits;float mouthY;float invFaceHeight;uint faceJoints;float3 eyeCentre;float mouth;float2 gaze;float smile;float facePad;};
Texture2D skyDay : register(t2,space2);SamplerState skyDaySampler : register(s2,space2);
Texture2D skyNight : register(t3,space2);SamplerState skyNightSampler : register(s3,space2);
// Actor: normal and metallic/roughness. Water: day and night environment.
Texture2D detailA : register(t4,space2);SamplerState detailSamplerA : register(s4,space2);
Texture2D detailB : register(t5,space2);SamplerState detailSamplerB : register(s5,space2);
cbuffer ActorMaterial : register(b1,space3){float4 actorFactor;float4 actorSurface;float4 actorPbr;};
struct FullOut {float4 p:SV_Position;float2 uv:TEXCOORD0;};
FullOut screenVS(uint id:SV_VertexID){FullOut o;float2 p=float2((id<<1)&2,id&2);o.p=float4(p*float2(2,-2)+float2(-1,1),0,1);o.uv=p;return o;}
// Both panoramas already include the latitude, exposure and atmosphere of
// webgpu-native-sky.js. Sample level zero across the longitude seam.
float2 panoramaUv(float3 dir){
 return float2(atan2(dir.z,dir.x)*.15915494309+.5,acos(clamp(dir.y,-1,1))*.31830988618);
}
// Generate stars at fragment precision, as in the WebGPU sky. Baking them
// into the HDR panorama blurs their sub-texel cores and changes cell hashes.
float skyHash(float2 p){
 float3 q=frac(p.xyx*float3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+19.19);
 return frac((q.x+q.y)*q.z);
}
float starLayer(float2 p,float threshold){
 float2 cell=floor(p);
 float h=skyHash(cell);
 [branch] if(h<threshold) return 0;
 float2 shift=(float2(skyHash(cell+17.3),skyHash(cell+43.7))-.5)*.34;
 float d=length((frac(p)-.5-shift)*float2(1,.82));
 float strength=(h-threshold)/(1-threshold);
 return (1-smoothstep(0,.16,d)+.45*(1-smoothstep(0,.36,d)))*strength*strength*strength;
}
float3 skyDirection(float3 dir){
 float2 uv=panoramaUv(dir);
 [branch] if(eyeNight.w<=0) return skyDay.SampleLevel(skyDaySampler,uv,0).rgb;
 float stars=starLayer((uv+float2(.07,0))*float2(420,210),.9885)
             +1.15*starLayer((uv*float2(1.07,1.21)+13.7)*float2(760,380),.9952);
 float glow=.92+.08*sin(dot(uv,float2(1731,947))*6.28318530718);
 float3 dark=saturate(skyNight.SampleLevel(skyNightSampler,uv,0).rgb+
                      float3(.58,.70,1)*stars*(1-smoothstep(.58,.94,uv.y))*glow);
 [branch] if(eyeNight.w>=1) return dark;
 return lerp(skyDay.SampleLevel(skyDaySampler,uv,0).rgb,dark,eyeNight.w);
}
float3 skyColor(float2 uv){
 float2 ndc=float2(2*uv.x-1,1-2*uv.y);
 return skyDirection(normalize(viewForward.xyz+viewRight.xyz*ndc.x+viewUp.xyz*ndc.y));
}
float4 skyPS(FullOut i):SV_Target{return float4(skyColor(i.uv),1);}
struct GroundIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;float3 color:TEXCOORD3;float2 context:TEXCOORD4;};
struct PropIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;float4 placement:TEXCOORD3;float4 details:TEXCOORD4;};
struct Out{float4 p:SV_Position;float3 world:TEXCOORD0;float3 normal:TEXCOORD1;float2 uv:TEXCOORD2;float3 color:TEXCOORD3;float2 context:TEXCOORD4;};
Out terrainVS(GroundIn v){Out o;o.world=v.p;o.normal=v.n;o.uv=v.uv;o.color=v.color;o.context=v.context;o.p=mul(vp,float4(v.p,1));return o;}
// CULT V4. The converter verifies these 40 triples against the source GLB and
// balance. Height, foliage radius and bridge width relative to the interval.
// Scalar selects avoid the function-local constant array that previously
// appeared before the first branch of every vertex invocation in SPIR-V.
void cropStages(uint pair, out float3 a, out float3 b){
    uint species=pair>>2, stage=pair&3u;
    float3 s0,s1,s2,s3,s4;
    [branch] if(species<4u){
        [branch] if(species<2u){
            [branch] if(species<1u){
                s0=float3(0.691505000,0.490689000,0.036133695);
                s1=float3(1.181945000,0.623969000,0.028490028);
                s2=float3(1.595030000,0.521829000,0.029629630);
                s3=float3(1.767040000,0.549147000,0.033670034);
                s4=float3(1.782705000,0.570351000,0.000000000);
            }else{
                s0=float3(0.504635000,0.319928000,0.024089130);
                s1=float3(0.804835000,0.427629000,0.018993352);
                s2=float3(0.989625000,0.463973000,0.019753086);
                s3=float3(1.055175000,0.469470000,0.022446689);
                s4=float3(1.076865000,0.494897000,0.000000000);
            }
        }else{
            [branch] if(species<3u){
                s0=float3(0.440620000,0.333721000,0.054200542);
                s1=float3(0.924110000,0.375901000,0.042735043);
                s2=float3(1.223220000,0.445057000,0.044444444);
                s3=float3(1.221010000,0.463177000,0.050505051);
                s4=float3(1.532585000,0.514235000,0.000000000);
            }else{
                s0=float3(0.768270000,0.178287000,0.017115961);
                s1=float3(0.910825000,0.607020000,0.013495277);
                s2=float3(1.538610000,0.648104000,0.014035088);
                s3=float3(1.574390000,0.619443000,0.015948963);
                s4=float3(1.739935000,0.547178000,0.000000000);
            }
        }
    }else{
        [branch] if(species<6u){
            [branch] if(species<5u){
                s0=float3(0.594985000,0.364639000,0.044345898);
                s1=float3(1.169330000,0.451920000,0.034965035);
                s2=float3(1.555600000,0.546002000,0.036363636);
                s3=float3(1.797490000,0.500049000,0.041322314);
                s4=float3(1.975415000,0.507132000,0.000000000);
            }else{
                s0=float3(0.640955000,0.367063000,0.069686411);
                s1=float3(1.013310000,0.376839000,0.054945055);
                s2=float3(1.279775000,0.401289000,0.057142857);
                s3=float3(1.381160000,0.489289000,0.064935065);
                s4=float3(1.401420000,0.413858000,0.000000000);
            }
        }else{
            [branch] if(species<7u){
                s0=float3(0.612865000,0.350376000,0.020325203);
                s1=float3(1.019240000,0.406229000,0.016025641);
                s2=float3(1.201675000,0.459477000,0.016666667);
                s3=float3(1.229640000,0.549069000,0.018939394);
                s4=float3(1.293525000,0.546676000,0.000000000);
            }else{
                s0=float3(0.517105000,0.296844000,0.029563932);
                s1=float3(0.448540000,0.431354000,0.023310023);
                s2=float3(0.473770000,0.411058000,0.024242424);
                s3=float3(0.565440000,0.458088000,0.027548209);
                s4=float3(0.563435000,0.519889000,0.000000000);
            }
        }
    }
    a=stage<2u ? (stage==0u?s0:s1) : (stage==2u?s2:s3);
    b=stage<2u ? (stage==0u?s1:s2) : (stage==2u?s3:s4);
}
// crop-bridges.cjs packs 29 bits per finite float without changing WGL stride.
uint cropWord(float f){
 uint u=asuint(f);
 return (u&0x0fffffffu)|((u>>3)&0x10000000u);
}
float3 cropRoot(uint code){
 return float3((code&511u)/510.0-.5, ((code>>9)&2047u)*(2.0/2047), (code>>20)/510.0-.5);
}
float3 cropNormal(uint code){
 float2 p=float2(code&1023u,(code>>10)&1023u)*(2.0/1023)-1;
 float3 n=float3(p,1-abs(p.x)-abs(p.y));
 if(n.z<0)n.xy=(1-abs(p.yx))*float2(p.x<0?-1:1,p.y<0?-1:1);
 return normalize(n);
}
float4 cropSpin(uint code, float t){
 float3 s=(float3(code&511u,(code>>9)&511u,(code>>18)&511u)/510.0-.5)*1.41421356;
 float4 q=float4(s,sqrt(saturate(1-dot(s,s))));
 uint k=code>>27;
 q=k==0u?q.wxyz:k==1u?q.zwxy:k==2u?q.yzwx:q;
 if(q.w<0)q=-q;
 float angle=acos(saturate(q.w)),sn=sin(angle);
 return sn<.0001?float4(0,0,0,1):float4(q.xyz*(sin(t*angle)/sn),cos(t*angle));
}
float3 cropRotate(float3 v,float4 q){return v+2*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
float3 cropShape(float2 target,float2 own,float folded){
 return float3((target.x-.1)/max(.12,own.x-.1),clamp(target.y/max(.08,own.y),.25,2.8),folded);
}
float3 cropBase(float3 p,float3 shape){
 float mask=smoothstep(.1,.22,p.y),above=max(0,p.y-.1);
 float leaf=mask*smoothstep(.035,.22,length(p.xz))*shape.z;
 p.y+=above*mask*(shape.x-1)+leaf*(.10+above*.12);
 p.xz*=lerp(1,shape.y,mask)*(1-.16*leaf);
 return p;
}
void cropPose(inout PropIn v){
 uint code=uint(-v.details.w),mode=(code>>17)-1u;
 float u=((code>>7)&1023u)/1023.0;
 // Restore the ordinary crop spell signal before applying it to the pose.
 float pulse=(code&63u)/63.0;
 v.details.w=pulse==0?0:-pulse-((code&64u)!=0u?2.0:0.0);
 v.placement.w=1;
 float3 shape;
 bool bridge=mode>=32u && mode<64u;
 uint organ=0u;
 float3 peerShape=0;
 if(mode>=64u){
    float e=u*u*(3-2*u);
    shape=float3(lerp(.045,1,e),lerp(.30,1,e),.55*(1-e));
 }else{
    float3 a,b;
    cropStages(mode&31u,a,b);
    float local=bridge ? .81+(u-.5)*a.z : u;
    float e=local*local*(3-2*local);
    float2 target=lerp(a.xy,b.xy,e);
    organ=bridge?cropWord(v.n.x):0u;
    float role=bridge?float((organ>>20)&1u):(local>=.81?1.0:0.0);
    shape=cropShape(target,lerp(a.xy,b.xy,role),role*.30*(1-e));
    peerShape=cropShape(target,lerp(b.xy,a.xy,role),(1-role)*.30*(1-e));
 }
 float mask=smoothstep(.1,.22,v.p.y);
 float3 p=cropBase(v.p,shape);
 float3 n=bridge?cropNormal(organ):v.n;
 n=normalize(n/lerp(float3(1,1,1),shape.yxy,mask));
 [branch] if(bridge){
    float role=float((organ>>20)&1u);
    uint kind=(organ>>21)&3u,uv=cropWord(v.uv.y);
    float phase=(float(organ>>23)-31)*(.65/31);
    float t=saturate(u+phase*sin(3.14159265*u)*.055);
    t=t*t*t*(t*(t*6-15)+10);
    float away=lerp(t,1-t,role),size=sqrt(saturate(1-away));
    if(kind==0u)p.y-=.75*pow(saturate(away),6);
    else{
       float3 root=cropBase(cropRoot(cropWord(v.n.y)),shape);
       float3 peer=cropBase(cropRoot(cropWord(v.n.z)),peerShape);
       float3 pivot=lerp(root,peer,away);
       if(kind==1u){
          p.xz=lerp(pivot.xz,p.xz,size);
          n=normalize(float3(n.x,n.y*max(size,.001),n.z));
       }else{
          float4 q=cropSpin(cropWord(v.uv.x),away);
          p=pivot+cropRotate(p-root,q)*size;
          n=normalize(cropRotate(n,q));
       }
    }
    v.uv=float2(uv&16383u,uv>>14)/16383.0;
 }
 v.n=n;
 v.p=p;
}
Out propVS(PropIn v){
 Out o;float c=cos(v.details.x),s=sin(v.details.x);float3 p=v.p*v.placement.w,n=v.n;p.x*=v.details.z;n.x/=v.details.z;
 p.xz=float2(p.x*c+p.z*s,-p.x*s+p.z*c);n.xz=float2(n.x*c+n.z*s,-n.x*s+n.z*c);p+=v.placement.xyz;
 o.context=float2(v.details.w,0);
 if(v.details.w<0){
    float response=-v.details.w-(v.details.w < -1.5 ? 2 : 0), height=max(0,p.y-v.placement.y);
    float phase=dot(v.placement.xz,float2(.73,1.21));
    p.xz+=float2(cos(phase),sin(phase))*(.12*response*height);
    p.y+=.06*response*height;
    o.context.y=response*saturate(height*2);
 }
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
// The compacted attribute is an absolute index, independent of the backend's
// interpretation of first_instance for built-in shader IDs.
Out virtualSceneryVS(float3 p:TEXCOORD0, float3 n:TEXCOORD1, float2 uv:TEXCOORD2, uint id:TEXCOORD3) {
    PropIn v;
    v.p=p; v.n=n; v.uv=uv;
    v.placement=asfloat(vertexData.Load4(id*32));
    v.details=asfloat(vertexData.Load4(id*32+16));
    return propVS(v);
}
// SDL binds this entry only to crop batches. WebGPU can continue sharing
// one pipeline, so test the instance tag before touching bridge channels.
Out virtualPropVS(float3 p:TEXCOORD0, float3 n:TEXCOORD1, float2 uv:TEXCOORD2, uint id:TEXCOORD3) {
    PropIn v;
    v.p=p; v.n=n; v.uv=uv;
    v.placement=asfloat(vertexData.Load4(id*32));
    v.details=asfloat(vertexData.Load4(id*32+16));
    [branch] if(v.details.w<=-131072.0)cropPose(v);
    return propVS(v);
}
struct ActorIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;uint4 joints:TEXCOORD3;float4 weights:TEXCOORD4;float4 color:TEXCOORD5;};
struct ActorOut{float4 p:SV_Position;float3 world:TEXCOORD0;float3 normal:TEXCOORD1;float2 uv:TEXCOORD2;float4 color:TEXCOORD3;float4 lash:TEXCOORD4;};
float4x4 actorBone(uint bone,uint offset){
 uint i=offset+bone*4;
 return transpose(float4x4(asfloat(vertexData.Load4(i*16)),asfloat(vertexData.Load4((i+1)*16)),
                           asfloat(vertexData.Load4((i+2)*16)),asfloat(vertexData.Load4((i+3)*16))));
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
ActorOut actorVS(ActorIn v, uint vertex:SV_VertexID){
 if(mouth>0){
    uint offset=lookJoints.z+vertex*24;
    v.p+=asfloat(vertexData.Load3(offset))*mouth;
    v.n+=asfloat(vertexData.Load3(offset+12))*mouth;
 }
 if(actorTiming.w<0){
    float stage=-actorTiming.w*4;
    uint lo=min((uint)stage,3u), hi=lookJoints.z+vertex*96+lo*24;
    float3 dp=0,dn=0;
    if(lo>0){dp=asfloat(vertexData.Load3(hi-24));dn=asfloat(vertexData.Load3(hi-12));}
    v.p+=lerp(dp,asfloat(vertexData.Load3(hi)),stage-lo);
    v.n+=lerp(dn,asfloat(vertexData.Load3(hi+12)),stage-lo);
 }
 float4 lash=float4(v.p,facePad);
 // A single continuous field covers the skin, eyes, animated lids and mouth.
 // Evaluate after expression deltas but before skinning. All four rigs share bind axes.
 if(faceTraits!=0){
    float h=(v.p.y-mouthY)*invFaceHeight;
    if(h>-.85 && h<1.85 && v.p.z>-.10){
        float4 traits=float4((faceTraits>>uint4(0,8,16,24))&255u)/127.5-1;
        // Compact, smooth jaw, cheek and eye bands with zero slope at the edges.
        float3 q=(h-float3(0,.45,1))*float3(1.18,1,1.18);
        float3 f=saturate(1-q*q);
        float3 bands=f*f, slope=-4*q*f*float3(1.18,1,1.18)*invFaceHeight;
        float front=saturate((v.p.z+.10)*4);
        float head=smoothstep(0,.65,dot(float4(((1u<<(v.joints&31u))&faceJoints)!=0),v.weights));
        if(eyeCentre.x>0 && head>0){
            float face=head*smoothstep(eyeCentre.z-.14,eyeCentre.z-.04,v.p.z);
            // The eyes are painted on the face. Move the central patch, tapering at the lid.
            float2 eye=(float2(abs(v.p.x),v.p.y)-eyeCentre.xy)/float2(.073,.068);
            float iris=1-smoothstep(.15,1,dot(eye,eye));
            v.p.xy+=gaze*float2(.012,.008)*iris*face;
            float brow=1-smoothstep(.012,.061,abs(v.p.y-eyeCentre.y-.105));
            float inner=1-smoothstep(.045,.17,abs(v.p.x));
            float concern=saturate(-smile*1.8), surprise=saturate(gaze.y*1.5);
            v.p.y+=brow*face*(.021*concern*(inner-.32)+.018*surprise);
            float corner=smoothstep(.008,.086,abs(v.p.x))*(1-smoothstep(.092,.156,abs(v.p.x)));
            float lip=saturate(1-h*h*6);
            v.p.y+=(.011*smile-.014*concern-.011*surprise)*corner*lip*lip*face;
            v.p.x+=(.065*smile-.23*surprise)*v.p.x*lip*face;
        }
        float w=head*front*front*(3-2*front), dw=head*24*front*(1-front);
        float3 width=traits.xyz*float3(.098,.052,.079);
        float3 shift=float3(v.p.x*dot(width,bands),-.015*traits.w*bands.x,.014*traits.y*bands.y);
        float3 dy=float3(v.p.x*dot(width,slope),-.015*traits.w*slope.x,.014*traits.y*slope.y);
        // Cofactors of the local Jacobian keep the lighting attached to the new surface.
        float3 X=float3(1+w*dot(width,bands),0,0);
        float3 Y=float3(0,1,0)+w*dy, Z=float3(0,0,1)+dw*shift;
        v.n=normalize(v.n.x*cross(Y,Z)+v.n.y*cross(Z,X)+v.n.z*cross(X,Y));
        v.p+=w*shift;
    }
 }
 float4x4 local;
 float4 position=float4(v.p,1), normal=float4(v.n,0);
 if(actorOffsets.z==1u){
  local=actorSample(actorOffsets.w);
 }else{
  // Worker body uses five bits each for normal, hoe and can. Other rigs retain ten bits.
  uint4 joints=(v.joints>>actorOffsets.z)&lookJoints.w;
  float4x4 skin=(float4x4)0;
  [unroll] for(uint j=0;j<4;j++){
   skin+=actorSample(joints[j])*v.weights[j];
  }
  // Apply bind to the two vectors instead of multiplying two matrices per vertex.
  local=skin;
  position=mul(actorBind,position);
  normal=mul(actorBind,normal);
 }
 float3 p=mul(local,position).xyz*actorPlacement.w;
 float3 n=mul(local,normal).xyz;
 if(actorOffsets2.z!=0 || actorOffsets2.w!=0){
    float4 mask=0,body=0;
    [unroll] for(uint k=0;k<4;k++){
        uint id=v.joints[k]&31u;
        uint bit=1u<<(id&31u);
        body[k]=(upperBody&bit)!=0 ? 1 : ((lowerSpine&bit)!=0 ? .45 : 0);
        mask[k]=id==lookJoints.x ? .45 : ((bit&lookJoints.y)!=0 ? 1 : 0);
    }
    float weight=smoothstep(0,.95,dot(mask,v.weights));
    float3 pivot=mul(actorSample(lookJoints.x),neckPivot).xyz*actorPlacement.w;
    // A relaxed hand hangs below the waist. Fade out the additive turn
    // down the arm so that a glance doesn't twist the fingertips at the hip.
    float hang=smoothstep(.57,.84,p.y/max(.001,pivot.y));
    float2 follow=torso*(saturate(dot(body,v.weights))*hang);
    float2 turn=(asfloat(actorOffsets2.zw)-follow)*weight;
    float2 cs=cos(turn),sn=sin(turn);
    if(weight>0){
    p-=pivot;
    p.yz=float2(p.y*cs.y+p.z*sn.y,-p.y*sn.y+p.z*cs.y);
    n.yz=float2(n.y*cs.y+n.z*sn.y,-n.y*sn.y+n.z*cs.y);
    p.xz=float2(p.x*cs.x+p.z*sn.x,-p.x*sn.x+p.z*cs.x);
    n.xz=float2(n.x*cs.x+n.z*sn.x,-n.x*sn.x+n.z*cs.x);
    p+=pivot;
    }
    if(any(follow!=0)){
        // Rotate the upper chain together around a point below the neck.
        float3 waist=float3(pivot.x,pivot.y*.58,pivot.z);
        p-=waist;
        cs=cos(follow);sn=sin(follow);
        p.yz=float2(p.y*cs.y+p.z*sn.y,-p.y*sn.y+p.z*cs.y);
        n.yz=float2(n.y*cs.y+n.z*sn.y,-n.y*sn.y+n.z*cs.y);
        p.xz=float2(p.x*cs.x+p.z*sn.x,-p.x*sn.x+p.z*cs.x);
        n.xz=float2(n.x*cs.x+n.z*sn.x,-n.x*sn.x+n.z*cs.x);
        p+=waist;
    }
 }
 float c=cos(actorTiming.x),s=sin(actorTiming.x);
 p.xz=float2(p.x*c+p.z*s,-p.x*s+p.z*c);n.xz=float2(n.x*c+n.z*s,-n.x*s+n.z*c);
 ActorOut o;o.lash=lash;o.world=p+actorPlacement.xyz;o.normal=n;o.uv=v.uv;o.color=v.color;o.p=mul(vp,float4(o.world,1));
 if(actorTiming.w>.5) o.p=float4(p.xy/.56,.5-p.z*.4,1);
 return o;
}
// The index buffer is mesh-local with base vertex zero. WGF stores
// interleaved position and normal deltas in exactly this vertex order.
ByteAddressBuffer faceDeltas : register(t1,space0);
cbuffer FacialPose : register(b2,space1) {
 uint4 faceInfo;
 uint4 faceTargets[16];
};
ActorOut speakingVS(ActorIn v, uint vertex:SV_VertexID){
 [loop] for(uint j=0;j<faceInfo.x;j++){
  uint pos=faceTargets[j].x+24*vertex;
  float weight=asfloat(faceTargets[j].y);
  v.p+=asfloat(faceDeltas.Load3(pos))*weight;
  v.n+=asfloat(faceDeltas.Load3(pos+12))*weight;
 }
 return actorVS(v,vertex);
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
// Reset only the scissored part of an existing shadow map.
float resetSunPS() : SV_Depth { return 1.0; }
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
  uint bits=4095u;
  [branch] if(fogColor.w<0){
   float2 origin=eyeNight.xz+16*viewForward.xz;
   uint2 cell=uint2(clamp(floor((world.xz-origin)/12)+2,0,3));
   uint4 masks=uint4(viewForward.w,viewRight.w,viewUp.w,-1-fogColor.w);
   bits=masks[cell.x]&(masks[cell.y]>>12);
  }
  [loop] while(bits!=0u){
   uint j=firstbitlow(bits);
   bits&=bits-1u;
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
 float3 local=surfaceLight(color,normal,world);
 float fog=fogAmount(world);
 [branch] if(fog<=0) return local;
 return lerp(local,skyColor(pixel/visual.zw),fog);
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
 // Desert sand: preserve the dune and gravel tones, but use the grain as
 // relief instead of multiplying the warm tint into the same pigment twice.
 if(visual.y==5){
  float grain=dot(textureColor,float3(.25,.60,.15));
  float3 sand=i.color*float3(1.,1.105,1.30);
  field=sand*(.50+.60*grain+.13*detail);
  trail=lerp(sand,float3(.72,.57,.40),.72)*(.68+.49*detail);
 }
 float3 c=lerp(field,trail,wear)*actorShade(i.world.xz);
 return float4(saturate(lighting(c,i.normal,i.world,i.p.xy)),1);}
float4 propColor(Out i,bool front,float4 c){
 if(i.context.x<0)c.rgb+=(i.context.x < -1.5 ? float3(.29,.12,.36) : float3(.17,.31,.06))*i.context.y;
 return float4(saturate(lighting(c.rgb,i.normal*(front?1:-1),i.world,i.p.xy)),c.a);}
// The crop atlas is verified opaque when the library is built. Keep this
// entry free of discard so that hidden samples can fail depth before shading.
float4 cropPS(Out i,bool front:SV_IsFrontFace):SV_Target{
 return propColor(i,front,map.Sample(smp,i.uv));
}
float4 propPS(Out i,bool front:SV_IsFrontFace):SV_Target{float4 c=map.Sample(smp,i.uv);
 if(i.context.x>0){
    float3 pigment=i.color*actorShade(i.world.xz)*float3(.88,.90,.94);
    if(i.context.x<1.5)pigment*=lerp(float3(.64,.60,.34),c.rgb,.28);
    return float4(saturate(lighting(pigment,i.normal,i.world,i.p.xy)),1);
 }
 clip(c.a-.15);
 return propColor(i,front,c);}
float4 actorPS(ActorOut i,bool front:SV_IsFrontFace):SV_Target{
 float4 tex=map.Sample(smp,i.uv)*actorFactor*i.color;
 float3 sampled=detailA.Sample(detailSamplerA,i.uv).xyz*2-1;
 float4 mr=detailB.Sample(detailSamplerB,i.uv);
 // Chart in the original head coordinates, before identity warp and skinning.
 // Positive tag = painted face, negative = animated upper lid. The two
 // surfaces meet on the same ink line and never draw a second outline.
 float2 chart=float2(abs(i.lash.x)*1400-40+(i.lash.x>0?256:0),150+(1.30352-i.lash.y)*1400);
 float2 pixel=float2(1./512.,1./256.);
 float2 gradX=ddx(i.lash.xy)*float2(i.lash.x>0?1400:-1400,-1400)*pixel;
 float2 gradY=ddy(i.lash.xy)*float2(i.lash.x>0?1400:-1400,-1400)*pixel;
 if(abs(i.lash.w)>.5){
  mr=1;
  float t=abs(i.lash.w)-1;
  if(t>0 && abs(i.lash.x)>.042 && abs(i.lash.x)<.2 && i.lash.z>.14 && chart.y>28 && chart.y<248){
   float2 uv=(chart+.5)*pixel;
   float4 motion=detailB.SampleLevel(detailSamplerB,float2(uv.x,.5/256.),0)*255.-64.;
   float4 skin=detailB.SampleLevel(detailSamplerB,float2(uv.x,1.5/256.),0);
   float stage=t*4;
   uint k=min((uint)stage,3u);
   float4 from=float4(0,motion.xyz);
   // The visible rim reaches the crease before the lid mesh finishes folding.
   // Match its speed at the last key and ease into the closed lash line.
   float close=saturate(stage-3.);
   float travel=lerp(from[k],motion[k],stage-k+close*(1.-close));
   float edge=skin.a*255.;
   float src=edge+(chart.y-travel-edge)*(1+.48*t);
   float blend=smoothstep(0,.085,t);
   float3 pigment=tex.rgb;
   if(i.lash.w>0){
    float region=detailB.SampleGrad(detailSamplerB,uv,gradX,gradY).r;
    float ink=region*(1-smoothstep(.30,.49,pigment.r));
    pigment=lerp(pigment,pow(max(0,(skin.rgb+.055)/1.055),2.4),ink);
   }
   float coverage=detailB.SampleGrad(detailSamplerB,float2(uv.x,(max(20.,src)+.5)/256.),gradX,gradY).a;
   tex.rgb=lerp(tex.rgb,lerp(pigment,float3(.004,.003,.003),coverage),blend);
  }
 }
 float3 dx=ddx(i.world),dy=ddy(i.world);float2 du=ddx(i.uv),dv=ddy(i.uv);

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
 // Evaluate derivatives before per-fragment discard and conditional returns.
 float actorEdge=length(fwidth(n))*2;
 float actorAlbedoEdge=length(fwidth(max(0,tex.rgb)))*4;
 if(actorSurface.x<.5&&!front)discard;
 if(actorSurface.z>.5&&actorSurface.z<1.5)clip(tex.a-actorSurface.w);

 // Misma separación que en webgpu-desert-toon.js y webgpu-beast-toon.js.
 // La luz y la curva fílmica trabajan sobre el albedo lineal del modelo.
 float3 sun=normalize(float3(-.4,.8,.6)),view=normalize(eyeNight.xyz-i.world);
 // Tutorial portrait: stable warm key and cool fill, independent of world fog.
 if(actorPbr.w>5.5&&actorPbr.w<6.5){
  float key=saturate(dot(n,normalize(float3(-2,3,4))));
  float fill=saturate(dot(n,normalize(float3(2,1,2))));
  float rim=pow(1-saturate(abs(n.z)),3);
  float3 light=lerp(float3(.16,.12,.10),float3(.70,.62,.48),n.y*.5+.5)+
               key*float3(.96,.80,.66)+fill*float3(.32,.40,.48);
  float3 c=tex.rgb*light+float3(.28,.16,.045)*rim;
  if(actorPbr.z>.5)c=lerp(c*12.92,1.055*pow(max(0,c),1.0/2.4)-.055,step(.0031308,c));
  return float4(saturate(c),tex.a);
 }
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
  bool ritual=actorPbr.w>7.5;
  if(ritual){
   tint=float3(.13843,1,.70110);
   float pulse=(age-2.05)/.13;
   glow=.12+.65*exp(-pulse*pulse);
   reveal=1.12*smoothstep(.08,.48,age);
   dissolve=1.05*smoothstep(2.35,2.8,age);
  }else if(actorPbr.w>6.5){tint=1;glow=.08;reveal=1.12;dissolve=0;}
  float noise=frac(sin(dot(floor(i.world*55),float3(12.9898,78.233,37.719)))*43758.5453);
  if(ritual)clip(smoothstep(0,.25,age)*(1-smoothstep(2.35,2.8,age))-noise);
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
  // Broad three-quarter light. Keep the far cheek in soft skylight under the brim.
  float3 side=float3(-view.z,0,view.x);
  float3 keyDir=normalize(.53*sun+.55*side+.53*view);
  float nl=dot(n,keyDir), key=saturate((nl+.19)/1.19)*lerp(.55,1,visibility);
  float3 keyColor=lerp(float3(1.21,1.01,.82),float3(.40,.49,.75),night);
  float3 sky=lerp(float3(.21,.26,.35),float3(.076,.107,.195),night);
  float3 bounce=lerp(float3(.27,.16,.11),float3(.16,.086,.057),night);
  lit=albedo*(keyColor*key+lerp(bounce,sky,saturate(.55+.5*n.y)));
  float3 halfDir=normalize(keyDir+view);
  float sheen=pow(saturate(dot(n,halfDir)),lerp(68,12,roughness));
  lit+=keyColor*sheen*key*lerp(.15,.024,roughness);
  float3 kicker=normalize(-side+float3(0,.58,0)-view*.42);
  float rim=pow(1-nv,2.4)*saturate(dot(n,kicker));
  lit+=lerp(float3(.38,.29,.18),float3(.22,.34,.54),night)*rim*(.36+sqrt(albedo));
 }else{
  // Keep the muzzle and shoulders readable across yaw. The sky and
  // ground fill the unlit side without flattening the underside of the jaw.
  float3 side=float3(-view.z,0,view.x);
  float3 keyDir=normalize(.48*sun+.65*side+.53*view);
  float nl=dot(n,keyDir),key=saturate(.88*nl+.12),shadow=lerp(.58,1,visibility);
  float3 keyColor=lerp(float3(1.24,1.08,.94),float3(.69,.67,.64),night);
  float3 fill=lerp(float3(.28,.28,.31),float3(.16,.18,.25),night)*(.81+.37*n.y);
  lit=albedo*(fill+keyColor*key*shadow);
  float fur=actorSurface.z<.5 ? saturate(1-i.color.a) : 0;
  float dark=saturate(1.2-13*max(albedo.r,max(albedo.g,albedo.b)));
  lit+=float3(.04,.039,.037)*(.35+.65*key)*dark*shadow*fur;
  // Broad satin highlight from the two cosines, with no extra texture.
  float sheen=saturate((nv+nl)*1.48-1.76);
  lit+=keyColor*(sheen*sheen*shadow*.022);
  float rim=(1-nv)*(1-nv)*saturate(.65*n.y-dot(n,side)-.24*nv);
  lit+=(.14+sqrt(albedo))*lerp(float3(.25,.21,.16),float3(.17,.24,.35),night)*rim;
 }
 // Aproximación de la reflexión del cielo a falta del cubo WebGPU.
  lit+=lerp(float3(.60,.66,.72),float3(.08,.10,.18),night)*(.5+.5*n.y)*(worker?.024:.012*(1-roughness*.6));
 float3 grade=pow(saturate(lit*(lit*2.51+.03)/(lit*(lit*2.43+.59)+.14)),1/2.2);
 float lum=dot(grade,float3(.299,.587,.114)),edge=actorEdge;
 grade=lerp(lum.xxx,grade,worker?1.12:1.08);
 if(worker){
  float ink=max(max(1-smoothstep(.10,.36,nv),smoothstep(.26,.58,edge)),smoothstep(.30,.62,actorAlbedoEdge)*.35);
  grade=lerp(grade,lerp(float3(.28,.18,.07),float3(.08,.09,.13),night),ink*.08);
 }else{
  grade=saturate((grade-.32)*1.075+.32);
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
Texture2D waterBed : register(t6,space2);
SamplerState bedSampler : register(s6,space2);
float bankHash(float2 v){
 return frac(sin(dot(v,float2(127.1,311.7)))*43758.5453);
}
float bankNoise(float2 p){
 float2 cell=floor(p),r=frac(p),f=r*r*(3-2*r);
 return lerp(lerp(bankHash(cell),bankHash(cell+float2(1,0)),f.x),
             lerp(bankHash(cell+float2(0,1)),bankHash(cell+1),f.x),f.y);
}
float4 waterPS(Out i):SV_Target{
 float t=visual.x*.65;
 float night=saturate(eyeNight.w);
 int biome=(int)floor(visual.y+.5);
 float2 bedUV=((i.world.xz-worldBounds.xy)*2+.5)/((worldBounds.zw-worldBounds.xy)*2+1);
 float3 bed=waterBed.SampleLevel(bedSampler,bedUV,0).rgb;
 float height=fluidOffset.z+dot(bed.rg,float2(65280,255))*(fluidOffset.w/65535.);
 float depth=max(0,i.world.y-height);
 float3 result;
 if(biome==3){
  // Volcanic water in the WebGPU world is lava, with moving cellular crust.

  float2 p=i.world.zx*float2(.22,.45)*(.55*4.0);
  float2 flow0=p*.64+fluidOffset.xy+float2(-t*.018,t*.008);
  float2 flow=flow0+float2(sin(flow0.y*.91+t*.034),sin(flow0.x*.72-t*.029))*(.19*.72);
  float2 cell=floor(flow),q=frac(flow);
  float first=10,second=10;
  [unroll] for(int y=-1;y<=1;y++) [unroll] for(int x=-1;x<=1;x++){
   float2 o=float2(x,y),site=cell+o;
   float3 a=frac(float3(site.x+7.1,site.y+7.1,site.x+7.1)*float3(.1031,.1030,.0973));
   a+=dot(a,a.yzx+19.19);
   float hx=frac((a.x+a.y)*a.z);
   float3 b=frac(float3(site.x+31.7,site.y+31.7,site.x+31.7)*float3(.1031,.1030,.0973));
   b+=dot(b,b.yzx+19.19);
   float hy=frac((b.x+b.y)*b.z);
   float2 d=o+.18+float2(hx,hy)*.64-q;
   float dist=dot(d,d);
   second=min(second,max(first,dist));first=min(first,dist);
  }
  float gap=sqrt(second)-sqrt(first),aa=max(fwidth(gap),.008);
  float edge=1-smoothstep(.07-aa,.22+aa,gap);
  float core=1-smoothstep(.016-aa*.35,.055+aa*.35,gap);
  float heat=.5+.5*sin(p.x*.38+p.y*.53-t*.08);
  float3 paint=lerp(float3(66,29,22)/255.,float3(180,61,11)/255.,heat*.25+.40);
  paint=lerp(paint,float3(237,92,24)/255.,edge*.90);
  paint=lerp(paint,float3(255,226,132)/255.,core*.75);
  paint=saturate(paint*(.96+.04*sin(t*.6+p.x*.21)));
  float3 lit=pow(max(paint,0),2.2)*2.15;
  float3 filmic=pow(saturate(lit*(lit*2.51+.03)/(lit*(lit*2.43+.59)+.14)),1./2.2);
  float3 graded=filmic*float3(.99,1.03,1.07);
  result=lerp(dot(graded,float3(.299,.587,.114)).xxx,graded,1.02);
 }else{
  // Same two travelling slopes, seed and spatial frequencies as webgpu-water-material.js.
  float2 ripple=i.world.xz+fluidOffset.xy;
  float2 slope=(map.Sample(smp,(ripple*1.05+float2(t*.12,t*.07))/32).rg*3-1.5)*.17
              +(map.Sample(smp,(ripple*2.7+float2(-t*.16,t*.10))/32).rg*3-1.5)*.065;
  float3 n=normalize(float3(slope.x,1,slope.y));
  float3 view=normalize(eyeNight.xyz-i.world);
  if(biome==4){
   float calm=lerp(.25+.75*smoothstep(.12,.65,view.y),1,night);
   n=normalize(float3(n.x*calm,n.y,n.z*calm));
  }
  float fresnel=.022+.978*pow(1-saturate(dot(n,view)),5);
  float3 dir=normalize(reflect(-view,n));
  float2 uv=panoramaUv(dir),dayUV=uv;
  dayUV.y-=smoothstep(.10,.50,uv.y)*.025;
  float3 dayLight=detailA.SampleLevel(detailSamplerA,dayUV,.7).rgb*4;
  float3 nightLight=detailB.SampleLevel(detailSamplerB,uv,.7).rgb*4+float3(.025,.045,.10);
  float3 reflected=lerp(dayLight,nightLight,night);
  float3 base=biome==0?float3(98,121,103)/255.:
              biome==1?float3(72,127,112)/255.:
              biome==2?float3(135,154,66)/255.:
              biome==4?float3(69,110,128)/255.:float3(.42,.52,.45);
  base*=.72;
  if(biome==2)base=lerp(base,float3(.16,.29,.22),smoothstep(.10,.85,depth));
  float3 ambient=lerp(float3(.82,.90,.92),float3(.12,.22,.43)*1.55,night);
  float visibility=sunVisibility(i.world,.8);
  float3 lit=pow(max(base,0),2.2)*ambient*(visibility*.30+.70);
  lit=lerp(lit,reflected*.75,clamp(fresnel*.78,.18,.75));
  float3 l=normalize(float3(-.4,.8,.6)),halfway=normalize(view+l);
  float nv=max(dot(n,view),.015),nl=max(dot(n,l),0),nh=max(dot(n,halfway),0);
  const float rough=.22,a=rough*rough,a2=a*a,k=(rough+1)*(rough+1)*.125;
  float den=nh*nh*(a2-1)+1,D=a2/max(den*den*3.14159265,.0001);
  float G=nv/(nv*(1-k)+k)*nl/(nl*(1-k)+k);
  float F=.04+.96*pow(1-saturate(dot(halfway,view)),5);
  float spec=D*F*G/max(nv*nl*4,.001)*nl;
  float diffuse=(1-F)*(.004/3.14159265)*nl;
  float3 sunColor=lerp(float3(3.35,2.90,2.28),float3(.26,.40,.72)*1.55,night);
  lit+=(spec+diffuse)*sunColor*visibility*.55;
  float3 filmic=pow(saturate(lit*(lit*2.51+.03)/(lit*(lit*2.43+.59)+.14)),1./2.2);
  float3 graded=filmic*float3(.99,1.03,1.07);
  result=lerp(dot(graded,float3(.299,.587,.114)).xxx,graded,1.02);
  if(biome==4){
   float glint=smoothstep(.035,.081,slope.y+slope.x*.4);
   float3 canyon=result*float3(.64,1.12,.99)+float3(.024,.048,.014)+float3(.27,.29,.24)*glint*visibility;
   canyon=lerp(canyon,float3(.36,.69,.55),(1-smoothstep(.12,1,depth))*.70);
   result=lerp(result,canyon,1-night);
  }
 }
 float large=bankNoise(i.world.xz*.48),fine=bankNoise(i.world.xz*2.7);
 float edge=lerp(.015,.19,large)+fine*.035;
 float opacity=smoothstep(edge,edge+lerp(.075,.23,large),depth)*
               smoothstep(large*.35+.04,large*.35+.48,bed.b*4);
 if(biome==4){
  edge=lerp(.015,.07,large)+fine*.02;
  opacity=smoothstep(edge,edge+lerp(.24,.48,large),depth);
 }
 clip(opacity-.002);
 return float4(saturate(lerp(result,skyColor(i.p.xy/visual.zw),fogAmount(i.world))),opacity);
}

struct ShadowIn{float4 placement:TEXCOORD0;float4 details:TEXCOORD1;};
struct ShadowOut{float4 p:SV_Position;float2 uv:TEXCOORD0;};
ShadowOut shadowVS(ShadowIn i,uint v:SV_VertexID){static const float2 a[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 float radius=clamp(i.details.y,.35,4);float2 q=a[v];float3 p=i.placement.xyz+float3(q.x*radius,.035,q.y*radius);
 ShadowOut o;o.p=mul(vp,float4(p,1));o.uv=q;return o;}
ShadowOut residentShadowVS(uint id:TEXCOORD0, uint v:SV_VertexID) {
    ShadowIn row;
    row.placement=asfloat(vertexData.Load4(id*32));
    row.details=asfloat(vertexData.Load4(id*32+16));
    return shadowVS(row,v);
}
float4 shadowPS(ShadowOut i):SV_Target{float r=dot(i.uv,i.uv);return float4(.10,.075,.045,.28*exp(-r*2.7)*(1-smoothstep(.7,1,r)));}
float4 screenPS(FullOut i):SV_Target{return map.Sample(smp,i.uv);}

// Separable Catmull-Rom. Merge the two inner taps on each axis in the
// sampler. Omit the four small corner products and normalize for unit DC gain.
// The dimensions are those of the scene texture, before drawing the UI.
float4 spatialPS(FullOut i) : SV_Target {
    const float2 extent = eyeNight.xy;
    const float2 pixel = i.uv * extent - .5;
    const float2 base = floor(pixel);
    const float2 f = pixel - base;
    const float2 low = -.5 * f * (1 - f) * (1 - f);
    const float2 high = -.5 * f * f * (1 - f);
    const float2 center = 1 - low - high;
    const float2 inner = f * (.5 + f * (2 - 1.5 * f));
    const float2 middle = (base + .5 + inner / center) / extent;
    const float2 before = (base - .5) / extent;
    const float2 after = (base + 2.5) / extent;
    const float4 c = map.SampleLevel(smp, middle, 0);
    const float4 l = map.SampleLevel(smp, float2(before.x, middle.y), 0);
    const float4 r = map.SampleLevel(smp, float2(after.x, middle.y), 0);
    const float4 t = map.SampleLevel(smp, float2(middle.x, before.y), 0);
    const float4 b = map.SampleLevel(smp, float2(middle.x, after.y), 0);
    const float weight = center.x * center.y;
    const float total = weight + center.y * (low.x + high.x) + center.x * (low.y + high.y);
    const float4 filtered = (weight*c + center.y * (low.x*l + high.x*r)
                              + center.x * (low.y*t + high.y*b)) / total;
    // Keep every channel within the range of the five source samples.
    return clamp(filtered, min(c,min(min(l,r),min(t,b))), max(c,max(max(l,r),max(t,b))));
}
