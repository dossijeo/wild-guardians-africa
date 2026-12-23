#include "body-mass.h"
#include <cmath>
namespace wild::physics {
bool bodyMass(const PartSetup &part, const CollisionVolume &volume, BodyMass &out) noexcept {
    if (!std::isfinite(part.mass) || part.mass <= 0)
        return false;
    BodyMass value{};
    value.mass = part.mass;
    if (volume.samples == 0) {
        const double r = part.radius, h = part.halfHeight;
        if (!std::isfinite(r) || r <= 0 || !std::isfinite(h) || h < 0)
            return false;
        const double cylinder = 2 * h * r * r, sphere = 4 * r * r * r / 3, total = cylinder + sphere;
        if (!std::isfinite(total) || total <= 0)
            return false;
        const double mc = part.mass * cylinder / total, ms = part.mass * sphere / total;
        const double iy = .5 * mc * r * r + .4 * ms * r * r,
                     ix = mc * (3 * r * r + 4 * h * h) / 12 + ms * (.4 * r * r + h * h + .75 * h * r);
        value.inertia = {ix, 0, 0, 0, iy, 0, 0, 0, ix};
    } else {
        if (volume.samples < 8)
            return false;
        HullMesh hull{};
        if (!buildHull(volume, hull) || hull.count < 4 || hull.count > hull.faces.size())
            return false;
        Point reference{};
        for (const auto &p : volume.hull)
            for (int k = 0; k < 3; k++) {
                if (!std::isfinite(p[k]))
                    return false;
                reference[k] += p[k] / 96;
            }
        // Integrate first and second moments of tetrahedra about an interior point.
        double sum = 0, first[3]{}, second[3][3]{};
        for (std::size_t f = 0; f < hull.count; f++) {
            const auto face = hull.faces[f];
            if (face.a >= 96 || face.b >= 96 || face.c >= 96)
                return false;
            double v[3][3];
            const std::size_t ids[] = {face.a, face.b, face.c};
            for (int a = 0; a < 3; a++)
                for (int k = 0; k < 3; k++)
                    v[a][k] = volume.hull[ids[a]][k] - reference[k];
            const double det = v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) -
                               v[0][1] * (v[1][0] * v[2][2] - v[1][2] * v[2][0]) +
                               v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0]),
                         vol = det / 6;
            if (!std::isfinite(vol) || vol < 0)
                return false;
            sum += vol;
            double s[3]{};
            for (int k = 0; k < 3; k++) {
                s[k] = v[0][k] + v[1][k] + v[2][k];
                first[k] += vol * s[k] / 4;
            }
            for (int i = 0; i < 3; i++)
                for (int j = 0; j < 3; j++) {
                    double p = s[i] * s[j];
                    for (int a = 0; a < 3; a++)
                        p += v[a][i] * v[a][j];
                    second[i][j] += vol * p / 20;
                }
        }
        if (!std::isfinite(sum) || sum <= 1e-18)
            return false;
        // Center the second moment before converting it to the inertia tensor.
        double mean[3], central[3][3];
        for (int i = 0; i < 3; i++) {
            mean[i] = first[i] / sum;
            value.center[i] = reference[i] + mean[i];
        }
        for (int i = 0; i < 3; i++)
            for (int j = 0; j < 3; j++)
                central[i][j] = part.mass * (second[i][j] / sum - mean[i] * mean[j]);
        const double trace = central[0][0] + central[1][1] + central[2][2];
        for (int i = 0; i < 3; i++)
            for (int j = 0; j < 3; j++)
                value.inertia[i * 3 + j] = (i == j ? trace : 0) - central[i][j];
    }
    for (double v : value.center)
        if (!std::isfinite(v))
            return false;
    for (double v : value.inertia)
        if (!std::isfinite(v))
            return false;
    const auto &a = value.inertia;
    const double det = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) +
                       a[2] * (a[3] * a[7] - a[4] * a[6]);
    if (!(a[0] > 0 && a[0] * a[4] - a[1] * a[3] > 0 && det > 0) || !std::isfinite(det))
        return false;
    out = value;
    return true;
}
} // namespace wild::physics
