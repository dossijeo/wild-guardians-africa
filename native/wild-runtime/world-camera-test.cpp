#include "world-camera.h"
#include "terrain-pipeline.h"
#include <iostream>
#include <stdexcept>
#include <limits>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
#include "world-camera-motion.h"
static void obstacleCamera() {
    WorldFrame frame{};
    auto &catalog = frame.cameraObstacles;
    const float roof[][3] = {{-3, 0, -.5f}, {3, 6, .5f}};
    const float stone[][3] = {{-.8f, 0, -.9f}, {.8f, 3, .9f}};
    for (auto name : {"house:test", "unit:test", "crop:test"})
        catalog.add(name, roof, 2, sizeof(roof[0]));
    for (auto name : {"prop:10", "prop:11", "prop:12", "prop:17", "prop:18", "prop:19"})
        catalog.add(name, stone, 2, sizeof(stone[0]));
    WorldCamera camera{0,0,0,0,.101f,8};
    auto base = [&] { wild::liftCamera(camera, [](float,float) { return 0.f; }); };
    auto eye = [&] {
        base();
        auto display = camera;
        wild::clearCameraEye(display, frame, 1920, 1080);
        wild::WorldScene scene{};
        float vp[16];
        check(wild::worldView(display.x,display.y,display.z,display.yaw,display.pitch,display.distance,
                              1920,1080,scene,vp), "valid camera after clearance");
        float x, y;
        check(wild::worldNdc(vp,camera.x,camera.y,camera.z,x,y) && std::abs(x)<.001f &&
              std::abs(y)<(display.pitch == 1.48f ? .26f : .001f), "focus stays in frame");
        check(std::abs(scene.eyeNight[2] - camera.z - camera.distance*std::cos(std::min(camera.pitch,1.48f))) < .0001f,
              "lift preserves eye footprint");
        return scene.eyeNight[1];
    };
    float groundEye = eye();
    float z = 8*std::cos(.101f);
    frame.items.push_back({"unit:test", 0, .1f, z});
    check(eye() > 6.3f && camera.distance == 8 && camera.pitch == .101f, "village roof");
    frame.items[0].mesh = "house:test";
    frame.items[0].yaw = 1.57079633f;
    frame.items[0].scaleX = 2;
    frame.items[0].z = z + 5.95f;
    check(eye() > 6.3f, "rotated scaled center");
    frame.items[0].mesh = "crop:test";
    check(eye() == groundEye && camera.distance == 8, "released on replacement");
    frame.chunks.resize(1);
    auto &props = frame.chunks.front().props;
    for (int i : {10,11,12,17,18,19}) {
        props = {{0,.2f,z,1.5f,.7f,0,i}};
        frame.biome = i == 19 ? 2 : 0;
        check(eye() > 4.9f, "rock or landmark");
    }
    frame.biome = 0;
    check(eye() == groundEye, "basin ignored");
    props[0].slot = 10;
    frame.items.push_back({"house:test", 0, 0, z});
    check(eye() > 6.2f && eye() < 6.5f, "overlap uses maximum");
    float last = eye();
    for (int i = 1; i <= 200; ++i) {
        camera.x = i*.05f;
        const float h = eye();
        check(h <= last + .0001f && last-h < .085f, "continuous release on pan");
        last = h;
    }
    check(last == groundEye && camera.distance == 8, "full recovery after pan");
    camera = {0,0,0,0,1.5058f,4};
    frame.items.back().z = 0;
    check(eye() > 6.2f && camera.pitch == 1.5058f && camera.distance == 4, "vertical clamp");
    frame.items.clear();
    props.clear();
    base();
    const float y = camera.y;
    check(eye() > 0 && camera.y == y && camera.distance == 4, "vertical recovery");
}
int main() {
    try {
        obstacleCamera();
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
