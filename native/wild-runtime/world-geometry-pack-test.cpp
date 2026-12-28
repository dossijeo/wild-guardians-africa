#include "world-geometry-pack.h"
#include <sstream>
#include <limits>
#include <string>

#include "world-sector-plan.h"

#include "world-visible-plan.h"

static void checkTerrainRunsContract() {
    using namespace wild;
    using namespace wild::render;
    using Sector = ResidentGround::Sector;
    struct Run { size_t first, end; };
    auto check = [](bool ok) {
        if (!ok) throw std::runtime_error("terrain runs contract");
    };
    const std::vector<Sector> sectors{
        {{-2,0,0,1},{0,1}}, {{0,0,0,0},{1,2}}, {{1,0,0,1},{3,3}}, {{1.1f,0,0,1},{6,4}},
        {{2,0,0,0},{10,5}}, {{-1,0,0,0},{15,6}}, {{-2,0,0,0},{21,7}}};
    geometry::View view{};
    auto expect = [&](const std::vector<Sector> &input, const std::vector<Run> &expected,
                      const std::vector<geometry::Range> &spans) {
        size_t run = 0, span = 0;
        visibleTerrainRuns(view, input, [&](size_t first, size_t end) {
            const auto &r = expected.at(run++);
            check(r.first == first && r.end == end);
        });
        uint32_t cursor = 0;
        const auto count = ResidentGround::select(view, input, [&](auto clusters, auto draws) {
            const auto &r = spans.at(span++);
            check(clusters.first == r.first && clusters.count == r.count);
            check(draws.first == cursor && draws.count == r.count);
            cursor += r.count;
        });
        check(count == cursor && run == expected.size() && span == spans.size());

        // The streamed layout has separate bindings. Its page requests must
        // cover exactly the same sectors, in the same order, as resident draws.
        struct Stream {
            std::vector<size_t> ids;
            void want(size_t id, float) { ids.push_back(id); }
            void update(uint64_t) {}
            uint32_t pages(size_t) const { return 0; }
        } stream;
        std::vector<geometry_plan::Sector> streamed(input.size());
        for (size_t i = 0; i < input.size(); ++i) streamed[i].bounds = input[i].bounds;
        std::vector<size_t> ids{input.size()}, target;
        for (const auto &range : expected)
            for (size_t i = range.first; i < range.end; ++i) target.push_back(i);
        check(!geometry_plan::requestPages(view, {}, {}, streamed, {}, {}, 0, ids, stream, selectionBudget));
        check(ids == target && stream.ids == target);
    };
    expect({}, {}, {});
    expect(sectors, {{0,7}}, {{0,28}});
    view.planes[0][0] = -1; // x=1, radius=1 is tangent.
    expect(sectors, {{0,3},{5,7}}, {{0,6},{15,13}});
    view.planes[0][0] = 1;
    expect(sectors, {{1,5}}, {{1,14}});
    view.planes[0][0] = -1;
    expect(sectors, {{0,3},{5,7}}, {{0,6},{15,13}});
    view.planes[0][3] = -100;
    expect(sectors, {}, {});
    view.planes[0][3] = 0;
    expect({sectors[0],sectors[3],sectors[2],sectors[4],sectors[5]},
           {{0,1},{2,3},{4,5}}, {{0,1},{3,3},{15,6}});
}

