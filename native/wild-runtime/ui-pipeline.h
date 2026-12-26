#pragma once
#include <SDL3/SDL_gpu.h>
#include "ui-vertex.h"
namespace wild::ui {
struct PipelineDescription {
    SDL_GPUVertexBufferDescription buffer{};
    SDL_GPUVertexAttribute attrs[4]{};
    SDL_GPUColorTargetDescription color{};
    SDL_GPUGraphicsPipelineCreateInfo info{};
    void bind() noexcept {
        info.vertex_input_state.vertex_buffer_descriptions = &buffer;
        info.vertex_input_state.vertex_attributes = attrs;
        info.target_info.color_target_descriptions = &color;
    }
    PipelineDescription() noexcept { bind(); }
    PipelineDescription(const PipelineDescription &other) noexcept
        : buffer(other.buffer), color(other.color), info(other.info) {
        for (int i = 0; i < 4; i++)
            attrs[i] = other.attrs[i];
        bind();
    }
    PipelineDescription &operator=(const PipelineDescription &other) noexcept {
        if (this != &other) {
            buffer = other.buffer;
            color = other.color;
            info = other.info;
            for (int i = 0; i < 4; i++)
                attrs[i] = other.attrs[i];
            bind();
        }
        return *this;
    }
    PipelineDescription(PipelineDescription &&other) noexcept : PipelineDescription(other) {}
    PipelineDescription &operator=(PipelineDescription &&other) noexcept { return *this = other; }
};
inline PipelineDescription description(SDL_GPUTextureFormat format) {
    PipelineDescription d;
    d.buffer.slot = 0;
    d.buffer.pitch = sizeof(UiVertex);
    d.buffer.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
    d.attrs[0] = {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 0};
    d.attrs[1] = {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 2 * sizeof(float)};
    d.attrs[2] = {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 4 * sizeof(float)};
    d.attrs[3] = {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 8 * sizeof(float)};
    d.color.format = format;
    auto &blend = d.color.blend_state;
    blend.enable_blend = true;
    blend.src_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    blend.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    blend.color_blend_op = SDL_GPU_BLENDOP_ADD;
    blend.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    blend.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    blend.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
    d.info.vertex_input_state.num_vertex_buffers = 1;
    d.info.vertex_input_state.num_vertex_attributes = 4;
    d.info.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
    d.info.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
    d.info.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
    // UI vertices have clip-space z=0. Clipping avoids requiring optional depth clamp.
    d.info.rasterizer_state.enable_depth_clip = true;
    d.info.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
    d.info.target_info.num_color_targets = 1;
    d.info.target_info.has_depth_stencil_target = true;
    d.info.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    return d;
}
} // namespace wild::ui
