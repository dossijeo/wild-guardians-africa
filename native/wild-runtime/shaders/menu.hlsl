// SM 5.1: SDL GPU reserves spaces 0/1 for VS resources/uniforms and 2/3 for PS.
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
    if(instance<5) opacity*=1-cameraTrip.x; if(instance>=6) opacity*=cameraTrip.y;
    o.color=float4(color,opacity*cameraParams.y); return o;
}
float4 glowPS(GlowOut i):SV_Target {
    float d=dot(i.uv,i.uv);
    float halo=exp(-d*3.0)*(1-smoothstep(.72,1,d));
    float core=1-smoothstep(.008,.045,d);
    return float4(lerp(i.color.rgb,float3(1,1,.9),core*.55),i.color.a*max(halo,core));
}
// Compact pools of reflected light on the sanctuary. Fade at the source
// as well as at the edge so a surface crossing the center never flashes.
float accent(float3 N,float3 offset,float radiusSquared) {
    float falloff=saturate(1-dot(offset,offset)/radiusSquared);
    return falloff*falloff*saturate(dot(N,offset));
}
float4 meshPS(MeshOut i, bool front : SV_IsFrontFace) : SV_Target {
    float3 N=normalize(i.normal)*(front ? 1 : -1);
    float3 dp1=ddx(i.world), dp2=ddy(i.world);
    float2 du1=ddx(i.uv), du2=ddy(i.uv);
    float3 mapped=normalTex.SampleBias(normalSampler,i.uv,plateMotion.w).xyz*2-1;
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
    float3 albedo=pow(albedoTex.SampleBias(albedoSampler,i.uv,plateMotion.w).rgb,2.2);
    float3 orm=ormTex.SampleBias(ormSampler,i.uv,plateMotion.w).rgb;
    float hemi=.025+.075*saturate(N.y*.5+.5);
    float sun=saturate(dot(N,normalize(float3(9,7.2,-6))))*1.35*viewportTime.w;
    float fill=saturate(dot(N,normalize(float3(-4,6,9))))*.085;
    float3 delta=activeLamp.xyz-i.world;
    float pulse=.9+.1*sin(viewportTime.z*2.7);
    float lamp=saturate(dot(N,normalize(delta)))*6.5*pulse*abs(activeLamp.w)/(.45+dot(delta,delta));
    lamp*=saturate(1-dot(delta,delta)/36);
    float3 fireDelta=float3(.9,1.8,3.8)-i.world;
    float flicker=.86+.14*sin(viewportTime.z*7.7)*sin(viewportTime.z*3.1);
    float fire=saturate(dot(N,normalize(fireDelta)))*flicker*3.6/(.4+dot(fireDelta,fireDelta));
    float3 lampColor=activeLamp.w>=0 ? float3(.42,1,.06) : float3(1,.42,.08);
    float3 light=hemi*float3(.75,.85,.82)+sun*float3(1,.63,.24)+fill*float3(.70,.80,1)+lamp*lampColor+fire*float3(1,.45,.07);
    // The entrance foliage and carved terrace stay lit between firefly passes.
    light+=abs(activeLamp.w)*(
        float3(.07,12,10)*accent(N,float3(-2.15,2.1,3.8)-i.world,4)+
        float3(8,1.65,8.5)*accent(N,float3(-1.4,5,2.65)-i.world,4));
    float3 view=normalize(eyePosition.xyz-i.world);
    float3 reflected=reflect(-view,N);
    float3 local=0;
    [unroll] for(uint j=0;j<4;j++) {
        float3 offset=sceneFireflies[j].xyz-i.world;
        float distanceSquared=max(dot(offset,offset),1e-4);
        // A finite source near the leaves and a smooth cutoff at 4.2 world units.
        float reach=saturate(1-distanceSquared/(4.2*4.2));
        float strength=(2.6+5*sceneFireflies[j].w)*reach*reach/(.28+distanceSquared);
        float3 L=offset*rsqrt(distanceSquared);
        float diffuse=saturate(dot(N,L));
        float highlight=saturate(dot(reflected,L));
        highlight*=highlight;
        highlight*=highlight;
        float3 tint=fireflyColor(j);
        local+=tint*tint*strength*diffuse*(albedo+.065*highlight*highlight);
    }
    float3 halfSun=normalize(normalize(float3(9,7.2,-6))+view);
    float spec=pow(saturate(dot(N,halfSun)),lerp(64,5,orm.g))*(.04+orm.b*.2)*sun;
    float3 color=(albedo*light+local*eyePosition.w*plateMotion.z)*orm.r+spec*float3(1,.75,.44);
    // A soft shoulder preserves detail in the brightest warm and green lights.
    color=color/(1+color*.92);
    return float4(pow(saturate(color),1/2.2),1);
}
struct ScreenOut { float4 position:SV_Position; float2 uv:TEXCOORD0; };
ScreenOut screenVS(uint id:SV_VertexID) {
    ScreenOut o; float2 p=float2((id<<1)&2,id&2);
    o.position=float4(p*float2(2,-2)+float2(-1,1),0,1); o.uv=p; return o;
}
float mistEllipse(float2 uv,float2 center,float2 radius) {
    float2 q=(uv-center)/radius;
    return 1-smoothstep(.35,1,dot(q,q));
}
float mistHash(float2 p) {
    return frac(sin(dot(p,float2(127.1,311.7)))*43758.5453);
}
float mistNoise(float2 p) {
    float2 cell=floor(p),f=frac(p);
    f=f*f*(3-2*f);
    return lerp(lerp(mistHash(cell),mistHash(cell+float2(1,0)),f.x),
                lerp(mistHash(cell+float2(0,1)),mistHash(cell+1),f.x),f.y);
}
float waterBand(float x,float left,float right) {
    return smoothstep(left-.001,left+.001,x)*(1-smoothstep(right-.001,right+.001,x));
}
// Coordinates refer to sanctuary-valley-v1.png (1672 x 941), y downward.
// time is seconds; pass zero for reduced motion.
float valleyBirdSegment(float2 p, float2 a, float2 b, float radius) {
    float2 ab = b - a;
    float h = saturate(dot(p - a, ab) / max(dot(ab, ab), 0.00001));
    return length(p - (a + ab * h)) - radius;
}

