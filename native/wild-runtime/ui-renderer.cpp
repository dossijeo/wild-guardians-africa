#include "ui-renderer.h"
#include <cstdio>
#include "shader-library.h"
#include <string>

namespace {

SDL_GPUShader *createShader(SDL_GPUDevice *gpu, const char *entry, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers) {
    return wild::shaders::create(gpu, "ui", entry,
                                 stage, uniforms, samplers);
}
} // namespace

bool UiRenderer::createPipeline(SDL_GPUTextureFormat format) {
    SDL_GPUShader *vs = createShader(gpu_, "vs_main", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0);
    if (!vs)
        return false;
    SDL_GPUShader *ps = createShader(gpu_, pencil_ ? "pencil_ps" : "ps_main",
                                SDL_GPU_SHADERSTAGE_FRAGMENT, pencil_ ? 2 : 1, 1);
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