static void checkSunPlanContract() {
    using namespace wild;
    using namespace wild::render;
    using namespace wild::render::geometry_plan;
    auto check = [](bool ok) {
        if (!ok)
            throw std::runtime_error("solar plan contract");
    };
    struct Pages {
        uint32_t pages(size_t) const { return 1; }
    } pages;
    std::vector<Mesh> meshes(3);
    meshes[0].name = "unit:home";
    meshes[1].name = "prop:rock";
    meshes[2].name = "crop:maiz:1";
    for (auto &m : meshes) {
        m.reach = .04f;
        m.base = 1;
        auto &d = m.source.directory;
        geometry::Meshlet cluster{};
        cluster.bounds = {0, 0, 0, .04f};
        cluster.refined = cluster.bounds;
        cluster.parent = cluster.bounds;
        cluster.error = 0;
        cluster.parentError = std::numeric_limits<float>::max();
        cluster.firstIndex = 0;
        cluster.indexCount = 3;
        d.records.push_back(cluster);
        d.refinement.push_back(UINT32_MAX);
        d.pages.push_back({{0, 1}, {0, 3}, true});
        d.validate(3, 2);
    }
    meshes[1].fixed = 1;
    Groups groups(3);
    groups[0].push_back({-.5f, 0, 0, 1, 0, 1, 1, 0});
    groups[1].push_back({-.48f, 0, -100, 1, 0, 1, 1, 0}); // behind a +Z-facing camera
    groups[2].push_back({-.5f, 0, 0, 1, 0, 1, 1, 0});
    sun::Matrix sun{};
    sun.x[0] = sun.x[5] = sun.x[10] = sun.x[15] = 1;
    geometry::ShadowProjection projection(sun.x, shadowResolution);
    auto footprint = [&](const Instance &v) {
        return projection.project({v.x, v.y, v.z, v.stretch() * .04f});
    };
    geometry::ShadowRegion pending{};
    prepareSun(true, sun, meshes, groups, pages, pending);
    check(pending.empty() && meshes[0].previousCasters.size() == 1 && meshes[1].footprints.size() == 1);
    check(meshes[0].sunRanges.size() == 1 && meshes[0].sunRanges[0].first == 0 &&
          meshes[0].sunRanges[0].count == 3);
    check(meshes[2].previousCasters.empty() && meshes[2].sunRanges.empty());
    prepareSun(false, sun, meshes, groups, pages, pending);
    check(pending.empty());
    const auto old = groups[0][0];
    groups[0][0].x = .5f;
    const auto moved = groups[0][0];
    prepareSun(false, sun, meshes, groups, pages, pending);
    check(pending.overlaps(footprint(old)) && pending.overlaps(footprint(moved)));
    std::vector<Instance> selected;
    std::vector<Batch> draws;
    casters(meshes, groups, ShadowPass(pending), selected, draws);
    check(selected.size() == 2 && draws.size() == 2 && draws[0].mesh == 0 && draws[1].mesh == 1);
    std::vector<uint32_t> ids{9};
    for (const auto &d : draws) {
        auto id = [&](size_t j) { return uint32_t(50 * d.mesh + j); };
        const auto rows = meshes[d.mesh].append(groups[d.mesh].size(), ShadowPass(pending), ids, id);
        check(rows.first == d.first + 1 && rows.count == d.count);
        for (uint32_t j = 0; j < rows.count; ++j)
            check(groups[d.mesh][ids[rows.first+j] - id(0)].z == selected[d.first+j].z);
    }
    check(ids.size() == 3 && ids[0] == 9 && ids[1] == 0 && ids[2] == 50);
    const auto empty = meshes[0].append(1, ShadowPass({}), ids, [](size_t) { return 7u; });
    check(empty.first == 3 && empty.count == 0 && ids.size() == 3);
    check(selected[1].z == -100); // no camera is supplied to the shadow selection
    groups[0].clear();
    pending = {};
    prepareSun(false, sun, meshes, groups, pages, pending);
    check(!pending.empty() && pending.overlaps(footprint(moved)) && meshes[0].previousCasters.empty());
    selected.clear();
    draws.clear();
    casters(meshes, groups, ShadowPass(pending), selected, draws);
    for (const auto &d : draws)
        check(d.mesh != 0 && d.mesh != 2);
    pending = {};
    prepareSun(false, sun, meshes, groups, pages, pending);
    check(pending.empty());
    groups[2][0].x = .75f;
    prepareSun(false, sun, meshes, groups, pages, pending);
    check(pending.empty());
    selected.clear();
    draws.clear();
    casters(meshes, groups, ShadowPass(fullShadow), selected, draws);
    check(selected.size() == 1 && draws.size() == 1 && draws[0].mesh == 1 && selected[0].z == -100);
}

