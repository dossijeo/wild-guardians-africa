#pragma once
#include "defense-effects.h"
#include <SDL3/SDL_gpu.h>
namespace wild::defense {
struct PipelineDescription {
    SDL_GPUVertexBufferDescription buffer{};
    SDL_GPUVertexAttribute attrs[3]{};
    SDL_GPUColorTargetDescription color{};
    SDL_GPUGraphicsPipelineCreateInfo info{};
    explicit PipelineDescription(SDL_GPUTextureFormat format) noexcept {
        buffer.slot = 0;
        buffer.pitch = sizeof(DefenseVertex);
        buffer.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        attrs[0] = {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0};
        attrs[1] = {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 12};
        attrs[2] = {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 28};
        color.format = format;
        color.blend_state.enable_blend = true;
        color.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
        color.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        color.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
        color.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        color.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        color.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
        info.vertex_input_state = {&buffer, 1, attrs, 3};
        info.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
        info.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
        info.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
        info.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
        info.target_info.color_target_descriptions = &color;
        info.target_info.num_color_targets = 1;
        info.target_info.has_depth_stencil_target = true;
        info.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
        info.depth_stencil_state.enable_depth_test = true;
        info.depth_stencil_state.enable_depth_write = false;
        info.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS_OR_EQUAL;
    }
    void vortex() noexcept {
        info.vertex_input_state = {};
        color.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        color.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ZERO;
        color.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    }
    PipelineDescription(const PipelineDescription &) = delete;
    PipelineDescription &operator=(const PipelineDescription &) = delete;
};
inline PipelineDescription description(SDL_GPUTextureFormat format) noexcept {
    return PipelineDescription(format);
}
} // namespace wild::defense
