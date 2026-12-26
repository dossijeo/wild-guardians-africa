cbuffer Viewport : register(b0, space1) { float4 viewport; };
cbuffer AtlasSize : register(b0, space3) { float4 atlasViewport; };
cbuffer PencilParams : register(b1, space3) { float4 pencil; };
Texture2D atlas : register(t0, space2);
SamplerState atlasSampler : register(s0, space2);
struct In { float2 position : TEXCOORD0; float2 uv : TEXCOORD1; float4 color : TEXCOORD2; float4 bounds : TEXCOORD3; };
struct Out { float4 position : SV_Position; float2 uv : TEXCOORD0; float4 color : TEXCOORD1; float4 bounds : TEXCOORD2; };
Out vs_main(In input) {
    Out output;
    output.position=float4(input.position.x*2/viewport.x-1,1-input.position.y*2/viewport.y,0,1);
    output.uv=input.uv;
    output.color=input.color;
    output.bounds=input.bounds;
    return output;
}
float4 ps_main(Out input) : SV_Target {
    float2 dx=ddx(input.uv),dy=ddy(input.uv);
    float2 halfPixel=.5/atlasViewport.zw;
    float2 lo=input.bounds.xy+halfPixel, hi=input.bounds.zw-halfPixel;
    float4 texel=atlas.SampleGrad(atlasSampler,clamp(input.uv,lo,hi),dx,dy);
    float4 premul=float4(texel.rgb*texel.a,texel.a);
    if(max(length(dx*atlasViewport.zw),length(dy*atlasViewport.zw))>1.6) {
        float2 a=.24*dx,b=.24*dy;
        float4 s0=atlas.SampleGrad(atlasSampler,clamp(input.uv-a-b,lo,hi),dx,dy);
        float4 s1=atlas.SampleGrad(atlasSampler,clamp(input.uv+a-b,lo,hi),dx,dy);
        float4 s2=atlas.SampleGrad(atlasSampler,clamp(input.uv-a+b,lo,hi),dx,dy);
        float4 s3=atlas.SampleGrad(atlasSampler,clamp(input.uv+a+b,lo,hi),dx,dy);
        premul=.25*(float4(s0.rgb*s0.a,s0.a)+float4(s1.rgb*s1.a,s1.a)+
                    float4(s2.rgb*s2.a,s2.a)+float4(s3.rgb*s3.a,s3.a));
    }
    premul=lerp(float4(1,1,1,1),premul,step(0,input.uv.x));
    return float4(premul.rgb*input.color.rgb*input.color.a,premul.a*input.color.a);
}
// Translation of src/ui/pencil-wgsl.js; image occupies the left half of the
// texture and the matching guide the right half. Only cinematic background
// renderers opt into this entry point; normal Wild UI remains on ps_main.
float phash(float2 v) {
    float2 p=frac((v-floor(v/64.)*64.)*float2(123.34,345.45));
    p+=dot(p,p+34.345); return frac(p.x*p.y);
}
float pnoise(float2 p) {
    float2 i=floor(p),f=frac(p); f=f*f*(3.-2.*f);
    return lerp(lerp(phash(i),phash(i+float2(1,0)),f.x),lerp(phash(i+float2(0,1)),phash(i+1.),f.x),f.y);
}
float3 guideAt(float2 uv) { return atlas.SampleLevel(atlasSampler,float2(.5+clamp(uv.x,.001,.999)*.5,clamp(uv.y,.001,.999)),0).rgb; }
float pstroke(float2 px,float2 axis,float spacing,float base,float seed) {
    float2 normal=float2(-axis.y,axis.x),q=float2(dot(px,axis),dot(px,normal));
    float row=floor(q.y/spacing),r=phash(float2(row,seed)),len=lerp(58.,134.,r);
    float offset=phash(float2(row+11.,seed+5.))*len,cell=floor((q.x+offset)/len),along=frac((q.x+offset)/len);
    float2 id=float2(cell,row)+seed,center=axis*((cell+.5)*len-offset)+normal*((row+.5)*spacing);
    float random=phash(id),order=guideAt(center/pencil.zw).b;
    float begin=base+.50*order+.075*random,duration=lerp(.022,.047,phash(id+7.));
    float tip=saturate((pencil.x-begin)/duration),travel=r>=.5?1.-along:along;
    float written=(1.-smoothstep(tip-.014,tip+.008,travel))*(tip>=.0001?1.:0.);
    float wobble=.38*sin(q.x*.075+r*6.28)+.20*sin(q.x*.19+random*8.);
    float across=abs((q.y-floor(q.y/spacing)*spacing)-spacing*.5+wobble),width=lerp(.55,1.,random);
    return (1.-smoothstep(width,width+.75,across))*written*smoothstep(0.,.025,along)*(1.-smoothstep(.965,1.,along));
}
float4 pencil_ps(Out input) : SV_Target {
    float2 uv=float2(input.uv.x*2.,input.uv.y);
    float2 halfPixel=.5/atlasViewport.zw;
    float2 imageUV=clamp(float2(uv.x*.5,uv.y),halfPixel,float2(.5-halfPixel.x,1.-halfPixel.y));
    float3 original=atlas.Sample(atlasSampler,imageUV).rgb;
    float3 g=guideAt(uv), result=original; float2 px=uv*pencil.zw;
    if(pencil.x<1.) {
        float grain=pnoise(px*.72),cloud=pnoise(px*.009);
        float3 paper=float3(.91,.85,.73)+(grain-.5)*.032+(cloud-.5)*.022;
        if(pencil.x<=0.) result=paper;
        else {
            float pathTime=.018+.405*g.g,outline=g.r*smoothstep(pathTime-.005,pathTime+.009,pencil.x);
            float3 sketch=lerp(paper,lerp(float3(.24,.19,.135),original,.12),outline*.88*(.72+.28*grain));
            float h1=pstroke(px,float2(.88295,-.46947),5.2,.13,pencil.y+1.);
            float h2=pstroke(px,float2(.81915,.57358),4.6,.25,pencil.y+19.);
            float h3=pstroke(px,float2(.95630,-.29237),3.,.37,pencil.y+43.);
            float h4=pstroke(px,float2(.74314,.66913),2.7,.46,pencil.y+71.);
            float density=1.-(1.-h1*.79)*(1.-h2*.80)*(1.-h3*.92)*(1.-h4*.92);
            result=lerp(sketch,lerp(paper,original,.91),density*(.88+.12*grain));
            float order=saturate(g.b+(pnoise(px*.095)-.5)*.07);
            result=lerp(result,original,smoothstep(.53+.28*order,.70+.28*order,pencil.x));
            result=lerp(result,original,smoothstep(.94,1.,pencil.x));
        }
    }
    return float4(result*input.color.rgb*input.color.a,input.color.a);
}