static void checkVisiblePlanContract() {
    using namespace wild;
    using namespace wild::render;
    auto check = [](bool ok) {
        if (!ok)
            throw std::runtime_error("visible plan contract");
    };
    struct Mesh {
        std::string name;
    };
    struct Actor {
        float x = 0, y = 0, z = 0, scale = 1;
    };
    std::vector<Mesh> meshes{{"tree"}, {"crop:maiz"}, {"house"}};
    using I = WorldInstance;
    std::vector<std::vector<I>> groups{{{0, 0, -.5f, 1, 0, 0, 1, .25f},
                                        {0, 0, -.501f, 1, 0, 0, 1, .25f},
                                        {0, 0, 225.5f, 1, 0, 0, 1, .25f},
                                        {0, 0, 225.6f, 1, 0, 0, 1, .25f},
                                        {1, 0, 1, 1, 0, 0, 1, .25f}},
                                       {{0, 0, 0, 1, 0, 0, 1, 0}, {20, 0, 0, 1, 0, 0, 1, 0}},
                                       {{-2, 0, 1, 1, 0, 0, 1, 0}}};
    std::vector<WorldItem> items;
    std::vector<Actor> actors{{0, 0, 4, 1}, {0, 0, 2, 1}, {0, 0, -10, 1}};
    Meadow meadow;
    WorldScene scene{};
    scene.viewForward[2] = 1;
    geometry::View view{};
    std::vector<I> visible;
    std::vector<InstanceBatch> batches;
    std::vector<size_t> actorOrder;
    auto contact = [](const Actor &a, I &disk) {
        disk = {a.x, a.y, a.z, 1, 0, .7f, 1, 0};
        return true;
    };
    GroupedInstances placed;
    VisiblePage page;
    const std::vector<std::string> names{"tree", "crop:maiz", "house"};
    placed.reset(groups.size());
    for (size_t i = 0; i < groups.size(); ++i)
        for (const auto &row : groups[i])
            check(placed.add(i, row));
    auto run = [&](const std::vector<Actor> &people, const std::vector<WorldEffect> &fx) {
        CropPulses pulses(fx);
        auto result = visible_plan::prepare(scene, view, meshes, groups, items, people, pulses, meadow, 0.f,
                                            0, visible, batches, actorOrder, contact);
        check(placed.select(scene, names, pulses, page, [](size_t, const auto *, size_t) {}));
        std::array<unsigned, 3> counts{};
        std::vector<I> rows;
        check(placed.page(groups.size(), rows, counts) && page.ids.size() == result.contactStart);
        for (size_t i = 0; i < page.ids.size(); ++i) {
            check(page.ids[i] < rows.size());
            const auto &row = rows[page.ids[i]];
            check(row.x == visible[i].x && row.z == visible[i].z && row.pad == visible[i].pad);
        }
        size_t used = 0;
        for (const auto &b : batches) {
            const auto r = page.ranges.at(b.mesh);
            check(r.first == b.first && r.count == b.count);
            used += r.count;
        }
        check(used == page.ids.size());
        size_t cursor = 0;
        check(page.ranges.size() == groups.size());
        for (const auto &range : page.ranges) {
            check(range.first == cursor);
            cursor += range.count;
        }
        check(cursor == result.contactStart);
        return result;
    };
    auto batch = [&](size_t i, size_t mesh, uint32_t first, uint32_t count) {
        check(i < batches.size() && batches[i].mesh == mesh && batches[i].first == first &&
              batches[i].count == count);
    };
    const std::vector<WorldEffect> growth{{"growth", 0, 0, 0, 10, .755f, 2}};
    const std::vector<WorldEffect> multiply{{"multiply", 0, 0, 0, 10, .755f, 2}};
    auto bounds = run(actors, growth);
    check(bounds.contactStart == 6 && bounds.contacts == 8 && visible.size() == 8 && batches.size() == 3);
    batch(0, 0, 0, 3);
    batch(1, 1, 3, 2);
    batch(2, 2, 5, 1);
    check(visible[0].z == -.5f && visible[1].z == 225.5f && visible[2].x == 1);
    check(visible[0].pad == .25f && std::abs(visible[3].pad + 1.f) < .00001f && visible[4].pad == 0);
    check(visible[5].x == -2 && visible[6].z == 4 && visible[7].z == 2);
    check(actorOrder == std::vector<size_t>({0, 1}));
    run({}, multiply);
    check(visible.size() == 6 && std::abs(visible[3].pad + 3.f) < .00001f);
    run({}, {});
    check(visible.size() == 6 && visible[3].pad == 0 && visible[0].pad == .25f);
    scene.viewForward[2] = 0;
    scene.viewForward[0] = 1;
    bounds = run({}, {});
    check(bounds.contactStart == 6 && bounds.contacts == 6 && batches.size() == 2);
    batch(0, 0, 0, 4);
    batch(1, 1, 4, 2);
    check(visible[0].z == -.5f && visible[1].z == -.501f && visible[2].z == 225.5f && visible[3].x == 1);
    scene.eyeNight[0] = 10;
    bounds = run({}, growth);
    check(bounds.contactStart == 1 && bounds.contacts == 1 && visible.size() == 1 && batches.size() == 1);
    batch(0, 1, 0, 1);
    check(visible[0].x == 20 && visible[0].pad == 0);
    scene.eyeNight[0] = 0;
    scene.viewForward[0] = 0;
    scene.viewForward[2] = 1;
    placed.reset(groups.size());
    groups[0].clear();
    groups[1].clear();
    groups[2].clear();
    bounds = run({}, {});
    check(bounds.contactStart == 0 && bounds.contacts == 0 && visible.empty() && batches.empty() &&
          actorOrder.empty());
}

