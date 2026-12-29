#pragma once
#include "world-scene.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstring>
#include <string>
#include <string_view>
#include <unordered_map>

namespace wild {
// A local box per resident solid mesh. Placement radii are gameplay
// footprints, not the height or reach of the roof. Never keep vertex pointers.
struct CameraObstacles {
    struct Box {
        float x = 0, z = 0, top = 0;
    };
    std::array<Box, 20> props{};
    // Roof support planes in local space. Linear bounds on the vertices
    // also enclose every triangle, including overhanging eaves.
    struct Building : Box { float roofX = 0, roofZ = 0; };
    std::unordered_map<std::string, Building> buildings;
    // The canyon replaces vegetation slots with a mesa, a spire and an arch.
    // Use the presentation biome index, as for the basin and shelter below.
    static bool solid(int i, unsigned biome) {
        return (i >= 10 && i <= 12) || (i >= 17 && i <= 19) || (biome == 4 && i >= 2 && i <= 4);
    }
    void add(std::string_view name, const void *positions, size_t count, size_t stride = 32,
             unsigned biome = 0) {
        const bool building = name.substr(0,5) == "unit:" || name.substr(0,6) == "house:";
        int slot = -1;
        if (!building) {
            if (name.size() == 6 && name.substr(0,5) == "prop:" && name[5] >= '2' && name[5] <= '4')
                slot = name[5] - '0';
            else if (name.size() == 7 && name.substr(0,6) == "prop:1" && name[6] >= '0' && name[6] <= '9')
                slot = 10 + name[6] - '0';
            if (!solid(slot, biome)) return;
        }
        if (!positions || !count || stride < 3*sizeof(float)) return;
        Building b{};
        for (size_t i = 0; i < count; ++i) {
            float p[3];
            std::memcpy(p, static_cast<const unsigned char *>(positions) + i*stride, sizeof(p));
            if (!std::isfinite(p[0]) || !std::isfinite(p[1]) || !std::isfinite(p[2])) return;
            b.x = std::max(b.x, std::abs(p[0]));
            b.z = std::max(b.z, std::abs(p[2]));
            b.top = std::max(b.top, p[1]);
            if (building) {
                b.roofX = std::max(b.roofX, p[1]+std::abs(p[0]));
                b.roofZ = std::max(b.roofZ, p[1]+std::abs(p[2]));
            }
        }
        if (building) buildings[std::string(name)] = b;
        else props[slot] = b;
    }
};

// Apply after terrain lift, before projection and picking. Preserve the user's
// orbit and zoom. This protects the eye and near plane, not every point on
// the sightline (a village building may itself be the intended focus).
template<class Camera, class Frame>
void clearCameraEye(Camera &camera, const Frame &frame, int width, int height) {
    const auto &catalog = frame.cameraObstacles;
    const float pitch = std::clamp(camera.pitch, -1.50f, 1.48f);
    const float distance = std::clamp(camera.distance, 2.f, 300.f);
    const float ex = camera.x + distance * std::sin(camera.yaw) * std::cos(pitch);
    const float ez = camera.z + distance * std::cos(camera.yaw) * std::cos(pitch);
    const float eye = camera.y + distance * std::sin(pitch);
    const float aspect = width > 0 && height > 0 ? float(width)/height : 2.f;
    const float tangent = std::tan(worldHalfFov);
    const float margin = .12f + .1f*std::sqrt(1.f + tangent*tangent*(1.f + aspect*aspect));
    float lift = 0;
    auto clear = [&](const auto &v, const CameraObstacles::Box &b, float stretch, bool canyonRock) {
        if (!(b.top > 0)) return;
        // A near-plane margin alone leaves the entire view filled by the
        // flat mesa top. Keep room to see its rim, scaled to the footprint.
        const float above = canyonRock ? 1.2f*std::min(b.x,b.z)*v.scale : 0.f;
        const float gap = v.y + b.top*v.scale + margin + above - eye;
        if (!(gap > lift)) return;
        const float x = b.x*v.scale*stretch, z = b.z*v.scale;
        const float ramp = std::clamp(gap*.85f + 1.f, 1.5f, canyonRock ? 27.5f : 7.f);
        const float limit = x + z + ramp + margin;
        const float dx = ex - v.x, dz = ez - v.z;
        if (std::abs(dx) >= limit || std::abs(dz) >= limit) return;
        // Inverse of the propVS horizontal transform, including wall-axis scale.
        const float c = std::cos(v.yaw), s = std::sin(v.yaw);
        const float a = std::max(0.f, std::abs(dx*c - dz*s) - x);
        const float bdist = std::max(0.f, std::abs(dx*s + dz*c) - z);
        const float u = std::clamp((std::sqrt(a*a + bdist*bdist) - margin)/ramp, 0.f, 1.f);
        lift = std::max(lift, gap*(1.f - u*u*(3.f - 2.f*u)));
    };
    for (const auto &item : frame.items) {
        if (item.mesh.empty() || (item.mesh[0] != 'u' && item.mesh[0] != 'h')) continue;
        const auto it = catalog.buildings.find(item.mesh);
        if (it != catalog.buildings.end()) clear(item, it->second, item.scaleX, false);
    }
    for (const auto &chunk : frame.chunks)
        for (const auto &p : chunk.props) {
            if (!CameraObstacles::solid(p.slot, frame.biome)) continue;
            // Slot 19 is a water basin except the mangrove stilt shelter.
            // Slot 17 in Grand River is papyrus, not a solid landmark.
            if ((p.slot == 19 && frame.biome != 2) || (p.slot == 17 && frame.biome == 1)) continue;
            // Tall canyon rocks need a longer approach. Keep the arch roof
            // continuous: a vertical lift from the opening would cross its lintel.
            clear(p, catalog.props[p.slot], 1.f, p.slot < 10);
        }
    if (!(lift > 0) || !std::isfinite(lift)) return;
    // Only the presentation copy changes. Retarget the raised eye to the
    // requested focus. At projection limits keep the eye safe and absorb
    // the small remaining offset in the target instead of orbiting into a roof.
    const float horizontal = distance*std::cos(pitch);
    const float vertical = distance*std::sin(pitch) + lift;
    const float angle = std::atan2(vertical, horizontal);
    const float length = std::hypot(horizontal, vertical);
    camera.pitch = std::clamp(angle, -1.50f, 1.48f);
    camera.distance = std::clamp(length, 2.f, 300.f);
    if (angle != camera.pitch || length != camera.distance) {
        const float delta = horizontal - camera.distance*std::cos(camera.pitch);
        camera.x += std::sin(camera.yaw)*delta;
        camera.z += std::cos(camera.yaw)*delta;
        camera.y += vertical - camera.distance*std::sin(camera.pitch);
    }
}
} // namespace wild
