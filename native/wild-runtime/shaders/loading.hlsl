cbuffer Camera : register(b0,space1) {float4x4 vp;float4 model;float4 transform;float4 particle;float4 bridgeDimensions;float4 bridgeState;};
cbuffer Scene : register(b0,space3) {float4 scene;float4 exitInfo;float4 shadows[392];float4 shadowCount;};
Texture2D map : register(t0,space2);SamplerState smp : register(s0,space2);
struct Q{float4 p:SV_Position;float2 uv:TEXCOORD0;};
Q screenVS(uint id:SV_VertexID){Q o;float2 p=float2((id<<1)&2,id&2);o.p=float4(p*float2(2,-2)+float2(-1,1),0,1);o.uv=p;return o;}
float skyHash(float2 v){
 float3 p=frac(v.xyx*float3(.1031,.1030,.0973));
 p+=dot(p,p.yzx+33.33);
 return frac((p.x+p.y)*p.z);
}
float skyNoise(float2 p){
 float2 cell=floor(p),u=frac(p);
 u=u*u*(3-2*u);
 return lerp(lerp(skyHash(cell),skyHash(cell+float2(1,0)),u.x),
             lerp(skyHash(cell+float2(0,1)),skyHash(cell+1),u.x),u.y);
}
// Same screen-space lobes as webgpu-loading-mist and webgpu-loading-diffuse.
// All surfaces use the viewport's physical aspect, including portrait mode.
float2 gardenScreen(float2 uv){return float2((uv.x*2-1)*scene.x/scene.y,1-uv.y*2);}
float beamLobe(float x,float center,float width){
 float d=(x-center)/width;
 return exp(-d*d);
}
float beamAcross(float2 screen){return screen.x-(-.12+.48*screen.y);}
float gardenBeam(float2 screen){
 float a=beamAcross(screen);
 float bands=.38*beamLobe(a,-.29,.29)+.50*beamLobe(a,-.09,.24)
            +.43*beamLobe(a,.13,.28)+.24*beamLobe(a,.34,.23);
 return bands*smoothstep(-.68,-.10,screen.y)*(1-smoothstep(.04,.77,exitInfo.x));
}
float gardenEdge(float2 screen){
 return smoothstep(.028,.42,dot(screen,screen)*.25)*(1-smoothstep(.04,.77,exitInfo.x));
}
float gardenStars(float2 p){
 float2 grid=p*40;
 float hash=skyHash(floor(grid));
 float2 delta=frac(grid)-frac(hash*float2(71.7,123.9))*.7-.15;
 float r=dot(delta,delta);
 return (exp(-r/.006)*1.2+exp(-r/.045)*.22)*step(.90,hash)*(1-smoothstep(.24,.50,p.y));
}
float4 skyPS(Q i):SV_Target{
 float2 uv=i.uv;
 float night=saturate(scene.w),exit=saturate(exitInfo.x);
 float aspect=scene.x/max(1.,scene.y);
 float2 p=float2((uv.x-.5)*aspect+.11*exitInfo.z,uv.y-exit*.65);
 float horizon=smoothstep(-.08,.56,p.y);
 float3 day=lerp(float3(.15,.43,.66),float3(1,.79,.53),horizon);
 float3 dark=lerp(float3(.016,.043,.125),float3(.065,.19,.345),horizon);
 float3 sky=lerp(day,dark,night);
 float2 screen=gardenScreen(uv);
 float sun=length(p-float2(.105,.157));
 sky+=float3(.45,.72,1)*night*gardenStars(p);
 sky+=lerp(float3(.38,.19,.04),float3(.13,.21,.33),night)*exp(-sun*4.8);
 sky=lerp(sky,lerp(float3(1,.97,.78),float3(.79,.86,1),night),1-smoothstep(.037,.042,sun));
 float2 wind=p*float2(4,17)+float2(scene.z*.025,5);
 float clouds=skyNoise(wind)*.54+skyNoise(wind*2.7)*.29+skyNoise(wind*6.7)*.17;
 sky=lerp(sky,lerp(float3(1,.89,.76),float3(.15,.26,.45),night),
          smoothstep(.49,.81,clouds)*.34*smoothstep(-.1,.22,p.y));
 // Layered foothills fill ultrawide frames without stretching the mesa.
 float h=.46+.034*sin(12*p.x)+.038*sin(25*p.x+1.4);
 h+=.024*skyNoise(float2(p.x*45,6))+.012*skyNoise(float2(p.x*110,9));
 float3 farRidge=lerp(float3(.66,.49,.43),float3(.11,.15,.23),night);
 sky=lerp(sky,farRidge,.62*smoothstep(h-.005,h+.005,p.y));
 float2 mesaUV=float2(p.x/(.37*2.56)+.5,(p.y-.30)/.37);
 float4 mesa=map.SampleLevel(smp,saturate(mesaUV),0);
 float bounds=smoothstep(0,.15,min(mesaUV.x,1-mesaUV.x))*smoothstep(0,.03,mesaUV.y);
 float foot=1-smoothstep(.78,1,mesaUV.y);
 float3 mesaColor=lerp(mesa.rgb,mesa.rgb*float3(.28,.37,.53),night);
 sky=lerp(sky,mesaColor,mesa.a*bounds*foot*.83);
 float haze=exp(-abs(p.y-.52)*13)*(.36+.05*sin(p.x*18-scene.z*.05));
 sky=lerp(sky,lerp(float3(.97,.78,.56),float3(.22,.27,.34),night),haze);
 // The shaft sits in the mist. Finer streaks break up its soft edges.
 float a=beamAcross(screen);
 float rays=.62+.28*beamLobe(a,-.21,.066)+.32*beamLobe(a,.04,.082)+.21*beamLobe(a,.28,.051);
 rays+=.20*beamLobe(a,-.11,.023)+.13*beamLobe(a,.185,.032);
 float shaft=gardenBeam(screen)*lerp(.68,.52,night)*rays;
 float3 light=lerp(float3(1,.92,.68),float3(.38,.72,1),night);
 sky=lerp(sky,light,saturate(shaft)*(1-smoothstep(.42,.76,uv.y)));
 sky*=1-gardenEdge(screen)*lerp(.12,.33,night);
 return float4(saturate(sky),1);
}
struct In{float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;};
struct Out{float4 p:SV_Position;float3 n:TEXCOORD0;float2 uv:TEXCOORD1;float3 world:TEXCOORD2;};
Out plantVS(In v){Out o;float c=cos(transform.z),s=sin(transform.z);float3 p=v.p;
 float mask=smoothstep(.1,.22,v.p.y),above=max(0,v.p.y-.1);
 float sy=lerp(1,model.x,mask),sr=lerp(1,model.y,mask);
 p.y+=above*(sy-1);p.xz*=sr;
 float leaf=mask*smoothstep(.035,.22,length(v.p.xz)),folded=1-model.z;
 p.xz*=1-leaf*folded*.16;p.y+=leaf*folded*(.10+above*.12);
 float h=saturate(above/max(.15,model.w-.1));
 float breeze=(sin(particle.y*1.55+bridgeState.z)*.017+sin(particle.y*2.71+bridgeState.z*1.7)*.009)*pow(h,1.7)*mask;
 p.x+=breeze;p.z+=breeze*.47;
 float3 n=normalize(v.n/float3(sr,sy,sr));p.xz=float2(p.x*c-p.z*s,p.x*s+p.z*c);n.xz=float2(n.x*c-n.z*s,n.x*s+n.z*c);
 p+=float3(transform.x,0,transform.y);o.world=p;o.n=n;o.uv=v.uv;o.p=mul(vp,float4(p,1));return o;}
