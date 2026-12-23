#include "body-mass.h"
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    PartSetup part{};
    part.mass = 12;
    part.radius = 1;
    part.halfHeight = 0;
    CollisionVolume volume{};
    volume.samples = 8;
    volume.radius = 1;
    volume.halfHeight = 1;
    volume.offset = {90, 80, 70};
    for (std::size_t i = 0; i < 96; i++) {
        const int n = int(i % 8);
        volume.hull[i] = {double((n & 1) ? 1 : -1) + 5, double((n & 2) ? 2 : -2) - 3,
                          double((n & 4) ? 3 : -3) + 2};
    }
    HullMesh mesh{};
    BodyMass mass{};
    check(buildHull(volume, mesh) && mesh.count > 0 && mesh.count <= 188, "cube hull with duplicates");
    check(bodyMass(part, volume, mass), "displaced cube");
    check(near(mass.mass, 12) && near(mass.center[0], 5) && near(mass.center[1], -3) &&
              near(mass.center[2], 2),
          "hull center without offset");
    check(near(mass.inertia[0], 52) && near(mass.inertia[4], 40) && near(mass.inertia[8], 20),
          "box inertia about center");
    check(near(mass.inertia[1], 0) && near(mass.inertia[2], 0) && near(mass.inertia[5], 0),
          "axis aligned tensor");
    const double c = std::sqrt(.5);
    for (auto &p : volume.hull) {
        const double x = p[0] - 5, y = p[1] + 3;
        p[0] = 5 + c * x - c * y;
        p[1] = -3 + c * x + c * y;
    }
    check(bodyMass(part, volume, mass), "rotated nonuniform box");
    check(near(mass.inertia[0], 46) && near(mass.inertia[4], 46) && near(mass.inertia[8], 20),
          "rotated diagonal");
    check(near(mass.inertia[1], 6) && near(mass.inertia[1], mass.inertia[3]), "symmetric cross term");
    const Point vertices[4] = {{0, 0, 0}, {1, 0, 0}, {0, 1, 0}, {0, 0, 1}};
    for (std::size_t i = 0; i < 96; i++)
        volume.hull[i] = vertices[i % 4];
    check(bodyMass(part, volume, mass), "tetrahedron");
    check(near(mass.center[0], .25) && near(mass.center[1], .25) && near(mass.center[2], .25),
          "tetra center");
    check(near(mass.inertia[0], .9) && near(mass.inertia[1], .15), "tetra inertia");
    CollisionVolume capsule{};
    part.radius = 1;
    part.halfHeight = 0;
    check(bodyMass(part, capsule, mass), "sphere capsule");
    check(near(mass.inertia[0], 4.8) && near(mass.inertia[4], 4.8) && near(mass.inertia[8], 4.8),
          "sphere inertia");
    part.halfHeight = 1;
    check(bodyMass(part, capsule, mass), "elongated capsule");
    check(near(mass.inertia[0], 14.52) && near(mass.inertia[4], 5.52) &&
              near(mass.inertia[0], mass.inertia[8]),
          "capsule axial symmetry");
    for (std::size_t i = 0; i < volume.hull.size(); i++) {
        const double y = 1 - (2 * i + 1) / 96., r = std::sqrt(1 - y * y), theta = i * 2.399963229728653;
        volume.hull[i] = {r * std::cos(theta), y, r * std::sin(theta)};
    }
    check(buildHull(volume, mesh) && mesh.count == 188, "all 96 vertices retained");
    for (auto &p : volume.hull)
        p[1] = 0;
    check(!buildHull(volume, mesh) && mesh.count == 188, "coplanar rejected");
    const BodyMass saved = mass;
    part.mass = -1;
    check(!bodyMass(part, capsule, mass) && mass.inertia == saved.inertia && mass.center == saved.center &&
              mass.mass == saved.mass,
          "invalid mass preserves output");
    part.mass = 12;
    for (auto &p : volume.hull)
        p = {0, 0, 0};
    const HullMesh savedMesh = mesh;
    check(!buildHull(volume, mesh) && mesh.count == savedMesh.count &&
              mesh.faces[0].a == savedMesh.faces[0].a,
          "degenerate hull rejected unchanged");
    check(!bodyMass(part, volume, mass) && mass.inertia == saved.inertia,
          "degenerate mass rejected unchanged");
    volume.hull[0][0] = std::numeric_limits<double>::quiet_NaN();
    check(!bodyMass(part, volume, mass) && mass.inertia == saved.inertia, "nonfinite rejected unchanged");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
