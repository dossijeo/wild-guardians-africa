#include "body-mass.h"
#include <array>
#include <algorithm>
#include <cmath>
#include <bitset>

namespace wild::physics {
namespace {
Point sub(const Point &a, const Point &b) noexcept { return {a[0] - b[0], a[1] - b[1], a[2] - b[2]}; }
Point cross(const Point &a, const Point &b) noexcept {
    return {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
}
double dot(const Point &a, const Point &b) noexcept { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
double norm(const Point &a) noexcept { return std::hypot(a[0], a[1], a[2]); }
struct Edge {
    std::size_t a, b;
};
} // namespace
static bool tryHull(const CollisionVolume &volume, HullMesh &out, double relativeBand) noexcept {
    if (volume.samples < 8)
        return false;
    const auto &p = volume.hull;
    for (const auto &v : p)
        for (double x : v)
            if (!std::isfinite(x))
                return false;
    // Use a translation-invariant scale for the geometric tolerance.
    Point low = p[0], high = p[0];
    for (const auto &v : p)
        for (int k = 0; k < 3; k++) {
            low[k] = std::min(low[k], v[k]);
            high[k] = std::max(high[k], v[k]);
        }
    const double scale = norm(sub(high, low));
    if (!(scale > 0) || !std::isfinite(scale))
        return false;
    // A broad visibility band can leave a partly visible patch around an edge.
    // Keep near-coplanar Float32 vertices distinct in the double precision hull.
    const double eps = scale * 1e-12;
    if (!(eps > 0) || !std::isfinite(eps))
        return false;
    // If the visibility band split a nearly coplanar patch, retry with a narrower band.
    // Preserve the same support, orientation, degeneracy and manifold checks on every attempt.
    const double visibility = scale * relativeBand;
    std::size_t a = 0, b = 0, c = 0, d = 0;
    double best = 0;
    for (std::size_t i = 1; i < p.size(); i++) {
        const double v = norm(sub(p[i], p[a]));
        if (!std::isfinite(v))
            return false;
        if (v > best) {
            best = v;
            b = i;
        }
    }
    if (best <= eps)
        return false;
    const Point line = sub(p[b], p[a]);
    const double lineLength = norm(line);
    best = 0;
    for (std::size_t i = 0; i < p.size(); i++) {
        const double v = norm(cross(line, sub(p[i], p[a]))) / lineLength;
        if (!std::isfinite(v))
            return false;
        if (v > best) {
            best = v;
            c = i;
        }
    }
    if (best <= eps)
        return false;
    Point plane = cross(sub(p[b], p[a]), sub(p[c], p[a]));
    const double planeLength = norm(plane);
    best = 0;
    if (!(planeLength > 0) || !std::isfinite(planeLength))
        return false;
    for (std::size_t i = 0; i < p.size(); i++) {
        const double v = std::abs(dot(plane, sub(p[i], p[a]))) / planeLength;
        if (!std::isfinite(v))
            return false;
        if (v > best) {
            best = v;
            d = i;
        }
    }
    if (best <= eps)
        return false;
    Point inside{};
    for (int k = 0; k < 3; k++)
        inside[k] = p[a][k] * .25 + p[b][k] * .25 + p[c][k] * .25 + p[d][k] * .25;
    HullMesh mesh{};
    auto addFace = [&](std::size_t x, std::size_t y, std::size_t z) -> bool {
        if (mesh.count >= mesh.faces.size())
            return false;
        Point n = cross(sub(p[y], p[x]), sub(p[z], p[x]));
        const double l = norm(n), side = dot(n, sub(inside, p[x]));
        if (!std::isfinite(l) || !std::isfinite(side) || l <= eps * eps)
            return false;
        if (side > 0)
            std::swap(y, z);
        mesh.faces[mesh.count++] = {x, y, z};
        return true;
    };
    if (!addFace(a, b, c) || !addFace(a, d, b) || !addFace(a, c, d) || !addFace(b, d, c))
        return false;
    for (std::size_t i = 0; i < p.size(); i++) {
        if (i == a || i == b || i == c || i == d)
            continue;
        // Directional support samples can repeat an extreme vertex many times.
        if (visibility < eps && (p[i] == p[b] || p[i] == p[c] || p[i] == p[d] ||
                       std::find(p.begin(), p.begin() + i, p[i]) != p.begin() + i))
            continue;
        std::array<bool, 188> visible{};
        std::size_t visibleCount = 0;
        for (std::size_t f = 0; f < mesh.count; f++) {
            const auto face = mesh.faces[f];
            const Point n = cross(sub(p[face.b], p[face.a]), sub(p[face.c], p[face.a]));
            const double len = norm(n), dist = dot(n, sub(p[i], p[face.a]));
            if (!std::isfinite(len) || !std::isfinite(dist) || !(len > 0))
                return false;
            if (dist > visibility * len) {
                visible[f] = true;
                visibleCount++;
            }
        }
        if (!visibleCount)
            continue;
        std::array<Edge, 564> edges;
        std::size_t ne = 0;
        auto edge = [&](std::size_t x, std::size_t y) -> bool {
            for (std::size_t j = 0; j < ne; j++)
                if (edges[j].a == y && edges[j].b == x) {
                    edges[j] = edges[--ne];
                    return true;
                }
            if (ne == edges.size())
                return false;
            edges[ne++] = {x, y};
            return true;
        };
        for (std::size_t f = 0; f < mesh.count; f++)
            if (visible[f]) {
                const auto v = mesh.faces[f];
                if (!edge(v.a, v.b) || !edge(v.b, v.c) || !edge(v.c, v.a))
                    return false;
            }
        if (ne < 3)
            return false;
        std::size_t kept = 0;
        for (std::size_t f = 0; f < mesh.count; f++)
            if (!visible[f])
                mesh.faces[kept++] = mesh.faces[f];
        mesh.count = kept;
        for (std::size_t j = 0; j < ne; j++)
            if (!addFace(edges[j].a, edges[j].b, i))
                return false;
    }
    if (mesh.count < 4)
        return false;
    // One directed edge per incident face. Check closure without re-scanning the mesh per edge.
    std::array<std::bitset<96>, 96> directed{};
    for (std::size_t f = 0; f < mesh.count; f++) {
        const auto v = mesh.faces[f];
        const Point n = cross(sub(p[v.b], p[v.a]), sub(p[v.c], p[v.a]));
        const double len = norm(n);
        if (!(len > 0) || !std::isfinite(len) || dot(n, sub(inside, p[v.a])) > eps * len)
            return false;
        for (const auto &point : p) {
            const double dist = dot(n, sub(point, p[v.a]));
            // The final supporting plane can move across successive near-coplanar insertions.
            // Bound total drift independently of the face visibility decision.
            if (!std::isfinite(dist) || dist > eps * len * 4)
                return false;
        }
        const Edge ee[3] = {{v.a, v.b}, {v.b, v.c}, {v.c, v.a}};
        for (const auto &e : ee) {
            if (directed[e.a][e.b])
                return false;
            directed[e.a][e.b] = true;
        }
    }
    for (std::size_t i = 0; i < mesh.count; ++i) {
        const auto v = mesh.faces[i];
        if (!directed[v.b][v.a] || !directed[v.c][v.b] || !directed[v.a][v.c])
            return false;
    }
    out = mesh;
    return true;
}
bool buildHull(const CollisionVolume &volume, HullMesh &out) noexcept {
    // The buffalo can expose a nearly coplanar patch when hit during recovery.
    // Reduce only the insertion band. The final support and closure thresholds stay fixed.
    return tryHull(volume, out, 1e-12) || tryHull(volume, out, 1e-14) || tryHull(volume, out, 1e-15);
}
} // namespace wild::physics
