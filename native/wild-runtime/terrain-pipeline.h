#pragma once
#include <SDL3/SDL_gpu.h>
namespace wild::terrain {
struct PipelineDescription {
    SDL_GPUVertexBufferDescription buffer{};
    SDL_GPUVertexAttribute attrs[5]{};
    SDL_GPUColorTargetDescription color{};
    SDL_GPUGraphicsPipelineCreateInfo info{};
    explicit PipelineDescription(SDL_GPUTextureFormat format) noexcept {
        buffer.slot = 0;
        buffer.pitch = 52;
        buffer.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        attrs[0] = {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0};
        attrs[1] = {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12};
        attrs[2] = {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24};
        attrs[3] = {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 32};
        attrs[4] = {4, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 44};
        color.format = format;
        info.vertex_input_state = {&buffer, 1, attrs, 5};
        info.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
        info.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
        info.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
        info.rasterizer_state.enable_depth_clip = true;
        info.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
        info.depth_stencil_state.enable_depth_test = true;
        info.depth_stencil_state.enable_depth_write = true;
        info.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
        info.target_info.color_target_descriptions = &color;
        info.target_info.num_color_targets = 1;
        info.target_info.has_depth_stencil_target = true;
        info.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    }
    PipelineDescription(const PipelineDescription &) = delete;
    PipelineDescription &operator=(const PipelineDescription &) = delete;
};
inline PipelineDescription description(SDL_GPUTextureFormat format) noexcept {
    return PipelineDescription(format);
}
inline void water(PipelineDescription &surface) {
    auto &out = surface.color;
    auto &p = surface.info;
    out.blend_state.enable_blend = true;
    out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
    out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
    out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
    p.depth_stencil_state.enable_depth_write = false;
}
inline void contacts(PipelineDescription &surface, bool resident = false) {
    water(surface);
    surface.buffer.input_rate = SDL_GPU_VERTEXINPUTRATE_INSTANCE;
    if (resident) {
        surface.buffer.pitch = sizeof(Uint32);
        surface.attrs[0] = {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_UINT, 0};
        surface.info.vertex_input_state.num_vertex_attributes = 1;
        return;
    }
    surface.buffer.pitch = 32;
    surface.attrs[0] = {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 0};
    surface.attrs[1] = {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 16};
    surface.info.vertex_input_state.num_vertex_attributes = 2;
}
} // namespace wild::terrain