float valleyBirdShape(float2 pixel, float2 center, float size, float wing, float direction) {
    float2 p = (pixel - center) / size;
    p.x *= direction;
    // Body, pointed beak and forked tail. The joints make both wings bend
    // continuously instead of scaling a static V.
    float body = length(p / float2(0.39, 0.18)) - 1.0;
    float head = length((p - float2(0.38, -0.035)) / float2(0.15, 0.13)) - 1.0;
    float beak = valleyBirdSegment(p, float2(0.44, -0.03), float2(0.62, 0.0), 0.045);
    float tail = min(valleyBirdSegment(p, float2(-0.25, 0.02), float2(-0.60, -0.10), 0.055),
                     valleyBirdSegment(p, float2(-0.25, 0.02), float2(-0.59, 0.14), 0.045));
    float2 jointA = float2(-0.32, -0.15 - 0.23 * wing);
    float2 tipA = float2(-0.94, -0.11 - 0.65 * wing);
    float2 jointB = float2(0.15, -0.11 - 0.16 * wing);
    float2 tipB = float2(0.63, -0.16 - 0.48 * wing);
    float wings = min(min(valleyBirdSegment(p, float2(-0.05, 0.0), jointA, 0.14),
                          valleyBirdSegment(p, jointA, tipA, 0.075)),
                      min(valleyBirdSegment(p, float2(0.03, 0.01), jointB, 0.12),
                          valleyBirdSegment(p, jointB, tipB, 0.055)));
    // Ellipse distances are scaled to the same approximate units as segments.
    float d = min(min(body * 0.18, head * 0.13), min(min(beak, tail), wings));
    float aa = max(0.055, 0.7 / size);
    return 1.0 - smoothstep(-aa, aa, d);
}

