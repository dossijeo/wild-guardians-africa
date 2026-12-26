#include "world-camera.h"
#include "terrain-pipeline.h"
#include <iostream>
#include <stdexcept>
#include <limits>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
int main() {
    try {
        for (auto wh : {std::pair<int, int>{1280, 720}, {390, 844}, {740, 360}})
            for (float yaw : {0.f, 1.f})
                for (float pitch : {0.f, 1.48f, -1.50f, 3.f}) {
                    wild::WorldScene s{};
                    s.eyeNight[3] = .4f;
                    float m[16];
                    check(wild::worldView(2, 3, 4, yaw, pitch, 25, wh.first, wh.second, s, m), "view");
                    float cx = m[0] * 2 + m[4] * 3 + m[8] * 4 + m[12],
                          cy = m[1] * 2 + m[5] * 3 + m[9] * 4 + m[13],
                          w = m[3] * 2 + m[7] * 3 + m[11] * 4 + m[15];
                    check(std::abs(cx) < 1e-4 && std::abs(cy) < 1e-4 && w > 0, "target projection");
                    check(s.eyeNight[3] == .4f, "night preserved");
                }
        wild::WorldScene s{};
        s.eyeNight[0] = 42;
        float m[16] = {};
        check(!wild::worldView(0, 0, 0, 0, 0, 10, 0, 1, s, m) && s.eyeNight[0] == 42, "invalid viewport");
        check(!wild::worldView(0, 0, 0, std::numeric_limits<float>::quiet_NaN(), 0, 1, 1, 1, s, m), "nan");
        auto d = wild::terrain::description(SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM);
        check(d.info.vertex_input_state.vertex_buffer_descriptions == &d.buffer &&
                  d.info.vertex_input_state.vertex_attributes == d.attrs && d.buffer.pitch == 52,
              "buffer");
        const unsigned offsets[] = {0, 12, 24, 32, 44};
        for (int i = 0; i < 5; i++)
            check(d.attrs[i].offset == offsets[i] && d.attrs[i].location == unsigned(i), "attribute");
        check(d.info.depth_stencil_state.enable_depth_test && d.info.depth_stencil_state.enable_depth_write &&
                  d.info.depth_stencil_state.compare_op == SDL_GPU_COMPAREOP_LESS &&
                  d.info.rasterizer_state.enable_depth_clip,
              "depth");
        std::cout << "PASS world camera and terrain description\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
