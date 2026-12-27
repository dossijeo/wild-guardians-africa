#include "page-reader.h"
#include "dispatch.h"
#include "shadow-region.h"
#include <sstream>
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
    {
        DispatchPlan plan;
        std::vector<SelectionBatch<void>> jobs;
        check(!plan.prepare(jobs, 0) && !plan.commandBytes && !plan.outputBytes);
        jobs.push_back({{0, 33}, {0, 8}});
        jobs.push_back({{33, 2}, {8, 257}});
        check(plan.prepare(jobs, 3851) && !plan.commandBytes);
        check(!plan.prepare(jobs, 3852) && plan.commandBytes == 740 && plan.outputBytes == 3112);
        check(jobs[1].draws.first == 33 && jobs[1].draws.count == 4 && jobs[1].firstOutput == 264);
        check(groupsX(jobs[0]) == 2 && groupsX(jobs[1]) == 2);
        check(tiles(256) == 1 && uniforms(View{}, jobs[1]).tiles == 2);
        const auto local = uniforms(View{}, jobs[1], true);
        check(local.draw == (33u | localInstanceFlag) && local.tiles == 2 && local.output == 264);
        check(compactRange(jobs[0], 32).first == 256 && compactRange(jobs[0], 32).count == 8);
        const Range expected[] = {{264, 256}, {520, 1}, {521, 256}, {777, 1}};
        for (uint32_t i = 0; i < 4; ++i) {
            const auto r = compactRange(jobs[1], i);
            check(r.first == expected[i].first && r.count == expected[i].count);
        }
        check(!compactRange(jobs[1], 4).count);
        check(!compactRange(SelectionBatch<void>{{0, 1}, {}, 0, {0, 1}}, 0).count);
        jobs[0].clusters.count = 65536;
        check(plan.prepare(jobs, UINT64_MAX));
        jobs.resize(1);
        jobs[0] = {{0, 1}, {}};
        check(!plan.prepare(jobs, 24) && plan.outputBytes == 4 && groupsX(jobs[0]) == 1);
        jobs[0].instances.count = 65535u * 256u + 1u;
        check(plan.prepare(jobs, UINT64_MAX));
        check(reserveSize(160, 1000) == 200 && reserveSize(160, 180) == 180);
    }
    {
        DispatchPlan capacity, frame;
        std::vector<SelectionBatch<void>> jobs{{{0,3}},{{3,7}},{{10,2}}};
        SelectionBounds bounds{12*sizeof(Meshlet), 1024*32, true};
        const uint32_t commands = (3+7*4+2)*commandSize, ids = 1024*7*4;
        check(!capacity.reservePartition(jobs, 1024, commands+ids, bounds));
        check(capacity.commandBytes == commands && capacity.outputBytes == ids);
        for (uint32_t n=1; n<=1022; ++n) {
            jobs[0].instances = {0,n};
            jobs[1].instances = {n,1023-n};
            jobs[2].instances = {1023,1};
            check(!frame.prepare(jobs, commands+ids, bounds));
            check(frame.commandBytes <= commands && frame.outputBytes <= ids);
        }
        check(capacity.reservePartition(jobs, 1024, commands+ids-1, bounds));
        check(capacity.reservePartition(jobs, 1025, UINT64_MAX, bounds));
    }
    {
        DispatchPlan plan;
        std::vector<SelectionBatch<int>> jobs;
        int buffer = 0;
        check(appendSelectionBatch(jobs, {8, 3}, static_cast<int *>(nullptr), 0) == 0);
        check(appendSelectionBatch(jobs, {12, 6}, &buffer, 2, {5, 259}, .5f) == 1);
        check(jobs[0].clusters.first == 8 && jobs[1].clusters.first == 0 && jobs[1].resident == &buffer);
        SelectionBounds bounds{11*sizeof(Meshlet), 264*32};
        check(!plan.prepare(jobs, 10000, bounds));
        check(commandOffset(jobs[1], 3) == 120 && compactRange(jobs[1], 1).count == 3);
        bounds.requireInstances = true;
        check(plan.prepare(jobs, 10000, bounds));
        bounds.requireInstances = false;
        --bounds.clusterBytes;
        check(plan.prepare(jobs, 10000, bounds));
        ++bounds.clusterBytes;
        --bounds.instanceBytes;
        check(plan.prepare(jobs, 10000, bounds));
        jobs[1].displacement = -1;
        check(plan.prepare(jobs, 10000));
        View v{};
        check(!validSelectionView(v));
        v.eyeScale[3] = 1;
        check(validSelectionView(v));
        v.planes[1][1] = std::numeric_limits<float>::quiet_NaN();
        check(!validSelectionView(v));
    }
    // Orthographic XY with twice the horizontal density. Test both sides of
    // an edit, untouched pixels and casters just outside the image.
    {
        const float matrix[] = {1,0,0,0, 0,.5f,0,0, 0,0,1,0, 0,0,0,1};
        const ShadowProjection light(matrix, 1024);
        const auto old = light.project({-.75f,1,0,.125f});
        const auto moved = light.project({0,-1,0,.125f});
        check(old.left == 62 && old.top == 190 && old.right == 194 && old.bottom == 322);
        check(!old.overlaps(moved));
        ShadowRegion region;
        region.include(old);
        region.include(moved);
        check(region.overlaps(old) && region.overlaps(moved));
        check(region.overlaps(light.project({-.5f,0,-10,.25f})));
        check(!region.overlaps(light.project({.8f,0,1,.1f})));
        check(light.project({2,0,0,.25f}).empty());
        check(light.project({1.01f,0,0,.25f}).right == 1024);
        check(!region.overlaps({region.right, 0, 1024, 1024}));
    }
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
    PageSource source;
    auto &d = source.directory;
    d.pages = h.pages;
    d.records = h.meshlets;
    d.refinement = h.refinement;
    d.validate(uint32_t(h.indices.size()), 2);
    check(d.roots && d.roots < d.pages.size());
    source.vertices = uint32_t(input.vertexCount);
    const std::string packed(reinterpret_cast<const char *>(h.indices.data()), h.indices.size()*4);
    std::istringstream file(packed);
    for (uint32_t count = d.roots; count <= d.pages.size(); ++count) {
        auto payload = source.load(count, file);
        const auto &prefix = d.prefixes[count];
        check(prefix.bytes == payload.records.size()*sizeof(Meshlet)+payload.indices.size());
        check(d.required(prefix.error) <= count);
        uint32_t sent = 0;
        auto emitted = shadowCut(payload.records, 0, [&](Range r) {
            check(r.first + r.count <= prefix.elements);
            sent += r.count;
        });
        check(sent && sent == emitted && sent <= input.indexCount);
        if (count == d.pages.size()) check(sent == input.indexCount);
    }
    std::istringstream truncated(packed.substr(0,packed.size()-1));
    try { source.load(uint32_t(d.pages.size()), truncated); return 1; }
    catch (const std::runtime_error &) {}
    auto bad = d;
    bad.refinement[bad.pages.front().meshlets.first] = 0;
    try { bad.validate(uint32_t(h.indices.size()),2); return 1; }
    catch (const std::invalid_argument &) {}
    const uint32_t last = d.required(0);
    check(last > d.roots);
    std::vector<Demand> demands{{&d,1e8f,d.roots,d.roots},{&d,1e7f,d.roots,d.roots}};
    Residency residency;
    const auto budget = d.prefixes[last].bytes;
    residency.plan(demands,budget);
    check(demands[0].target == last && demands[1].target == d.roots);
    demands[0].current = last;
    demands[0].importance = 0;
    residency.plan(demands,budget);
    check(demands[1].target == last && demands[0].target == d.roots);
    demands[1].current = last;
    demands[1].importance = .1f / d.prefixes[d.roots].error;
    residency.plan(demands,budget);
    check(demands[1].target == last && demands[1].idle == 1);
    for (int i = 0; i < 91; ++i) residency.plan(demands,budget);
    check(demands[1].target == d.roots);
    demands[1].current = d.roots;
    demands[1].importance = 1e7f;
    demands[0].importance = 1e8f;
    residency.plan(demands,budget * 2);
    check(demands[0].target == last && demands[1].target == last);
    residency.plan(demands,budget - 1);
    check(demands[0].target < last &&
          demands[0].size(demands[0].target) + demands[1].size(demands[1].target) < budget);
    demands[0].importance = 1e8f;
    residency.plan(demands,0);
    check(demands[0].target == d.roots && demands[1].target == d.roots);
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
