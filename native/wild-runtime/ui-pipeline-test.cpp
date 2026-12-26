#include "ui-pipeline.h"
#include <stdexcept>
#include <iostream>
#include <utility>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
void validate(const wild::ui::PipelineDescription &d, SDL_GPUTextureFormat f) {
    const auto &i = d.info;
    const auto &v = i.vertex_input_state;
    const auto &b = d.color.blend_state;
    check(!i.vertex_shader && !i.fragment_shader, "shader defaults");
    check(v.vertex_buffer_descriptions == &d.buffer && v.vertex_attributes == d.attrs &&
              i.target_info.color_target_descriptions == &d.color,
          "pointer lifetime");
    check(v.num_vertex_buffers == 1 && v.num_vertex_attributes == 4 && d.buffer.slot == 0 &&
              d.buffer.pitch == sizeof(UiVertex) && d.buffer.input_rate == SDL_GPU_VERTEXINPUTRATE_VERTEX,
          "vertex buffer");
    for (unsigned k = 0; k < 4; k++)
        check(d.attrs[k].location == k && d.attrs[k].buffer_slot == 0 &&
                  d.attrs[k].offset == (k == 0   ? 0
                                        : k == 1 ? 8
                                        : k == 2 ? 16
                                                 : 32) &&
                  d.attrs[k].format ==
                      (k < 2 ? SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2 : SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4),
              "attribute");
    check(d.color.format == f && b.enable_blend && b.src_color_blendfactor == SDL_GPU_BLENDFACTOR_ONE &&
              b.dst_color_blendfactor == SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA &&
              b.color_blend_op == SDL_GPU_BLENDOP_ADD && b.src_alpha_blendfactor == SDL_GPU_BLENDFACTOR_ONE &&
              b.dst_alpha_blendfactor == SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA &&
              b.alpha_blend_op == SDL_GPU_BLENDOP_ADD,
          "blend");
    check(i.primitive_type == SDL_GPU_PRIMITIVETYPE_TRIANGLELIST &&
              i.rasterizer_state.fill_mode == SDL_GPU_FILLMODE_FILL &&
              i.rasterizer_state.cull_mode == SDL_GPU_CULLMODE_NONE &&
              i.multisample_state.sample_count == SDL_GPU_SAMPLECOUNT_1 &&
              i.target_info.num_color_targets == 1 && i.target_info.has_depth_stencil_target &&
              i.target_info.depth_stencil_format == SDL_GPU_TEXTUREFORMAT_D32_FLOAT,
          "raster target");
}
int main() {
    try {
        for (auto f : {SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM, SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM}) {
            auto original = wild::ui::description(f);
            validate(original, f);
            auto copy = original;
            validate(copy, f);
            auto moved = std::move(copy);
            validate(moved, f);
            wild::ui::PipelineDescription assigned;
            {
                auto temp = wild::ui::description(f);
                assigned = temp;
            }
            validate(assigned, f);
            wild::ui::PipelineDescription moveAssigned;
            {
                auto temp = wild::ui::description(f);
                moveAssigned = std::move(temp);
            }
            validate(moveAssigned, f);
        }
        std::cout << "PASS descriptor and lifetimes\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
