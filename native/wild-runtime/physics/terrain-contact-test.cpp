#include "terrain-contact.h"
#include "box-support-check.h"
#include "box-filter-check.h"
#include "box-step-check.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    int failures = checkBoxSupport() + checkBoxStep() + checkBoxFilter();
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    std::array<float, 49 * 49> center{}, negative{};
    negative.fill(2);
    center[25 * 49 + 25] = 4;
    TerrainTile tiles[] = {{0, 0, center.data(), center.size()}, {-1, 0, negative.data(), negative.size()}};
    TerrainView view{tiles, 2};
    GroundPlane p{};
    auto height = [](const GroundPlane &g, double x, double z) {
        return (g.height - g.normal[0] * x - g.normal[2] * z) / g.normal[1];
    };
    check(terrainPlane(view, .25, .25, p) && near(height(p, .25, .25), 0), "first cell triangle");
    check(terrainPlane(view, .75, .75, p) && near(height(p, .75, .75), 2), "second cell triangle");
    check(p.normal[1] > 0 && near(std::hypot(p.normal[0], std::hypot(p.normal[1], p.normal[2])), 1),
          "unit upward normal");
    check(terrainPlane(view, -24, 0, p) && near(height(p, -24, 0), 0), "tile shared boundary");
    check(terrainPlane(view, -24.25, 0, p) && near(height(p, -24.25, 0), 2), "negative tile");
    GroundPlane saved = p;
    check(!terrainPlane(view, std::numeric_limits<double>::max(), 0, p), "oversized tile rejected");
    center[25 * 49 + 25] = std::numeric_limits<float>::quiet_NaN();
    check(!terrainPlane(view, .75, .75, p) && p.height == saved.height, "bad elevation rejected");
    center[25 * 49 + 25] = 4;
    check(!terrainPlane(view, 100, 100, p) && p.normal == saved.normal && p.height == saved.height,
          "missing tile preserves output");
    check(!terrainPlane(view, std::numeric_limits<double>::quiet_NaN(), 0, p) && p.normal == saved.normal,
          "nonfinite position preserves output");
    RigidBody body{};
    body.pose.orientation = {0, 0, 0, 1};
    body.pose.center = {.75, 4, .75};
    body.inverseMass = 1;
    body.inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
    PartSetup part{};
    part.body = body.pose;
    part.radius = .4;
    part.halfHeight = 0;
    part.mass = 1;
    CollisionVolume volume{};
    Point support{};
    double gap = 0;
    check(terrainSupport(view, body, part, volume, p, support, gap), "support on slope");
    check(std::isfinite(gap) && p.normal[1] > 0 && std::isfinite(support[0]), "finite slope support");
    const auto oldSupport = support;
    const double oldGap = gap;
    saved = p;
    body.pose.center[0] = 100;
    check(!terrainSupport(view, body, part, volume, p, support, gap), "support missing tile rejected");
    check(support == oldSupport && gap == oldGap && p.normal == saved.normal && p.height == saved.height,
          "support failure unchanged");
    // A single hull crosses a tile edge and returns to the first tile.
    body.pose.center = {-24, 4, 0};
    CollisionVolume hull{};
    hull.samples = 8;
    hull.hull[0] = {-.25, 0, 0};
    hull.hull[1] = {.25, -1, 0};
    hull.hull.back() = {-.125, -.5, 0};
    check(terrainSupport(view, body, part, hull, p, support, gap) && near(gap, 1.5) &&
              near(support[0], -24.125),
          "deepest vertex across tile boundaries");
    const auto selected = support;
    hull.hull[20][0] = 200;
    check(!terrainSupport(view, body, part, hull, p, support, gap) && support == selected && near(gap, 1.5),
          "partial terrain coverage cannot publish a support");
    center.fill(0);
    Bodies bodies{};
    FittedLaunch launch{};
    for (int i = 0; i < 14; i++) {
        auto &b = bodies[i];
        b.pose.orientation = {0, 0, 0, 1};
        b.pose.center = {0, 1. + GroundPlane{}.skin + 3 * i, 0};
        b.inverseMass = 1;
        b.inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
        auto &partOut = launch.launch.parts[i];
        partOut.body = b.pose;
        partOut.radius = 1;
        partOut.halfHeight = 0;
        partOut.mass = 1;
        if (i) {
            auto &h = launch.launch.hinges[i - 1];
            h.parent = i - 1;
            h.a1 = {0, 1.5, 0};
            h.a2 = {0, -1.5, 0};
            h.f1 = h.f2 = {0, 0, 0, 1};
            h.low = -.5;
            h.high = .5;
        }
    }
    check(terrainStep(bodies, launch, view, Point{0, -9.81, 0}), "terrain step");
    check(bodies[13].linear[1] < 0, "gravity affects upper body");
    const auto before = bodies;
    TerrainView missing{};
    check(!terrainStep(bodies, launch, missing, Point{0, -9.81, 0}), "missing terrain rejected");
    check(bodies[0].pose.center == before[0].pose.center && bodies[13].linear == before[13].linear,
          "failure preserves all state");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
