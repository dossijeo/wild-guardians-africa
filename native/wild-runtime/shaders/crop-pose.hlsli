struct PropIn{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;float4 placement:TEXCOORD3;float4 details:TEXCOORD4;};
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