int main() {
    checkTerrainRunsContract();
    checkSunPlanContract();
    checkVisiblePlanContract();
    const auto check = [](bool ok) { if (!ok) throw std::runtime_error("Invalid terrain packing"); };
    {
        constexpr size_t grid = wild::render::TerrainTopology::grid;
        using namespace wild::render;
        const TerrainTopology topology;
        ResidentGround ground;
        Meadow meadow;
        meadow.layout(42, 0, 0, 0, [](auto visit) {
            visit(7, 0);
            visit(0, 8);
        });
        wild::GroundExtent extent;
        std::vector<wild::GroundVertex> vertices, water;
        WorldChunk chunk;
        chunk.heights.resize(grid);
        chunk.colors.resize(grid * 3);
        chunk.mask.resize(Meadow::maskBytes, 160);
        for (size_t j = 3; j < chunk.mask.size(); j += 4) chunk.mask[j] = 0;
        Meadow merged = meadow;
        const Meadow layout = meadow;
        for (size_t i = 0; i < 2; ++i) {
            chunk.cx = int(i);
            check(!sector_plan::append(chunk, extent, 0, vertices, water, [](const auto &) {}));
            auto *base = vertices.data() + i * grid;
            std::vector<wild::GroundVertex> streamed(base, base + grid);
            Meadow full = layout;
            const auto part = sector_plan::build(topology, base, chunk, meadow);
            const auto normal = sector_plan::build(topology, streamed.data(), chunk, full);
            check(part.indices == normal.indices && part.refinement == normal.refinement);
            check(!std::memcmp(base, streamed.data(), grid * sizeof(*base)));
            sector_plan::mergeBeds(merged, full);
            check(!meadow.beds[0].empty());
            for (int k = 0; k < 3; ++k) {
                const auto &a = meadow.beds[k], &b = merged.beds[k];
                check(a.size() == b.size());
                for (size_t j = 0; j < a.size(); ++j)
                    check(a[j].x == b[j].x && a[j].z == b[j].z && a[j].plants.size() == b[j].plants.size());
            }
            check(i || base[grid / 2].wear > .8f);
            check(ground.append(part, i * grid, base));
            check(!ground.append(part, 28 * grid, base));
        }
        ground.finish();
        check(ground.sectors.size() == 2);
        size_t cursor = 0;
        for (const auto &s : ground.sectors) {
            check(s.clusters.first == cursor && s.clusters.count > 0);
            cursor += s.clusters.count;
            check(cursor <= ground.meshlets.size());
        }
        check(cursor == ground.meshlets.size());
        wild::geometry::View view{};
        view.planes[0][0] = -1;
        view.planes[0][3] = 5;
        check(ResidentGround::select(view, ground.sectors, [&](auto range, auto) {
            check(range.first == 0);
        }) == ground.sectors.front().clusters.count);
        check(ground.indices.size() % 2 == 0);
        chunk.water = {10,2,11, 12,2,11, 10,2,13};
        check(!sector_plan::append(chunk, extent, 0, vertices, water, [](const auto &) {}));
        check(water.size() == 3 && water[0].x == 10 && water[1].y == 2 && water[2].z == 13);
        const auto vertexCount = vertices.size();
        chunk.water[3] = std::numeric_limits<float>::quiet_NaN();
        check(sector_plan::append(chunk, extent, 0, vertices, water, [](const auto &) {}));
        chunk.water.pop_back();
        check(sector_plan::append(chunk, extent, 0, vertices, water, [](const auto &) {}));
        check(vertices.size() == vertexCount && water.size() == 3);
        chunk.water.clear();
        chunk.mask.pop_back();
        check(sector_plan::append(chunk, extent, 0, vertices, water, [](const auto &) {}));
        bool seen[2]{};
        for (auto &m : ground.meshlets) {
            const unsigned sector = m.bounds.x >= 24;
            seen[sector] = true;
            check(m.firstIndex + m.indexCount <= ground.indices.size());
            for (unsigned i = 0; i < m.indexCount; ++i)
                check(ground.indices[m.firstIndex + i] / grid == sector);
        }
        check(seen[0] && seen[1]);
    }

    float vertices[3][8] = {{0,0,0}, {1,0,0}, {0,0,1}};
    uint32_t indices[]{0,1,2};
    const auto h = wild::geometry::build({vertices,3,32,indices,3});
    std::ostringstream stream;
    world_pack::write(stream,h,3,3,42);
    const auto text = stream.str();
    const std::vector<uint8_t> good(text.begin(), text.end());
    auto valid = [](const std::vector<uint8_t> &data) {
        try {
            world_pack::MemoryRange memory(data.data(), data.size());
            std::istream input(&memory);
            world_pack::Reader reader(input, data.size());
            const auto source = reader.directory(3,3,42);
            auto first = source.load(source.directory.roots, input);
            return reader.done() && first.records.size() == 1 && first.indices.size() == 8;
        } catch (const std::exception &) { return false; }
    };
    if (!valid(good) || good[3] != '2' || good.back() || good[good.size()-2]) return 1;
    // A previous release stored the same payload as three uint32_t values.
    auto old = good;
    old[3] = '1';
    old.resize(good.size()+4);
    std::memcpy(old.data()+good.size()-8, h.indices.data(), 12);
    if (!valid(old)) return 6;
    for (auto *range : {static_cast<const std::vector<uint8_t> *>(&old), &good}) {
        auto data = *range;
        const auto *v = reinterpret_cast<const uint8_t *>(vertices);
        const auto *e = reinterpret_cast<const uint8_t *>(indices);
        const auto id = world_pack::sourceId(v, 3, e, 3);
        std::memcpy(data.data()+12, &id, 4);
        world_pack::MemoryRange buffer(data.data(), data.size());
        std::istream input(&buffer);
        world_pack::Reader reader(input, buffer);
        auto upload = reader.initial(v, 3, e, 3).payload;
        check(reader.done() && upload.records.size() == 1 && upload.indexSize() == 8);
        check(bool(upload.borrowed) == (range == &good));
        check(!std::memcmp(upload.indexData(), good.data()+good.size()-8, 8));
        std::memset(data.data()+good.size()-8, 0xff, 2);
        try {
            world_pack::Reader invalid(input, buffer);
            invalid.initial(v, 3, e, 3);
            return 10;
        } catch (const std::runtime_error &) {}
    }
    auto record = [&](uint32_t count, uint32_t maximum) {
        auto data = h;
        data.indices = {maximum, 1, 0};
        std::ostringstream stream;
        world_pack::write(stream, data, count, 3, 42);
        return stream.str();
    };
    try {
        record(65536, 65536);
        return 7;
    } catch (const std::invalid_argument &) {}
    const auto compact = record(65536, 65535), full = record(65537, 65536);
    std::istringstream input(compact + full);
    world_pack::Reader reader(input, compact.size() + full.size());
    auto small = reader.directory(65536, 3, 42);
    auto large = reader.directory(65537, 3, 42);
    if (!reader.done() || compact.size() + 4 != full.size() ||
        small.indexBytes != 2 || large.indexBytes != 4) return 8;
    const uint16_t compactData[]{65535,1,0,0};
    const uint32_t fullData[]{65536,1,0};
    if (std::memcmp(large.load(1,input).indices.data(), fullData, 12) ||
        std::memcmp(small.load(1,input).indices.data(), compactData, 8)) return 9;
    auto convert = [&](const uint32_t *values, uint32_t count) {
        wild::geometry::PageSource source;
        source.vertices = count;
        auto &d = source.directory;
        d.pages = h.pages;
        d.records = h.meshlets;
        d.refinement = h.refinement;
        d.validate(3, world_pack::narrowIndices(count) ? 2 : 4);
        std::istringstream input(std::string(reinterpret_cast<const char *>(values),12));
        return source.load(1,input).indices;
    };
    uint32_t narrow[]{65535,0,1234}, wide[]{65536,1,1234};
    const auto a = convert(narrow,65536), b = convert(wide,65537);
    const uint16_t expected[]{65535,0,1234,0};
    if (a.size() != 8 || b.size() != 12 || std::memcmp(a.data(),expected,8) ||
        std::memcmp(b.data(),wide,12)) return 4;
    try {
        convert(wide,65536);
        return 5;
    } catch (const std::runtime_error &) {}
    for (size_t i = 0; i < good.size(); ++i)
        if (valid({good.begin(), good.begin()+i})) return 2;
    for (size_t p : {size_t(0), size_t(12), size_t(20), good.size()-4, good.size()-16}) {
        auto bad = good;
        std::memset(bad.data()+p, 0xff, 4);
        if (valid(bad)) return 3;
    }
}
