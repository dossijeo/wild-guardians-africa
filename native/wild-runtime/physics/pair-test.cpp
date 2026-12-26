#include "pair-impulse.h"
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
using namespace wild::physics;
static void check(bool ok, const char *text) {
    if (!ok)
        throw std::runtime_error(text);
}
static bool near(double a, double b, double e = 1e-8) { return std::abs(a - b) < e; }
static RigidBody body(double x) {
    RigidBody b{};
    b.pose.center = {x, 0, 0};
    b.pose.orientation = {0, 0, 0, 1};
    b.inverseMass = 1;
    b.inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
    return b;
}
int main() {
    try {
        PartSetup part{};
        part.radius = .5;
        part.halfHeight = 1;
        part.mass = 1;
        CollisionVolume volume{};
        auto a = body(0), b = body(3);
        PairShape sa{}, sb{};
        PairContact c{}, reversed{};
        check(pairShape(a, part, volume, sa) && pairShape(b, part, volume, sb), "shape creation");
        check(sa.lo[0] < sa.hi[0] && sa.lo[1] < sa.hi[1], "invalid bounds");
        check(sa.hi[0] < sb.lo[0] && !pairOverlap(sa, sb, c), "separated AABBs");
        b = body(.75);
        check(pairShape(b, part, volume, sb) && pairOverlap(sa, sb, c), "overlap missing");
        check(c.depth > 0 && near(std::hypot(c.normal[0], std::hypot(c.normal[1], c.normal[2])), 1),
              "contact normal");
        check(c.normal[0] > 0 && pairOverlap(sb, sa, reversed), "reverse contact");
        for (int k = 0; k < 3; k++)
            check(near(c.normal[k], -reversed.normal[k], 1e-6), "normal symmetry");
        check(near(c.depth, reversed.depth, 1e-6), "depth symmetry");
        a.linear = {1, 0, 0};
        b.linear = {-1, 0, 0};
        const double momentum = a.linear[0] + b.linear[0];
        check(applyPairImpulse(a, b, c), "impulse rejected");
        check(near(a.linear[0] + b.linear[0], momentum, 1e-6), "momentum lost");
        check(b.linear[0] - a.linear[0] > -2, "impulse did not oppose collision");
        a = body(0);
        b = body(.75);
        a.linear = {-1, 0, 0};
        b.linear = {1, 0, 0};
        check(applyPairImpulse(a, b, c), "separating contact rejected");
        check(b.linear[0] - a.linear[0] >= 2 - 1e-8, "separating velocity decreased");
        b = body(0);
        check(pairShape(b, part, volume, sb) && pairOverlap(sa, sb, c), "coincident contact");
        check(std::isfinite(c.depth) && c.depth > 0 &&
                  near(std::hypot(c.normal[0], std::hypot(c.normal[1], c.normal[2])), 1),
              "degenerate normal");
        b = body(0);
        const double q = std::sqrt(.5);
        b.pose.orientation = {0, 0, q, q};
        check(pairShape(b, part, volume, sb), "rotated shape");
        check(sb.hi[0] - sb.lo[0] > sb.hi[1] - sb.lo[1], "rotation ignored");
        // Volume samples count the original input, not the 96 point support hull.
        volume.samples = 400;
        volume.radius = .25;
        volume.offset = {0, 1, 0};
        check(pairShape(b, part, volume, sb) && near(sb.lo[0], -1.25) && near(sb.hi[0], -.75),
              "offset fitted capsule");
        volume = {};
        part.radius = -1;
        check(!pairShape(a, part, volume, sa), "negative radius accepted");
        a = body(0);
        b = body(1);
        c.point = {0, 0, 0};
        c.normal = {std::numeric_limits<double>::quiet_NaN(), 0, 0};
        c.depth = 1;
        const auto oldA = a.linear, oldB = b.linear;
        check(!applyPairImpulse(a, b, c), "invalid contact accepted");
        check(a.linear == oldA && b.linear == oldB, "invalid contact mutated velocity");
        std::cout << "PASS pair collision checks\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
