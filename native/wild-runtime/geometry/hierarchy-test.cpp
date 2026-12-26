#include "hierarchy.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>
#include <stdexcept>
using namespace wild::geometry;

static void check(bool pass) {
    if (!pass) throw std::runtime_error("Virtual geometry invariant failed");
}

int main() {
    std::vector<float> positions;
    std::vector<uint32_t> indices;
    for (unsigned y = 0; y <= 64; ++y)
        for (unsigned x = 0; x <= 64; ++x) {
            positions.insert(positions.end(), {float(x), std::sin(.4f * x) * std::cos(.4f * y), float(y)});
            unsigned i = y * 65 + x;
            if (x && y)
                indices.insert(indices.end(), {i-66,i-1,i-65, i-65,i-1,i});
        }
    Source input{positions.data(), positions.size()/3, 12, indices.data(), indices.size()};
    const auto h = build(input);
    check(h.indices.size() > indices.size() && h.pages.size() > 2);
    check(h.residentPages(UINT64_MAX) == h.pages.size());
    uint64_t bytes = 0;
    std::vector<Meshlet> records;
    std::vector<uint32_t> elements;
    for (const auto &p : h.pages) {
        bytes += p.meshlets.count * sizeof(Meshlet) + p.indices.count * 4;
        if (p.pinned) continue;
        check(h.residentPages(bytes-1) + 1 == h.residentPages(bytes));
        h.pack(bytes-1, records, elements);
        size_t active = 0;
        for (const auto &m : records) {
            check(m.firstIndex + m.indexCount <= elements.size());
            if (m.error == 0 && m.parentError > 0) active += m.indexCount;
        }
        check(active && active <= indices.size());
    }
    try { h.residentPages(0); return 1; } catch (const std::length_error &) {}
    // Leaf triangles may be reordered or cyclically rotated, never flipped.
    auto triangles = [](const std::vector<uint32_t> &src, size_t count) {
        std::vector<std::array<uint32_t,3>> result;
        for (size_t i = 0; i < count; i += 3) {
            std::array<uint32_t,3> t{src.at(i),src.at(i+1),src.at(i+2)};
            std::rotate(t.begin(),std::min_element(t.begin(),t.end()),t.end());
            result.push_back(t);
        }
        std::sort(result.begin(),result.end());
        return result;
    };
    check(triangles(indices,indices.size()) == triangles(h.indices,indices.size()));
    for (const auto &m : h.meshlets) {
        check(m.indexCount && m.indexCount <= 384 && m.indexCount % 3 == 0 && m.error <= m.parentError);
        for (uint32_t j = 0; j < m.indexCount; ++j) {
            size_t k = h.indices.at(m.firstIndex+j)*3;
            float x = positions.at(k)-m.bounds.x, y = positions.at(k+1)-m.bounds.y, z = positions.at(k+2)-m.bounds.z;
            check(std::sqrt(x*x+y*y+z*z) <= m.bounds.radius+.001f);
        }
    }
    size_t previous = indices.size();
    for (float distance : {1.f, 10.f, 100.f, 1000.f, 10000.f}) {
        size_t count = 0;
        auto projected = [&](Sphere s, float error) {
            float x = s.x-32, z = s.z-32, y = s.y-distance;
            return error * 900.f / std::max(.1f, std::sqrt(x*x+y*y+z*z)-s.radius);
        };
        for (const auto &m : h.meshlets)
            if (projected(m.refined,m.error) <= 1 && projected(m.parent,m.parentError) > 1)
                count += m.indexCount;
        std::printf("distance %.0f triangles %zu\n", distance, count/3);
        check(count && count <= previous);
        previous = count;
    }
    check(previous < indices.size()/2);
    indices[0] = UINT32_MAX;
    try { build(input); return 1; } catch (const std::invalid_argument &) {}
    indices[0] = 0;
    positions[0] = std::numeric_limits<float>::quiet_NaN();
    try { build(input); return 1; } catch (const std::invalid_argument &) {}
}
