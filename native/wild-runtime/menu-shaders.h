#pragma once

// SM 5.1: SDL GPU reserves spaces 0/1 for VS resources/uniforms and 2/3 for PS.
static constexpr const char* menuShaders = R"HLSL(
cbuffer Camera : register(b0, space1) { float4x4 viewProjection; float4 cameraParams; float4 cameraFireflies[4]; float4 cameraTrip; };
cbuffer Scene : register(b0, space3) { float4 viewportTime; float4 imageInfo; float4 eyePosition; float4 sceneFireflies[4]; float4 plateMotion; float4 activeLamp; };
Texture2D albedoTex : register(t0, space2);
Texture2D normalTex : register(t1, space2);
Texture2D ormTex : register(t2, space2);
SamplerState albedoSampler : register(s0, space2);
SamplerState normalSampler : register(s1, space2);
SamplerState ormSampler : register(s2, space2);

// Matches the sanctuary swarm motion; both the sprites and the four local
// lights evaluate the same deterministic world-space position and pulse.
float3 fireflyColor(uint i) {
    static const float3 palette[8]={
        float3(1,.74,.21),float3(.32,.98,.82),float3(.76,.51,1),float3(1,.69,.22),
        float3(.48,.87,1),float3(1,.87,.38),float3(.32,1,.68),float3(1,.54,.21)
    };
    return palette[i%8];
}
float3 fireflyPosition(uint i,float time) {
    static const float terrace[21]={3.94,3.91,3.49,3.09,3.31,2.84,2.29,2.30,2.39,2.22,1.64,1.68,1.55,1.18,.96,-.13,-.66,-1.35,-1.21,-1.63,-2};
    bool hero=i<4;
    float phase=float(i)*2.399963;
    float y=(hero ? 1.27+float(i)*2.32 : .51+fmod(float(i)*1.713,8.78))+.43*sin(time*.64+phase);
    float level=floor(y*2);
    int lo=clamp(int(level),0,19);
    float edge=lerp(terrace[lo],terrace[lo+1],saturate(y*2-level));
    float radius=hero ? 1.85-y*.083 : 3.85-y*.22;
    return float3(radius*sin(phase+time*(hero ? .47 : .22))+.3*cos(time*.55+phase),
                  y,edge+.84+.48*sin(phase+time*.72));
}
float fireflyPulse(uint i,float time) {
    float pulse=.5+.5*sin(float(i)*2.399963+time*(1.9+float(i%4)*.24));
    return .23+.77*pulse*pulse;
}