struct BridgeIn {float3 p:TEXCOORD0;float3 n:TEXCOORD1;float2 uv:TEXCOORD2;
 float3 root:TEXCOORD3;float3 peer:TEXCOORD4;float4 spin:TEXCOORD5;float4 part:TEXCOORD6;};
float bridgeEase(float x){x=saturate(x);return x*x*x*(x*(x*6-15)+10);}
float4 bridgeQuat(float4 q,float t){float a=acos(clamp(q.w,-1,1)),sn=sin(a);
 return abs(sn)<.0001?float4(0,0,0,1):float4(q.xyz*(sin(t*a)/sn),cos(t*a));}
float3 bridgeRotate(float3 v,float4 q){return v+2*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
float3 bridgeBase(float3 p,float role){
 float ownH=lerp(bridgeDimensions.x,bridgeDimensions.y,role),ownR=lerp(bridgeDimensions.z,bridgeDimensions.w,role);
 float H=lerp(bridgeDimensions.x,bridgeDimensions.y,bridgeState.y),R=lerp(bridgeDimensions.z,bridgeDimensions.w,bridgeState.y);
 float sy=(H-.1)/max(.12,ownH-.1),sr=clamp(R/max(.08,ownR),.25,2.8);
 float mask=smoothstep(.1,.22,p.y),above=max(0,p.y-.1);float3 v=p;
 v.y+=above*(lerp(1,sy,mask)-1);v.xz*=lerp(1,sr,mask);
 float leaf=mask*smoothstep(.035,.22,length(p.xz)),folded=role*(1-lerp(.70,1,bridgeState.y));
 v.xz*=1-leaf*folded*.16;v.y+=leaf*folded*(.10+above*.12);
 float h=saturate(above/max(.15,ownH-.1));
 float breeze=(sin(particle.y*1.55+bridgeState.z)*.017+sin(particle.y*2.71+bridgeState.z*1.7)*.009)*pow(h,1.7)*mask;
 v.x+=breeze;v.z+=breeze*.47;return v;
}
Out bridgeVS(BridgeIn v){
 float role=v.part.x,kind=v.part.y,t=saturate(bridgeState.x);
 t=bridgeEase(t+v.part.z*sin(3.14159265359*t)*.055);
 float3 p=bridgeBase(v.p,role),root=bridgeBase(v.root,role),peer=bridgeBase(v.peer,1-role);
 float away=lerp(t,1-t,role),weight=lerp(1-t,t,role),size=sqrt(max(0,weight));
 float ownH=lerp(bridgeDimensions.x,bridgeDimensions.y,role),ownR=lerp(bridgeDimensions.z,bridgeDimensions.w,role);
 float H=lerp(bridgeDimensions.x,bridgeDimensions.y,bridgeState.y),R=lerp(bridgeDimensions.z,bridgeDimensions.w,bridgeState.y);
 float sy=(H-.1)/max(.12,ownH-.1),sr=clamp(R/max(.08,ownR),.25,2.8),mask=smoothstep(.1,.22,v.p.y);
 float3 n=normalize(v.n/float3(lerp(1,sr,mask),lerp(1,sy,mask),lerp(1,sr,mask)));
 if(kind<.5)p.y-=.75*pow(away,6);
 else {float3 pivot=lerp(root,peer,away);
  if(kind<1.5){p.xz=lerp(pivot.xz,p.xz,size);float safe=max(.001,sqrt(max(0,1-away)));n=normalize(n/float3(safe,1,safe));}
  else {float4 quat=bridgeQuat(v.spin,away);p=pivot+bridgeRotate(p-root,quat)*size;n=normalize(bridgeRotate(n,quat));}}
 float c=cos(transform.z),s=sin(transform.z);p.xz=float2(p.x*c-p.z*s,p.x*s+p.z*c);n.xz=float2(n.x*c-n.z*s,n.x*s+n.z*c);
 p+=float3(transform.x,0,transform.y);Out o;o.world=p;o.n=n;o.uv=v.uv;o.p=mul(vp,float4(p,1));return o;
}
float gardenMist(float2 ground){
 return smoothstep(4.5,7.2,length(ground)+.18*sin(ground.x*.9+ground.y*.7));
}
float4 plantPS(Out i,bool front:SV_IsFrontFace):SV_Target{float4 c=map.Sample(smp,i.uv);clip(c.a-.12);
 float3 n=normalize(i.n)*(front?1:-1);float sun=saturate(dot(n,normalize(float3(-.4,.8,.45))));
 float3 day=float3(.58,.58,.48)+sun*float3(.65,.54,.35);
 float3 night=float3(.17,.24,.31)+sun*float3(.17,.2,.24);
 float2 screen=gardenScreen(i.p.xy/scene.xy);
 float exposure=gardenBeam(screen)*(.24+.76*sun);
 float3 tint=lerp(float3(1,.80,.42),float3(.75,.90,.94),scene.w);
 float3 color=c.rgb*(lerp(day*.85,night*1.10,scene.w)+tint*exposure*lerp(.94,1.28,scene.w));
 color+=float3(.05,.13,.26)*scene.w*(.18+.82*exposure);
 // Soil and stems share a world-space bank of mist. Roots disappear into
 // it first, while the crowns can rise above the low layer.
 float nightMix=saturate(scene.w);
 float mist=gardenMist(i.world.xz);
 float lift=smoothstep(.08,1.65,i.world.y);
 float3 fog=lerp(float3(.79,.60,.46),float3(.095,.165,.265),nightMix);
 fog=lerp(fog,lerp(float3(.97,.78,.56),float3(.22,.27,.34),nightMix),
          .40*exp(-abs(i.p.y/scene.y-.52)*13));
 fog*=1-gardenEdge(screen)*lerp(.12,.33,nightMix);
 color=lerp(color,fog,mist*(1-.38*lift));
 return float4(saturate(color),c.a);}
struct G{float4 p:SV_Position;float2 world:TEXCOORD0;};
G groundVS(uint v:SV_VertexID){static const float2 a[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 G o;o.world=a[v]*7.5;o.p=mul(vp,float4(o.world.x,.09,o.world.y,1));return o;}
float4 groundPS(G i):SV_Target{float edge=1-gardenMist(i.world);
 float noise=.72*skyNoise(i.world*1.1)+.28*skyNoise(i.world*4.2);
 float3 earth=map.Sample(smp,frac(i.world*.20)).rgb;
 clip(edge-.01);
 float3 soil=lerp(float3(.30,.18,.10),float3(.49,.31,.16),noise*.55)*lerp(.7,1.3,earth);
 float shade=0;[loop]for(int k=0;k<int(shadowCount.x);k++){
  float4 pair=shadows[k/2];
  float2 d=i.world-((k&1)==0 ? pair.xy : pair.zw);
  if(dot(d,d)>9)continue;
  float2 shadow=d-float2(.35,.22);
  shade=max(shade,exp(-dot(d,d)*6)*.36+exp(-dot(shadow,shadow)*1.45)*.26);
 }
 float2 screen=gardenScreen(i.p.xy/scene.xy);
 float pool=.85*beamLobe(screen.x,-.08,.55)*beamLobe(screen.y,-.37,.32);
 float lit=max(gardenBeam(screen),pool*(1-smoothstep(.04,.77,exitInfo.x)));
 float3 day=soil*(.78+float3(1,.80,.42)*lit*1.1);
 float3 moon=soil*float3(.23,.36,.61)+float3(.024,.043,.09);
 moon+=lit*(soil*float3(.53,.96,1.34)+float3(.02,.076,.15));
 soil=lerp(day,moon,scene.w)*(1-shade)*(1-.18*gardenEdge(screen));
 return float4(soil,edge);}
struct P{float4 p:SV_Position;float2 uv:TEXCOORD0;float opacity:TEXCOORD1;};
P sparkleVS(uint v:SV_VertexID,uint id:SV_InstanceID){static const float2 q[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
 float seed=(float(id)+.5)/24,angle=seed*59.67,motion=1-particle.z,phase=particle.y*.24*motion+seed*6.283;
 float3 p=float3(sin(angle)*(seed*1.3+1.6)+sin(phase)*.18*motion,frac((seed*3.8+particle.y*.11*motion)/3.5)*3.5+.35,
                 cos(angle)*(seed*1.6+1.2)+cos(phase*1.2)*.18*motion);
 P o;o.p=mul(vp,float4(p,1));o.p.xy+=q[v]*(seed*.055+.055)*float2(particle.x,1)*2.75;
 o.uv=q[v];o.opacity=(.35+.65*pow(.5+.5*sin(phase*1.7),2))*.72;return o;}
float4 sparklePS(P i):SV_Target{float r=dot(i.uv,i.uv);float alpha=(exp(-12*r)+pow(max(0,1-r),3)*.13)*i.opacity;
 return float4(lerp(float3(1,.83,.38),float3(.57,.78,1),scene.w),alpha);}
float4 screenPS(Q i):SV_Target{float4 c=map.Sample(smp,i.uv);
 return float4(c.rgb,saturate(exitInfo.w));}
