#pragma once
#include <cmath>
#include <cstddef>
namespace wild {
inline constexpr float worldHalfFov = 20.f * 3.14159265f / 180.f;
struct WorldScene {
    float eyeNight[4]{}, visual[4]{}, fog[4]{}, bounds[4]{}, lamps[48]{}, sunVP[16]{}, footprints[12][4]{};
    float viewForward[4]{}, viewRight[4]{}, viewUp[4]{}, fluidOffset[4]{};
};
static_assert(sizeof(WorldScene) == 576, "WorldScene uniform layout");
static_assert(offsetof(WorldScene, viewForward) == 512 && offsetof(WorldScene, fluidOffset) == 560);
inline void setWaterField(WorldScene& scene, unsigned seed,float low,float span){
    if(!seed) seed=42;
    scene.fluidOffset[0] = (seed % 1031u) * .031f;
    scene.fluidOffset[1] = ((seed >> 12) % 937u) * .037f;
    scene.fluidOffset[2] = low;
    scene.fluidOffset[3] = span;
}
inline void setGroundFog(WorldScene &scene, unsigned biome) {
    const float palettes[6][3] = {{.74f, .72f, .60f}, {.67f, .75f, .69f}, {.65f, .73f, .68f},
                                  {.57f, .55f, .53f}, {.75f, .64f, .52f}, {.81f, .73f, .61f}};
    const float dark[] = {.17f, .21f, .27f};
    const float night = scene.eyeNight[3];
    for (int i = 0; i < 3; i++)
        scene.fog[i] = palettes[biome][i] * (1 - night) + dark[i] * night;
}
inline float worldNight(double t, int day) {
    float n = t >= 300 ? float(1 - std::exp(-(t - 300) * 2.4)) : day > 1 ? float(std::exp(-t * 2.4)) : 0;
    if (n < .0001f)
        n = 0;
    if (n > .9999f)
        n = 1;
    return n;
}
inline bool setWorldView(WorldScene &s, float x, float y, float z, int width, int height) {
    if (width <= 0 || height <= 0 || !std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z))
        return false;
    const float len = std::sqrt(x * x + y * y + z * z);
    if (!std::isfinite(len) || len <= 1e-8f)
        return false;
    x /= len;
    y /= len;
    z /= len;
    const float rlen = std::sqrt(z * z + x * x);
    if (!std::isfinite(rlen) || rlen <= 1e-8f)
        return false;
    const float rx = -z / rlen, rz = x / rlen;
    const float ux = -rz * y, uy = rz * x - rx * z, uz = rx * y;
    const float k = std::tan(worldHalfFov), aspect = float(width) / height;
    if (!std::isfinite(k * aspect))
        return false;
    s.viewForward[0] = x;
    s.viewForward[1] = y;
    s.viewForward[2] = z;
    s.viewRight[0] = rx * k * aspect;
    s.viewRight[1] = 0;
    s.viewRight[2] = rz * k * aspect;
    s.viewUp[0] = ux * k;
    s.viewUp[1] = uy * k;
    s.viewUp[2] = uz * k;
    return true;
}
} // namespace wild
