#include "ui-renderer.h"
#include <cstdio>

namespace {
constexpr const char* uiShader = R"HLSL(
cbuffer Viewport : register(b0, space1) { float4 viewport; };
cbuffer AtlasSize : register(b0, space3) { float4 atlasViewport; };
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
)HLSL";

SDL_GPUShader* compile(SDL_GPUDevice* gpu, const char* entry, const char* profile, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers) {
    ID3DBlob* code = nullptr;
    ID3DBlob* diagnostic = nullptr;
    const HRESULT result = D3DCompile(uiShader, std::strlen(uiShader), "ui.hlsl", nullptr, nullptr, entry,
                                      profile, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &code, &diagnostic);
    if (FAILED(result)) {
        std::fprintf(stderr, "ERROR shader UI %s: %s\n", entry,
                     diagnostic ? static_cast<const char*>(diagnostic->GetBufferPointer())
                                : "D3DCompile falló");
        if (diagnostic) diagnostic->Release();
        if (code) code->Release();
        SDL_SetError("No se pudo compilar el shader UI %s", entry);
        return nullptr;
    }
    if (diagnostic) diagnostic->Release();
    SDL_GPUShaderCreateInfo info{};
    info.code = static_cast<const Uint8*>(code->GetBufferPointer());
    info.code_size = code->GetBufferSize();
    info.entrypoint = entry;
    info.format = SDL_GPU_SHADERFORMAT_DXBC;
    info.stage = stage;
    info.num_uniform_buffers = uniforms;
    info.num_samplers = samplers;
    SDL_GPUShader* shader = SDL_CreateGPUShader(gpu, &info);
    code->Release();
    return shader;
}
} // namespace

bool UiRenderer::createPipeline(SDL_GPUTextureFormat format) {
    SDL_GPUShader* vs = compile(gpu_, "vs_main", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0);
    if (!vs) return false;
    SDL_GPUShader* ps = compile(gpu_, "ps_main", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1);
    if (!ps) {
        SDL_ReleaseGPUShader(gpu_, vs);
        return false;
    }
    SDL_GPUVertexBufferDescription buffer{};
    buffer.slot = 0;
    buffer.pitch = sizeof(UiVertex);
    buffer.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
    const SDL_GPUVertexAttribute attrs[] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 0},
                                            {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 2 * sizeof(float)},
                                            {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 4 * sizeof(float)},
                                            {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 8 * sizeof(float)}};
    SDL_GPUColorTargetDescription color{};
    color.format = format;
    color.blend_state.enable_blend = true;
    color.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    color.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    color.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
    color.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    color.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    color.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
    SDL_GPUGraphicsPipelineCreateInfo info{};
    info.vertex_shader = vs;
    info.fragment_shader = ps;
    info.vertex_input_state = {&buffer, 1, attrs, 4};
    info.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
    info.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
    info.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
    info.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
    info.target_info.color_target_descriptions = &color;
    info.target_info.num_color_targets = 1;
    info.target_info.has_depth_stencil_target = true;
    info.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    pipeline_ = SDL_CreateGPUGraphicsPipeline(gpu_, &info);
    SDL_ReleaseGPUShader(gpu_, vs);
    SDL_ReleaseGPUShader(gpu_, ps);
    return pipeline_ != nullptr;
}
