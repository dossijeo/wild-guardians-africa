#pragma once

// SM 5.1 register spaces follow SDL_GPU's Direct3D 12 binding convention.
inline constexpr char landscapeShader[] = R"HLSL(
struct VertexOut { float4 position : SV_Position; float2 uv : TEXCOORD0; };
VertexOut vs_main(uint id : SV_VertexID) {
    VertexOut v;
    float2 p = float2((id << 1) & 2, id & 2);
    v.uv = p;
    v.position = float4(p * float2(2, -2) + float2(-1, 1), 0, 1);
    return v;
}
cbuffer Scene : register(b0, space3) { float4 screen; };

float fill(float d) {
    float aa = max(fwidth(d), .0007);
    return 1.0 - smoothstep(-aa, aa, d);
}
float ellipse(float2 p, float2 c, float2 r) {
    return fill((length((p-c)/r)-1.0)*min(r.x,r.y));
}
float branch(float2 p, float2 a, float2 b, float radius) {
    float2 ab=b-a;
    float t=saturate(dot(p-a,ab)/dot(ab,ab));
    return fill(length(p-(a+t*ab))-radius*lerp(1.0,.62,t));
}
float distantTree(float2 p, float2 base, float size) {
    float2 q=(p-base)/size;
    float trunk=branch(q,float2(0,0),float2(.01,.7),.045);
    float b=max(branch(q,float2(.005,.42),float2(-.34,.72),.025),
                branch(q,float2(.01,.48),float2(.32,.73),.025));
    float leaf=max(ellipse(q,float2(-.22,.75),float2(.31,.09)),
                   ellipse(q,float2(.17,.78),float2(.32,.10)));
    return saturate(trunk+b+leaf);
}
float bird(float2 p, float2 center, float size) {
    float2 q=(p-center)/size;
    float wings=abs(q.y-.24*abs(q.x));
    return fill((wings-.05)*size)*step(abs(q.x),1.0);
}
float4 ps_main(VertexOut input) : SV_Target {
    float aspect=screen.x/max(screen.y,1.0);
    float2 p=float2((input.uv.x-.5)*aspect,1.0-input.uv.y);
    float scale=min(1.0,aspect*.74);
    float2 sunPos=float2(.23*aspect,.68);
    float d=length(p-sunPos);
    float halo=exp(-d*d*5.2)*.48;
    float3 sky=lerp(float3(1.0,.48,.19),float3(.025,.16,.22),smoothstep(.10,1.04,p.y));
    sky+=float3(.31,.14,.035)*halo;
    float disc=fill(d-.145*scale);
    sky=lerp(sky,float3(1.0,.81,.43),disc);
    float bands=sin(p.y*68.0+sin(p.x*3.1)*1.5)+.6*sin(p.y*119.0-p.x*4.8);
    float clouds=smoothstep(1.05,1.55,bands)*smoothstep(.38,.47,p.y)*(1-smoothstep(.78,.89,p.y));
    sky=lerp(sky,float3(1.0,.73,.48),clouds*.10);

    float ridge1=.285+.037*sin(p.x*2.9+.3)+.018*sin(p.x*8.0+1.2);
    float ridge2=.205+.025*sin(p.x*4.4-1.0)+.015*sin(p.x*9.0);
    float ridge3=.115+.019*sin(p.x*5.2+.8)+.008*sin(p.x*12.0);
    sky=lerp(sky,float3(.59,.43,.34),fill(p.y-ridge1)*.52);
    sky=lerp(sky,float3(.31,.29,.23),fill(p.y-ridge2)*.78);
    float x1=.05*aspect, x2=.34*aspect;
    float y1=.205+.025*sin(x1*4.4-1.0)+.015*sin(x1*9.0);
    float y2=.205+.025*sin(x2*4.4-1.0)+.015*sin(x2*9.0);
    float distant=max(distantTree(p,float2(x1,y1-.002),.095*scale),
                      distantTree(p,float2(x2,y2-.002),.070*scale));
    sky=lerp(sky,float3(.20,.24,.20),distant*.75);
    sky=lerp(sky,float3(.10,.17,.13),fill(p.y-ridge3));

    float treeX=-.23*aspect;
    float treeGround=.115+.019*sin(treeX*5.2+.8)+.008*sin(treeX*12.0);
    float2 q=(p-float2(treeX,treeGround-.005))/scale;
    // Connected tapering segments make the trunk and forks flow into the canopy.
    float trunk=branch(q,float2(0,-.015),float2(-.006,.12),.024);
    trunk=max(trunk,branch(q,float2(-.006,.115),float2(.008,.25),.021));
    trunk=max(trunk,branch(q,float2(.008,.245),float2(-.004,.37),.016));
    trunk=max(trunk,branch(q,float2(-.004,.365),float2(.015,.45),.011));
    float forks=branch(q,float2(.004,.20),float2(-.075,.31),.014);
    forks=max(forks,branch(q,float2(-.075,.31),float2(-.18,.405),.011));
    forks=max(forks,branch(q,float2(-.075,.31),float2(-.11,.43),.008));
    forks=max(forks,branch(q,float2(.006,.26),float2(.09,.35),.014));
    forks=max(forks,branch(q,float2(.09,.35),float2(.19,.42),.009));
    forks=max(forks,branch(q,float2(.09,.35),float2(.075,.445),.007));
    float ripple=.0035*sin(q.x*76.0)+.0023*sin(q.x*137.0+.8)+.0015*sin(q.x*211.0+2.0);
    float2 crown=q+float2(0,ripple);
    float canopy=ellipse(crown,float2(-.17,.41),float2(.17,.037));
    canopy=max(canopy,ellipse(crown,float2(-.07,.445),float2(.16,.047)));
    canopy=max(canopy,ellipse(crown,float2(.085,.44),float2(.19,.041)));
    canopy=max(canopy,ellipse(crown,float2(.19,.405),float2(.11,.028)));
    float mound=ellipse(q,float2(0,-.016),float2(.16,.035));
    float grass1=branch(q,float2(-.11,-.005),float2(-.126,.04),.0025);
    float grass2=branch(q,float2(.09,-.005),float2(.112,.05),.0025);
    float grass3=branch(q,float2(.06,-.005),float2(.047,.031),.002);
    sky=lerp(sky,float3(.023,.063,.050),saturate(trunk+forks+canopy+mound+grass1+grass2+grass3));

    float grass=(sin(p.x*127.0)+sin(p.x*73.0+1.2))*.004;
    sky=lerp(sky,float3(.032,.070,.050),fill(p.y-(.028+grass)));
    float fly=aspect*(.08+.12*sin(screen.z*.08));
    float flap=.002*sin(screen.z*.7);
    float flock=bird(p,float2(fly,.79+flap),.020);
    flock=max(flock,bird(p,float2(fly-.055*scale,.815-flap*.5),.012));
    flock=max(flock,bird(p,float2(fly+.05*scale,.83+flap*.3),.010));
    sky=lerp(sky,float3(.14,.20,.18),flock*.60);
    return float4(saturate(sky),1);
}
)HLSL";
