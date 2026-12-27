#pragma once
#include "hierarchy.h"
#include <cmath>

namespace wild::geometry {
// Column-major world-to-clip, SDL depth range [0,1].
struct View {
    float planes[6][4], eyeScale[4];
    static View perspective(const float *matrix, float x, float y, float z, float focalPixels, float tolerance);
    // Conservative host-side rejection of entire sets before staging instances.
    bool intersects(const Sphere &s) const {
        for (const auto &p : planes)
            if (p[0]*s.x + p[1]*s.y + p[2]*s.z + p[3] < -s.radius)
                return false;
        return true;
    }
};

inline View View::perspective(const float *m, float x, float y, float z, float focal, float tolerance) {
    View out{{}, {x, y, z, focal / tolerance}};
    for (int i = 0; i < 6; ++i) {
        auto &p = out.planes[i];
        for (int j = 0; j < 4; ++j) {
            const float *column = m + j * 4;
            p[j] = i == 4 ? column[2] : column[3] + (i % 2 ? -column[i/2] : column[i/2]);
        }
        float length = std::sqrt(p[0]*p[0] + p[1]*p[1] + p[2]*p[2]);
        if (length > 0)
            for (float &v : p) v /= length;
    }
    return out;
}
} // namespace wild::geometry
