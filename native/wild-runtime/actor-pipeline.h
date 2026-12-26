#pragma once
#include <SDL3/SDL_gpu.h>
namespace wild::actors {
struct PipelineDescription {
    SDL_GPUColorTargetDescription out{};
    SDL_GPUVertexBufferDescription vb{};
    SDL_GPUVertexAttribute attrs[6] = {
        {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},  {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
        {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24}, {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_USHORT4, 32},
        {4, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 40}, {5, 0, SDL_GPU_VERTEXELEMENTFORMAT_UBYTE4_NORM, 56}};

    SDL_GPUGraphicsPipelineCreateInfo info{};
    PipelineDescription(SDL_GPUTextureFormat format, bool blend) noexcept {
        out.format = format;
        vb.pitch = 60;
        vb.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        auto &p = info;
        p.vertex_input_state = {&vb, 1, attrs, 6};
        p.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
        p.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
        p.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
        p.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
        p.target_info.color_target_descriptions = &out;
        p.target_info.num_color_targets = 1;
        p.target_info.has_depth_stencil_target = true;
        p.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
        p.depth_stencil_state.enable_depth_test = true;
        p.depth_stencil_state.enable_depth_write = true;
        p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;

        // Browser devices need explicit clipping without the optional clamp feature.
        p.rasterizer_state.enable_depth_clip = true;
        if (blend) {
            out.blend_state.enable_blend = true;
            out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
            out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
            out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
            out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
            out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
            out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
            p.depth_stencil_state.enable_depth_write = false;
        }
    }
    PipelineDescription(const PipelineDescription &) = delete;
    PipelineDescription &operator=(const PipelineDescription &) = delete;
};
inline PipelineDescription description(SDL_GPUTextureFormat format, bool blend) noexcept {
    return PipelineDescription(format, blend);
}
} // namespace wild::actors