struct MeshIn { float3 position : TEXCOORD0; float3 normal : TEXCOORD1; float2 uv : TEXCOORD2; };
struct MeshOut { float4 position : SV_Position; float3 world : TEXCOORD0; float3 normal : TEXCOORD1; float2 uv : TEXCOORD2; };
MeshOut meshVS(MeshIn v) {
    MeshOut o; o.position=mul(viewProjection,float4(v.position,1));
    o.world=v.position; o.normal=v.normal; o.uv=v.uv; return o;
}
MeshOut groundVS(uint id : SV_VertexID) {
    static const float2 corners[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
    float2 q=corners[id]; MeshOut o; o.world=float3(q.x*15,-.065,q.y*13);
    o.position=mul(viewProjection,float4(o.world,1)); o.normal=float3(0,1,0); o.uv=q*.5+.5; return o;
}
float4 groundPS(MeshOut i) : SV_Target {
    float4 color=albedoTex.Sample(albedoSampler,i.uv);
    float radius=length(float2(i.world.x/3.6,i.world.z/3.4));
    // Broader contact darkening reaches the outer edge of the sanctuary.
    float shadow=1-.58*exp(-radius*radius*.65);
    float edge=1-smoothstep(.72,1.0,length((i.uv-.5)*2));
    return float4(color.rgb*shadow,color.a*edge);
}
struct GlowOut { float4 position:SV_Position; float2 uv:TEXCOORD0; float4 color:COLOR0; };
GlowOut glowVS(uint vertex:SV_VertexID,uint instance:SV_InstanceID) {
    static const float2 quad[6]={float2(-1,-1),float2(1,-1),float2(1,1),float2(-1,-1),float2(1,1),float2(-1,1)};
    static const float3 doors[5]={float3(.091,8.567,-1.746),float3(.14,7.02,1.09),float3(.162,4.866,1.646),float3(.154,2.996,1.176),float3(.085,1.015,1.127)};
    float time=cameraParams.x; float3 p; float radius; float3 color;
    if(instance<5) {
        p=doors[instance]; p.z+=.14;
        radius=instance==1 ? .33 : .22;
        color=instance==1 ? float3(.35,1,.25) : float3(1,.63,.18);
    }
    else if(instance==5) {
        p=float3(.9,1.8+sin(time*5)*.05,3.8); radius=.22+.025*sin(time*8); color=float3(1,.32,.06);
    } else {
        uint id=instance-6;
        float strength;
        if(id<4) { p=cameraFireflies[id].xyz; strength=cameraFireflies[id].w; }
        else { p=fireflyPosition(id,time); strength=fireflyPulse(id,time); }
        radius=(id<4 ? .345 : .17+.07*float(id%3))*(.77+.32*strength);
        color=fireflyColor(id)*(.75+.25*strength);
    }
    GlowOut o; o.position=mul(viewProjection,float4(p,1));
    o.position.xy+=quad[vertex]*radius*cameraParams.w*float2(cameraParams.z,1);
    o.uv=quad[vertex];
    float opacity=instance==1 ? .62+.1*sin(time*2.7) :
        (instance>=6 ? .68+.14*sin(time*2+float(instance)) : .42+.08*sin(time*2+float(instance)));
    if(instance<5) opacity*=1-cameraTrip.x;
    o.color=float4(color,opacity*cameraParams.y); return o;
}
float4 glowPS(GlowOut i):SV_Target {
    float d=dot(i.uv,i.uv);
    float halo=exp(-d*3.0)*(1-smoothstep(.72,1,d));
    float core=1-smoothstep(.008,.045,d);
    return float4(lerp(i.color.rgb,float3(1,1,.9),core*.55),i.color.a*max(halo,core));
}
float4 meshPS(MeshOut i, bool front : SV_IsFrontFace) : SV_Target {
    float3 N=normalize(i.normal)*(front ? 1 : -1);
    float3 dp1=ddx(i.world), dp2=ddy(i.world);
    float2 du1=ddx(i.uv), du2=ddy(i.uv);
    float3 mapped=normalTex.Sample(normalSampler,i.uv).xyz*2-1;
    float determinant=du1.x*du2.y-du1.y*du2.x;
    float3 tangent=dp1*du2.y-dp2*du1.y;
    float3 bitangent=dp2*du1.x-dp1*du2.x;
    tangent-=N*dot(N,tangent);
    float tangentLength=dot(tangent,tangent);
    if(abs(determinant)>1e-20 && tangentLength>1e-20) {
        float3 T=normalize(tangent)*(determinant<0 ? -1 : 1);
        float3 rawB=bitangent*(determinant<0 ? -1 : 1);
        float3 B=normalize(cross(N,T))*(dot(cross(N,T),rawB)<0 ? -1 : 1);
        N=normalize(T*mapped.x+B*mapped.y+N*mapped.z);
    }
    float3 albedo=pow(albedoTex.Sample(albedoSampler,i.uv).rgb,2.2);
    float3 orm=ormTex.Sample(ormSampler,i.uv).rgb;
    float hemi=.10+.12*saturate(N.y*.5+.5);
    float sun=saturate(dot(N,normalize(float3(9,7.2,-6))))*2.4*viewportTime.w;
    float fill=saturate(dot(N,normalize(float3(-4,6,9))))*.18;
    float3 delta=activeLamp.xyz-i.world;
    float pulse=.9+.1*sin(viewportTime.z*2.7);
    float lamp=saturate(dot(N,normalize(delta)))/(1+dot(delta,delta)*.65)*2.1*pulse*abs(activeLamp.w);
    float3 fireDelta=float3(.9,1.8,3.8)-i.world;
    float flicker=.86+.14*sin(viewportTime.z*7.7)*sin(viewportTime.z*3.1);
    float fire=saturate(dot(N,normalize(fireDelta)))/(1+dot(fireDelta,fireDelta)*.16)*flicker*2.0;
    float3 lampColor=activeLamp.w>=0 ? float3(.14,1,.32) : float3(1,.42,.08);
    float3 light=hemi*float3(.75,.85,.82)+sun*float3(1,.63,.24)+fill*float3(.70,.80,1)+lamp*lampColor+fire*float3(1,.28,.05);
    [unroll] for(uint j=0;j<4;j++) {
        float3 offset=sceneFireflies[j].xyz-i.world;
        float distanceSquared=max(dot(offset,offset),1e-4);
        float distance=sqrt(distanceSquared);
        float reach=saturate(1-distance/4.2);
        float diffuse=saturate(dot(N,offset/distance));
        float strength=(.25+.75*sceneFireflies[j].w)*reach*reach/(1+distanceSquared*.3);
        light+=fireflyColor(j)*diffuse*strength*1.7*eyePosition.w;
    }
    float3 view=normalize(eyePosition.xyz-i.world);
    float3 halfSun=normalize(normalize(float3(9,7.2,-6))+view);
    float spec=pow(saturate(dot(N,halfSun)),lerp(64,5,orm.g))*(.04+orm.b*.2)*sun;
    float3 color=albedo*light*lerp(1,orm.r,.72)+spec*float3(1,.75,.44);
    // A soft shoulder preserves detail in the brightest warm and green lights.
    color=color/(1+color*.55);
    return float4(pow(saturate(color),1/2.2),1);
}
struct ScreenOut { float4 position:SV_Position; float2 uv:TEXCOORD0; };
ScreenOut screenVS(uint id:SV_VertexID) {
    ScreenOut o; float2 p=float2((id<<1)&2,id&2);
    o.position=float4(p*float2(2,-2)+float2(-1,1),0,1); o.uv=p; return o;
}
float4 platePS(ScreenOut i) : SV_Target {
    float viewportAspect=viewportTime.x/viewportTime.y;
    float imageAspect=imageInfo.x/imageInfo.y;
    float2 uv=i.uv-.5-float2(plateMotion.x*.5,-plateMotion.y*.5);
    if(viewportAspect>imageAspect) uv.y*=imageAspect/viewportAspect;
    else uv.x*=viewportAspect/imageAspect;
    uv=uv/max(imageInfo.z,1)+.5;
    uv+=imageInfo.w*float2(sin(viewportTime.z*.13),cos(viewportTime.z*.11));
    return albedoTex.Sample(albedoSampler,uv);
}
)HLSL";