float3 valleyBirds(float2 uv, float time, float3 rgb) {
    const float2 extent = float2(1672.0, 941.0);
    float2 pixel = uv * extent;
    // Both original flocks and their animated paths stay within these bands.
    if (pixel.y < 260.0 || pixel.y > 415.0 ||
        !((pixel.x > 415.0 && pixel.x < 695.0) ||
          (pixel.x > 1150.0 && pixel.x < 1520.0))) return rgb;

    const float2 painted[8] = {
        float2(514.0,331.0), float2(580.0,344.0),
        float2(1315.0,323.0), float2(1304.0,362.0),
        float2(1340.0,357.0), float2(1327.0,376.0),
        float2(1383.0,339.0), float2(1471.0,354.0)
    };
    const float2 radii[8] = {
        float2(10.0,7.0), float2(13.0,8.0),
        float2(16.0,11.0), float2(11.0,8.0),
        float2(11.0,8.0), float2(8.0,7.0),
        float2(12.0,13.0), float2(11.0,9.0)
    };
    const float sizes[8] = {8.6, 11.1, 14.9, 9.9, 10.6, 7.8, 12.2, 10.2};
    const float heights[8] = {300.0, 350.0, 309.0, 347.0, 295.0, 329.0, 361.0, 313.0};
    // Reconstruct sky from nearby cloud colours, excluding dark silhouettes.
    // Extend the blend beyond the original outline to cover filtered edges.
    float nearest = 2.0;
    [unroll] for (int i = 0; i < 8; ++i)
        nearest = min(nearest, length((pixel - painted[i]) / (radii[i] + 3.0)));
    [branch] if (nearest < 1.45) {
        float4 sky = 0;
        [unroll] for (int k = 0; k < 12; ++k) {
            float a = k * 2.399963;
            float2 tap = uv + float2(cos(a), sin(a)) * (4.0 + k * .52) / extent;
            float3 cloud = albedoTex.SampleLevel(albedoSampler, tap, 0).rgb;
            float weight = smoothstep(.755, .845, cloud.r) / (1.0 + .12 * k);
            sky += float4(cloud, 1) * weight;
        }
        if (sky.a > 0) rgb = lerp(sky.rgb / sky.a, rgb, smoothstep(.96, 1.45, nearest));
    }

    float coverage = 0.0;
    [unroll] for (int j = 0; j < 8; ++j) {
        float phase = float(j) * 1.73;
        // The two flocks cross 170–204 image pixels at up to 27–39 px/s.
        // Fade at the ends, where the bird turns, before facing the other way.
        float radius = j < 2 ? 85.0 + float(j % 3) * 8.5 : 80.0;
        float speed = j < 2 ? 0.32 + float(j % 4) * 0.02 : 0.36;
        // Right flock glides in formation, staggering turns;
        // independent wing phases retain variation without paths crossing.
        float angle = time * speed + (j < 2 ? phase : 0.8 + (float(j) - 4.5) * 0.145);
        float velocity = cos(angle);
        float baseX = j < 2 ? 550.0 : 1315.0 + (float(j) - 4.5) * 22.0;
        float2 center = float2(baseX, heights[j])
                        + float2(radius * sin(angle), 5.0 * sin(time * 0.38 + phase * 1.27));
        float2 delta = abs(pixel - center);
        if (delta.x < sizes[j] * 1.3 && delta.y < sizes[j] * 1.3) {
            float glide = smoothstep(-0.65, 0.55, sin(time * 0.28 + phase));
            float wing = sin(time * (4.0 + float(j) * 0.21) + phase) * (0.25 + 0.75 * glide);
            float direction = velocity >= 0.0 ? 1.0 : -1.0;
            float turning = smoothstep(0.05, 0.24, abs(velocity));
            coverage = max(coverage, turning * valleyBirdShape(pixel, center, sizes[j], wing, direction));
        }
    }
    return lerp(rgb, float3(0.11, 0.065, 0.045), coverage * 0.93);
}
float4 platePS(ScreenOut i) : SV_Target {
    float viewportAspect=viewportTime.x/viewportTime.y;
    float imageAspect=imageInfo.x/imageInfo.y;
    float2 uv=i.uv-.5-float2(plateMotion.x*.5,-plateMotion.y*.5);
    if(viewportAspect>imageAspect) uv.y*=imageAspect/viewportAspect;
    else uv.x*=viewportAspect/imageAspect;
    uv=uv/max(imageInfo.z,1)+.5;
    float2 uvDx=ddx(uv),uvDy=ddy(uv);
    float4 color=albedoTex.SampleGrad(albedoSampler,uv,uvDx,uvDy);
    if(imageInfo.w>.5) {
        float time=viewportTime.z;
        // Only the five visible falls: narrow, slightly slanted columns.
        if(uv.x>.745 && uv.x<.89 && uv.y>.495 && uv.y<.59) {
            float y=saturate((uv.y-.504)/.067);
            float x=uv.x+(y-.5)*.003;
            // x ranges correspond to the 1672px original, not the viewport.
            float columns=waterBand(x,1277./1672.,1287./1672.);
            columns=max(columns,waterBand(x,1300./1672.,1345./1672.));
            columns=max(columns,waterBand(x,1348./1672.,1353./1672.));
            columns=max(columns,waterBand(x,1380./1672.,1406./1672.));
            columns=max(columns,waterBand(x,1428./1672.,1458./1672.));
            float vertical=smoothstep(.503,.514,uv.y)*(1-smoothstep(.564,.578,uv.y));
            float light=dot(color.rgb,float3(.2126,.7152,.0722));
            float water=columns*vertical*smoothstep(.48,.75,light);
            // Two advected texture samples crossfade at their wrap points.
            // Features travel down continuously instead of oscillating in place.
            if(water>.001) {
                // .9 cycles/s across .03 UV gives about 25–35 displayed px/s
                // at the usual 1280x720 cover, depending on aspect ratio.
                float phase=frac(time*.9),phase2=frac(time*.9+.5);
                float blend=abs(phase*2-1);
                float2 p0=float2(uv.x,clamp(uv.y-phase*.03,.504,.577));
                float2 p1=float2(uv.x,clamp(uv.y-phase2*.03,.504,.577));
                float3 a=albedoTex.SampleGrad(albedoSampler,p0,uvDx,uvDy).rgb;
                float3 b=albedoTex.SampleGrad(albedoSampler,p1,uvDx,uvDy).rgb;
                color.rgb=lerp(color.rgb,lerp(a,b,blend),water*.9);
                // Thin broken streaks travel at different speeds in each column.
                float stripeId=floor(uv.x*1672./4.);
                float seed=mistHash(float2(stripeId,3.7));
                float stripe=1-smoothstep(.12,.42,abs(frac(uv.x*1672./4.)-.5));
                float running=frac((uv.y*941.-time*(30.+14.*seed)+seed*31.)/18.);
                float segment=smoothstep(.05,.17,running)*(1-smoothstep(.48,.72,running));
                color.rgb+=float3(.23,.25,.23)*water*stripe*segment*(.55+.45*seed);
            }
            // Sparkles arise at the foot of the falls, constrained to bright water.
            float foamY=smoothstep(.563,.573,uv.y)*(1-smoothstep(.58,.588,uv.y));
            float foamX=smoothstep(.747,.758,uv.x)*(1-smoothstep(.881,.892,uv.x));
            float foam=foamX*foamY*smoothstep(.58,.82,light);
            float sparkle=pow(saturate(.5+.5*sin(uv.x*850+uv.y*160-time*3.4)),8);
            float2 sprayGrid=uv*float2(1672./7.,941./5.)+float2(0,time*2.6);
            float2 sprayCell=floor(sprayGrid),sprayLocal=frac(sprayGrid)-.5;
            float spraySeed=mistHash(sprayCell);
            float droplet=(1-smoothstep(.04,.2,dot(sprayLocal,sprayLocal)))*step(.67,spraySeed);
            color.rgb+=float3(.20,.21,.18)*foam*max(sparkle,droplet);
        }
        // Three banks are clipped to the already pale, low-chroma mist.
        if(uv.y>.39 && uv.y<.68 && (uv.x<.47 || uv.x>.90)) {
            float bank=max(mistEllipse(uv,float2(.12,.455),float2(.12,.047)),
                           mistEllipse(uv,float2(.27,.505),float2(.16,.045)));
            bank=max(bank,mistEllipse(uv,float2(.965,.53),float2(.065,.065)));
            bank=max(bank,mistEllipse(uv,float2(.08,.565),float2(.14,.060)));
            bank=max(bank,mistEllipse(uv,float2(.25,.585),float2(.16,.050)));
            float high=max(color.r,max(color.g,color.b)),low=min(color.r,min(color.g,color.b));
            float pale=smoothstep(.50,.76,dot(color.rgb,float3(.2126,.7152,.0722)))*
                       (1-smoothstep(.17,.43,high-low));
            float mask=bank*pale;
            if(mask>.001) {
                float2 drift=float2(time*.23,0);
                float broad=mistNoise(uv*float2(38,95)-drift);
                float detail=mistNoise(uv*float2(87,180)-drift*1.65+float2(4,7));
                float density=saturate(.7*broad+.3*detail);
                float2 displacement=float2((broad-.5)*.004,(detail-.5)*.0015);
                float3 advected=albedoTex.SampleGrad(albedoSampler,uv-displacement,uvDx,uvDy).rgb;
                float3 relief=advected+float3(.24,.21,.18)*(density-.40);
                color.rgb=lerp(color.rgb,relief,mask*.85);
            }
        }
        color.rgb=valleyBirds(uv,viewportTime.z,color.rgb);
    }
    return color;
}
