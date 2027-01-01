#pragma once
#include "garden-frame.h"
#include "growth-sample.h"
#include <cmath>

// The same camera, leaf deformation and contact shadows on SDL and WebGPU.
namespace wild::garden {
struct V3 {
    float x, y, z;
};
struct Matrix {
    float x[16]{};
};
inline float dot(V3 a, V3 b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}
inline V3 sub(V3 a, V3 b) {
    return {a.x - b.x, a.y - b.y, a.z - b.z};
}
inline V3 cross(V3 a, V3 b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
inline V3 unit(V3 v) {
    float l = std::sqrt(dot(v, v));
    return l > 1e-8f ? V3{v.x / l, v.y / l, v.z / l} : V3{0, 1, 0};
}
inline Matrix multiply(const Matrix &a, const Matrix &b) {
    Matrix c;
    for (int x = 0; x < 4; x++)
        for (int y = 0; y < 4; y++)
            for (int k = 0; k < 4; k++)
                c.x[x * 4 + y] += a.x[k * 4 + y] * b.x[x * 4 + k];
    return c;
}
inline Matrix camera(const GardenFrame &f, float aspect) {
    float portrait = aspect < .8f ? 1.65f : 1.f, vertical = aspect < .8f ? 1.45f : 1.f;
    float a = f.angle, s = std::sin(a), c = std::cos(a), trip = std::clamp(f.transition, 0.f, 1.f);
    if (f.reduced)
        trip = 0;
    trip = trip * trip * (3 - 2 * trip);
    V3 eye = {(4.8f * c + 6.4f * s) * portrait, 3.1f * vertical + trip * 12.f,
              (6.4f * c - 4.8f * s) * portrait};
    V3 look = {0, 1.15f + trip * 27.f, 0};
    V3 forward = unit(sub(look, eye)), right = unit(cross(forward, {0, 1, 0})), up = cross(right, forward);
    Matrix view;
    view.x[0] = right.x;
    view.x[4] = right.y;
    view.x[8] = right.z;
    view.x[12] = -dot(right, eye);
    view.x[1] = up.x;
    view.x[5] = up.y;
    view.x[9] = up.z;
    view.x[13] = -dot(up, eye);
    view.x[2] = forward.x;
    view.x[6] = forward.y;
    view.x[10] = forward.z;
    view.x[14] = -dot(forward, eye);
    view.x[15] = 1;
    Matrix p;
    const float nearZ = .1f, farZ = 80.f, k = 1 / std::tan(20.f * 3.14159265f / 180.f);
    p.x[0] = k / aspect;
    p.x[5] = k;
    p.x[10] = farZ / (farZ - nearZ);
    p.x[11] = 1;
    p.x[14] = -nearZ * farZ / (farZ - nearZ);
    return multiply(p, view);
}
struct Scene {
    float scene[4], exit[4], shadows[GardenFrame::capacity / 2][4], count[4];
};
struct Uniform {
    Matrix vp;
    float model[4], transform[4], particle[4], bridgeDimensions[4], bridgeState[4];
};

static_assert(sizeof(Scene) == 6320 && sizeof(Uniform) == 144);
inline Scene lighting(const GardenFrame &frame, int w, int h) {
    Scene scene{};
    scene.scene[0] = float(w);
    scene.scene[1] = float(h);
    scene.scene[2] = frame.reduced ? 0.f : frame.elapsed;
    scene.scene[3] = frame.night;
    scene.exit[0] = frame.transition;
    scene.exit[1] = frame.reduced ? 1.f : 0.f;
    scene.exit[2] = frame.angle;
    for (size_t i = 0; i < frame.plants.size(); i++) {
        scene.shadows[i / 2][2 * (i % 2)] = frame.plants[i].x;
        scene.shadows[i / 2][2 * (i % 2) + 1] = frame.plants[i].z;
    }
    scene.count[0] = float(frame.plants.size());
    return scene;
}
inline Uniform view(const GardenFrame &frame, const Scene &scene, int w, int h) {
    Uniform u{};
    u.vp = camera(frame, float(w) / h);
    u.particle[0] = float(h) / w;
    u.particle[1] = scene.scene[2];
    u.particle[2] = scene.exit[1];
    return u;
}
inline int pose(Uniform &u, const GardenPlant &plant, const std::array<float, 5> &heights,
                const std::array<float, 5> &radii) {
    const auto sample = sampleMaize(plant.growth, heights, radii);
    const bool bridged = sample.bridge >= 0;
    u.transform[0] = plant.x;
    u.transform[1] = plant.z;
    u.transform[2] = plant.rotation;
    u.transform[3] = 1;
    u.model[0] = sample.sy;
    u.model[1] = sample.sr;
    u.model[2] = sample.open;
    u.model[3] = heights[sample.stage];
    if (bridged) {
        const int a = sample.bridge;
        u.bridgeDimensions[0] = heights[a];
        u.bridgeDimensions[1] = heights[a + 1];
        u.bridgeDimensions[2] = radii[a];
        u.bridgeDimensions[3] = radii[a + 1];
        u.bridgeState[0] = sample.t;
        u.bridgeState[1] = sample.e;
    }
    u.bridgeState[2] = 0;
    return bridged ? 5 + sample.bridge : sample.stage;
}
} // namespace wild::garden
