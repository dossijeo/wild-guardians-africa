#include "collider-shape.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>
#include <vector>

int main() {
    using namespace wild::physics;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-10; };
    ColliderShape fit{};
    double scratch[512]{};
    Point repeated[8];
    for (auto &p : repeated)
        p = {2, 3, -4};
    check(fitCollider(repeated, 7, scratch, 512, fit) && fit.samples == 0, "seven samples empty");
    check(fitCollider(repeated, 8, scratch, 512, fit) && fit.samples == 8, "eight samples fitted");
    check(near(fit.offset[0], 2) && near(fit.offset[1], 3) && near(fit.offset[2], -4), "equal point medians");
    check(near(fit.radius, .05) && near(fit.halfHeight, .005), "minimum radius and height");
    for (auto i : fit.hull)
        check(i == 0, "tie chooses first vertex");
    for (const std::size_t n :
         {std::size_t(8), std::size_t(127), std::size_t(128), std::size_t(129), std::size_t(257)}) {
        std::vector<Point> points(n);
        for (std::size_t i = 0; i < n; i++)
            points[i] = {double(int(i % 17) - 8), double(int((i * 7) % 23) - 11),
                         double(int((i * 11) % 19) - 9)};
        if (n > 8)
            points[n - 1] = points[0];
        Hull hull{};
        check(selectHull(points.data(), n, hull), "select hull");
        for (std::size_t k = 0; k < 96; k++) {
            const double dy = 1 - 2 * (double(k) + .5) / 96, r = std::sqrt(1 - dy * dy),
                         theta = k * 2.399963229728653;
            const double dx = std::cos(theta) * r, dz = std::sin(theta) * r;
            double best = -std::numeric_limits<double>::infinity();
            std::size_t winner = 0;
            for (std::size_t i = 0; i < n; i++) {
                const double dot = points[i][0] * dx + points[i][1] * dy + points[i][2] * dz;
                if (dot > best) {
                    best = dot;
                    winner = i;
                }
            }
            check(hull[k] == winner, "hull agrees with brute force and tie order");
        }
        check(fitCollider(points.data(), n, scratch, 512, fit) && fit.samples == n, "fit group");
        check(fit.hull == hull, "fit selection matches direct selection");
    }
    Hull sentinel;
    sentinel.fill(777);
    auto oldHull = sentinel;
    check(!selectHull(repeated, 7, sentinel) && sentinel == oldHull, "short hull rejection preserves output");
    const auto saved = fit;
    check(!fitCollider(repeated, 8, scratch, 7, fit), "short scratch rejected");
    check(fit.samples == saved.samples && fit.hull == saved.hull && fit.offset == saved.offset &&
              fit.radius == saved.radius,
          "short scratch preserves output");
    repeated[3][1] = std::numeric_limits<double>::quiet_NaN();
    check(!selectHull(repeated, 8, sentinel) && sentinel == oldHull, "nonfinite hull preserves output");
    check(!fitCollider(repeated, 8, scratch, 512, fit), "nonfinite fit rejected");
    check(fit.samples == saved.samples && fit.hull == saved.hull && fit.offset == saved.offset &&
              fit.radius == saved.radius,
          "nonfinite fit preserves output");
    check(!fitCollider(nullptr, 8, scratch, 512, fit), "missing points rejected");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
