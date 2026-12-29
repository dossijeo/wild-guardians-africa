#pragma once
#include "actor-assets.h"

namespace wild::acting {
// The irises are painted across UV seams on two separate curved surfaces.
// Move their centres along the surface at upload, tapering to the corners.
// Keep the socket, eyelids, joint weights and the animation of the gaze intact.
inline bool guardianIris(uint8_t *vertex) noexcept {
    uint16_t joints[2];
    std::memcpy(joints, vertex + 32, sizeof joints);
    if ((joints[0] != 3 && joints[0] != 4) || joints[1] != 2) return false;
    const bool left = joints[0] == 3;
    // Each cap has a uniform eye/head blend, unlike the surrounding carved rim.
    float weight;
    std::memcpy(&weight, vertex + 40, sizeof weight);
    if (std::abs(weight - (left ? .521287f : .581844f)) > .00001f) return false;
    float v[6];
    std::memcpy(v, vertex, sizeof v);
    const float x = left ? -v[0] : v[0];
    const float u = (x - (left ? .035f : .023f)) / (left ? .068f : .063f);
    if (!(u > 0 && u < 1 && v[5] > 0)) return false;
    // The right iris starts nearer the inner corner. Its highlight and centre
    // need the same turn. Blend back to the stationary edges on either side.
    const float yaw = left ? -.034f * (4 * u * (1 - u))
                           : .22f * std::min({1.f, u / .20f, (1 - u) / .60f});
    const float s = std::sin(yaw), c = std::cos(yaw);
    const float nx = c * v[3] + s * v[5], nz = c * v[5] - s * v[3];
    // Horizontal centres fitted to the cap normals, in bind space. Using the
    // position itself keeps coincident vertices together across texture seams.
    const float dx = v[0] - (left ? -.043f : .033f), dz = v[2] - (left ? .044f : .031f);
    v[0] += (c - 1) * dx + s * dz;
    v[2] += (c - 1) * dz - s * dx;
    v[3] = nx;
    v[5] = nz;
    std::memcpy(vertex, v, sizeof v);
    return true;
}
} // namespace wild::acting
