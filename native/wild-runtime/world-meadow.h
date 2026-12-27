#pragma once
#include "world-composition.h"
#include "ground-grid.h"
#include "geometry/view.h"

namespace wild::render {
struct InstanceBatch {
    size_t mesh = 0;
    uint32_t first = 0, count = 0;
};

// Village trails and undergrowth. The camera only culls the prepared cells.
// This never changes placement, terrain heights or simulation navigation.
struct Meadow {
    using V3 = sun::V3;
    struct Bed {
        float x, z;
        std::vector<WorldInstance> plants;
        float y = 0, extent = 0, maxScale = 0;
        void measure() {
            y = plants.front().y;
            float radiusSq = 0;
            for (const auto &p : plants) {
                const V3 d{p.x-x, p.y-y, p.z-z};
                radiusSq = std::max(radiusSq, dot(d, d));
                maxScale = std::max(maxScale, p.scale);
            }
            extent = std::sqrt(radiusSq);
        }
    };
    struct Path {
        float u, v;
    };
    struct Mask {
        float cover, wear, moisture;
    };
    std::vector<Bed> beds[3];
    size_t meshes[3]{};
    float reach[3]{};
    // Resolve every mesh before changing the binding; SDL and WebGPU use
    // the same ground, tuft and verge slots and local reach values.
    template<class Names, class Meshes> bool bind(const Names &byName, const Meshes &source) {
        constexpr const char *names[] = {"ground", "tuft", "verge"};
        size_t selected[3]{}; float radii[3]{};
        for (size_t i=0;i<3;++i) {
            const auto it=byName.find(names[i]);
            if(it==byName.end() || size_t(it->second)>=source.size())return false;
            selected[i]=size_t(it->second);radii[i]=source[selected[i]].reach;
        }
        std::copy_n(selected,3,meshes);std::copy_n(radii,3,reach);return true;
    }
    static constexpr float windMargin = 3.f;
    std::vector<Path> paths;
    struct Clearance {
        float x, z, innerSq, outerSq;
    };
    std::vector<Clearance> nearby;
    float x = 0, z = 0;
    int biome = 0;
    uint32_t seed = 0;
    static float clamp01(float a) { return std::clamp(a, 0.f, 1.f); }
    static float ease(float a, float b, float t) {
        t = clamp01((t - a) / (b - a));
        return t * t * (3 - 2 * t);
    }
    static uint32_t hash(uint32_t s, int i, int j, uint32_t k = 0) {
        auto h = s ^ uint32_t(i) * 0x9e3779b1u ^ uint32_t(j) * 0x85ebca77u ^ k * 0xc2b2ae3du;
        h = (h ^ (h >> 16)) * 0x7feb352du;
        h = (h ^ (h >> 15)) * 0x846ca68bu;
        return h ^ (h >> 16);
    }
    static float noise(float u, float v, uint32_t s) {
        int i = int(std::floor(u)), j = int(std::floor(v));
        auto curve = [](float q) { return q * q * q * (q * (q * 6 - 15) + 10); };
        float a = curve(u - i), b = curve(v - j);
        auto row = [&](int n) { return hash(s, i, n) * (1 - a) + hash(s, i + 1, n) * a; };
        return (row(j) * (1 - b) + row(j + 1) * b) / 4294967296.f;
    }
    // Same three openings, bend, taper and noise frequencies as paintYard.
    void layout(const WorldFrame &f) {
        // A save can focus on the farm instead of the original village.
        const bool anchored = !f.items.empty() && f.items.front().mesh.rfind("unit:", 0) == 0;
        layout(f.seed, f.biome, anchored ? f.villageX : f.x, anchored ? f.villageZ : f.z,
               [&](auto visit) {
                   for (const auto &b : f.items)
                       if (b.mesh.rfind("unit:", 0) == 0) visit(b.x, b.z);
               });
    }
    template<class Buildings>
    void layout(uint32_t worldSeed, int region, float centerX, float centerZ, Buildings buildings) {
        seed = worldSeed;
        biome = region;
        x = centerX;
        z = centerZ;
        paths.clear();
        std::vector<float> angles;
        buildings([&](float bx, float bz) {
            const float distance = std::hypot(bx - x, bz - z);
            if (distance > 2 && distance < 30)
                angles.push_back(std::atan2(bz - z, bx - x));
        });
        std::sort(angles.begin(), angles.end());
        std::vector<std::pair<float, float>> gaps;
        for (size_t i = 0; i < angles.size(); ++i) {
            float next = i + 1 < angles.size() ? angles[i + 1] : angles.front() + 6.2831853f;
            gaps.emplace_back(next - angles[i], (next + angles[i]) * .5f);
        }
        std::sort(gaps.rbegin(), gaps.rend());
        if (biome != 4)
            for (size_t i = 0; i < std::min<size_t>(3, gaps.size()); ++i)
                paths.push_back({std::cos(gaps[i].second), std::sin(gaps[i].second)});
    }
    Mask sample(const WorldChunk &c, float u, float v) const {
        float mx = std::clamp(u / 1.5f + 1, 0.f, 33.999f), mz = std::clamp(v / 1.5f + 1, 0.f, 33.999f);
        int i = int(mx), j = int(mz);
        mx -= i;
        mz -= j;
        auto get = [&](int k) {
            const auto *a = c.mask.data() + 4 * (35 * j + i) + k;
            return ((a[0] * (1 - mx) + a[4] * mx) * (1 - mz) + (a[140] * (1 - mx) + a[144] * mx) * mz) / 255;
        };
        Mask m{get(0), get(3), get(2)};
        float px = c.cx * 48 - 24 + u, pz = c.cz * 48 - 24 + v, dx = px - x, dz = pz - z;
        float r = std::sqrt(dx * dx + dz * dz);
        if (r >= 39 || biome == 4 || paths.empty())
            return m;
        float lo = noise(px * .14f, pz * .14f, seed ^ 179), mid = noise(px * .43f, pz * .43f, seed ^ 503);
        float fine = noise(px * 1.14f, pz * 1.14f, seed ^ 772),
              edge = (mid - .5f) * 1.3f + (fine - .5f) * .81f;
        float wear = 1 - ease(5.5f, 10, r + edge + (lo - .5f) * 3);
        for (auto p : paths) {
            float along = dx * p.u + dz * p.v;
            if (along < 3)
                continue;
            float bend = std::sin(along * .33f + p.u * 5) * .96f + std::sin(along * .12f) * 1.55f;
            float w = 1.55f - .58f * ease(9, 32, along);
            float sideways = std::abs(dx * p.v - dz * p.u + bend + (lo - .5f) * 1.2f);
            wear = std::max(wear, (1 - ease(w * .45f, w + 1.15f, sideways + edge * .54f)) *
                                      (1 - ease(23, 39, along)));
        }
        float blend = 1 - ease(28, 39, r + (lo - .5f) * 3);
        m.cover += (lo * .46f + mid * .37f + fine * .17f - m.cover) * blend;
        m.wear += (wear * (.88f + fine * .12f) - m.wear) * blend;
        return m;
    }
    void gather(std::vector<WorldInstance> &out, std::vector<InstanceBatch> &batches,
                const std::vector<WorldItem> &objects, V3 eye, V3 forward, float seconds,
                const wild::geometry::View &view) {
        for (int k = 0; k < 3; k++) {
            uint32_t base = uint32_t(out.size());
            for (auto &cell : beds[k]) {
                float dx = cell.x - eye.x, dz = cell.z - eye.z;
                // Cover and distance fading only shrink plants. Include the same
                // displacement allowance as the GPU, plus a small rounding margin.
                const float bound = cell.extent + cell.maxScale * reach[k] + windMargin + .01f;
                if (dx * dx + dz * dz > 54 * 54 || !view.intersects({cell.x, cell.y, cell.z, bound}))
                    continue;
                nearby.clear();
                for (const auto &object : objects) {
                    float ox = object.x - cell.x, oz = object.z - cell.z;
                    const float inner = object.radius + .22f;
                    constexpr float cellReach = 6.f, verge = 1.35f;
                    const float limit = cellReach + inner + verge;
                    if (ox * ox + oz * oz >= limit * limit)
                        continue;
                    // A low verge around cultivated ground keeps tools and seedlings visible.
                    const float outer = inner + (object.mesh.rfind("crop:", 0) == 0 ? verge : 0.f);
                    if (ox * ox + oz * oz < (cellReach + outer) * (cellReach + outer))
                        nearby.push_back({object.x, object.z, inner * inner, outer * outer});
                }
                for (auto plant : cell.plants) {
                    V3 d = {plant.x - eye.x, plant.y - eye.y, plant.z - eye.z};
                    float depth = dot(d, forward);
                    if (depth < 0 || d.x * d.x + d.z * d.z >= 48 * 48)
                        continue;
                    float cover = 1.f;
                    for (const auto &o : nearby) {
                        const float ox = o.x - plant.x, oz = o.z - plant.z;
                        const float distSq = ox * ox + oz * oz;
                        if (distSq < o.innerSq) {
                            cover = 0;
                            break;
                        }
                        if (distSq < o.outerSq)
                            cover = std::min(cover, .25f + .75f * ease(o.innerSq, o.outerSq, distSq));
                    }
                    if (!cover)
                        continue;
                    plant.scale *= cover * (1 - ease(36, 48, std::sqrt(d.x * d.x + d.z * d.z)));
                    plant.radius = seconds;
                    out.push_back(plant);
                }
            }
            if (out.size() > base)
                batches.push_back({meshes[k], base, uint32_t(out.size() - base)});
        }
    }
    static constexpr size_t maskBytes = 35 * 35 * 4;
    void add(const WorldChunk &c, GroundVertex *ground) {
        if (c.mask.size() != maskBytes)
            return;
        for (int j = 0; j <= 48; j++)
            for (int i = 0; i <= 48; i++) {
                auto &g = ground[j * 49 + i];
                auto m = sample(c, float(i), float(j));
                g.wear = m.wear;
                g.cover = m.cover;
            }
        // Exclude the water triangles at quarter-cell resolution, even where
        // the heightfield alone would be ambiguous at the shoreline.
        constexpr int N = 96;
        bool wet[N * N]{};
        int ox = c.cx * 48 - 24, oz = c.cz * 48 - 24;
        for (size_t i = 0; i + 8 < c.water.size(); i += 9) {
            const float *a = c.water.data() + i;
            auto edge = [&](int p, int q, float u, float v) {
                return (u - a[p]) * (a[q + 2] - a[p + 2]) - (v - a[p + 2]) * (a[q] - a[p]);
            };
            int left = std::clamp(int(2 * (std::min({a[0], a[3], a[6]}) - ox)), 0, N - 1);
            int top = std::clamp(int(2 * (std::min({a[2], a[5], a[8]}) - oz)), 0, N - 1);
            int right = std::clamp(int(2 * (std::max({a[0], a[3], a[6]}) - ox)), 0, N - 1);
            int bottom = std::clamp(int(2 * (std::max({a[2], a[5], a[8]}) - oz)), 0, N - 1);
            for (int j = top; j <= bottom; j++)
                for (int k = left; k <= right; k++) {
                    float u = ox + .5f * k + .25f, v = oz + .5f * j + .25f;
                    float l = edge(0, 3, u, v), r = edge(3, 6, u, v), t = edge(6, 0, u, v);
                    if (std::min({l, r, t}) >= 0 || std::max({l, r, t}) <= 0)
                        wet[j * N + k] = true;
                }
        }
        constexpr float density[] = {.87f, .67f, .38f, .125f, .185f, .042f};
        constexpr int accent[] = {12, 15, 20, 36, 44, 60};
        for (int ty = 0; ty < 6; ty++)
            for (int tx = 0; tx < 6; tx++) {
                float cx = ox + tx * 8 + 4.f, cz = oz + ty * 8 + 4.f;
                Bed tile[3] = {{cx, cz, {}}, {cx, cz, {}}, {cx, cz, {}}};
                for (int layer = 0; layer <= 1; layer++) {
                    if (layer == 0 && biome != 0 && biome != 1 && biome != 4)
                        continue;
                    if (layer == 1 && std::hypot(cx - x, cz - z) > 45)
                        continue;
                    float step = layer ? .6f : .4f;
                    float x0 = cx - 4, z0 = cz - 4;
                    for (int ix = int(std::ceil(x0 / step)); ix < (x0 + 8) / step - 1e-4f; ++ix)
                        for (int iz = int(std::ceil(z0 / step)); iz < (z0 + 8) / step - 1e-4f; ++iz) {
                            auto bits = hash(seed, ix, iz, layer ? 779 : 8371);
                            float px =
                                (ix + .5f + ((bits & 255) / 255.f - .5f) * (layer ? .84f : .25f)) * step;
                            float pz =
                                (iz + .5f + (((bits >> 8) & 255) / 255.f - .5f) * (layer ? .84f : .25f)) *
                                step;
                            float u = px - ox, v = pz - oz;
                            if (u < 0 || u >= 48 || v < 0 || v >= 48 || wet[int(v * 2) * N + int(u * 2)])
                                continue;
                            int i = int(u), j = int(v), k = 49 * j + i;
                            float a = c.heights[k], b = c.heights[k + 1], d = c.heights[k + 49],
                                  e = c.heights[k + 50];
                            float du = u - i, dv = v - j;
                            bool first = du + dv <= 1;
                            float sx = first ? b - a : e - d, sz = first ? d - a : e - b;
                            if (sx * sx + sz * sz > .42f * .42f)
                                continue;
                            float y = first ? a + du * sx + dv * sz : e - (1 - du) * sx - (1 - dv) * sz;
                            auto m = sample(c, u, v);
                            float scatter = ((bits >> 16) & 255) / 255.f;
                            float scale = .8f + .32f * scatter, angle = bits * (6.2831853f / 4294967296.f);
                            int kind = 0;
                            if (layer) {
                                float lush = clamp01((m.cover - .28f) * 3.25f);
                                if (m.wear > .369f ||
                                    (bits >> 24) > 255 * lush * density[biome] *
                                                       (1 - ease(28, 39, std::hypot(px - x, pz - z))))
                                    continue;
                                auto extra = hash(seed, ix, iz, 784);
                                kind = (extra & 255) < uint32_t(accent[biome]) ? 2 : 1;
                                scale = (.39f + .74f * scatter + .34f * lush) * (1 - m.wear * 1.1f);
                                angle = (extra >> 16) * .000095874f;
                            } else {
                                if (m.cover < (biome == 1 ? .20f : .10f) ||
                                    (biome == 1 && m.moisture < .20f) || m.wear > .25f)
                                    continue;
                                scale *= std::clamp((m.cover - .08f) / .18f, .7f, 1.f);
                            }
                            tile[kind].plants.push_back(
                                {px, y + .006f, pz, scale, angle, .45f, 1, float(kind + 1)});
                        }
                }
                for (int k = 0; k < 3; k++)
                    if (!tile[k].plants.empty()) {
                        tile[k].measure();
                        beds[k].push_back(std::move(tile[k]));
                    }
            }
    }
};
} // namespace wild::render
