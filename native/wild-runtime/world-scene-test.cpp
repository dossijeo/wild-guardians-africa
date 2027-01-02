#include "world-instances.h"
#include "world-visible-plan.h"
#include "world-surface.h"
#include <iostream>
#include <stdexcept>
#include <limits>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
bool near(float a, float b) { return std::abs(a - b) < 1e-5f; }
struct Recording {
    std::string calls;
    WorldActor guide;
    bool stopAtWater = false;
    bool sky() { calls += "s"; return true; }
    bool terrain() { calls += "t"; return true; }
    bool contacts() { calls += "c"; return true; }
    bool props() { calls += "p"; return true; }
    bool actors() { calls += "a"; return true; }
    bool water() { calls += "w"; return !stopAtWater; }
    bool effects() { calls += "e"; return true; }
    size_t actorCount() const { return 1; }
    const WorldActor *actor(size_t) const { return &guide; }
    bool vortex(const wild::defense::GuardianVortex &, bool portrait) {
        calls += portrait ? "V" : "v";
        return true;
    }
    void beginPortrait() { calls += "["; }
    bool portrait() { calls += "P"; return true; }
    void endPortrait() { calls += "]"; }
};
void groundEdges() {
    struct Tile { int cx, cz; std::vector<float> heights; };
    std::vector<Tile> tiles{{-1, 0, std::vector<float>(2401, 5.f)}};
    wild::TerrainSurface ground{tiles};
    check(ground.height(-24, 0, -1) == 5 && std::isnan(ground.heightAt(-24, 0)), "outer edge");
    tiles.push_back({0, 0, std::vector<float>(2401, 9.f)});
    check(ground.height(-24, 0, -1) == 5 && ground.heightAt(-24, 0) == 9, "shared edge");
    auto &h = tiles.back().heights;
    h[0] = 0; h[1] = 2; h[49] = 4; h[50] = 10;
    for (float t : {.25f, .5f, .75f}) {
        const float y = t <= .5f ? t * 6 : 3 + (t - .5f) * 14;
        check(ground.heightAt(t - 24, t - 24) == y && ground.height(t - 24,t - 24,-1) == y,
              "triangular height");
    }
    h.clear();
    check(std::isnan(ground.heightAt(0,0)) && ground.height(0,0,-1) == -1 &&
          ground.height(NAN,0,-2) == -2, "invalid height grid");
    static_assert(WorldEffect::fitting(130) == 128 && WorldEffect::fitting(3,127) == 1 &&
                  WorldEffect::fitting(2,SIZE_MAX) == 0);
}
void contactPages() {
    using namespace wild::render;
    wild::WorldScene scene{};
    scene.viewForward[2] = 1;
    std::vector<WorldInstance> rows;
    for (float z : {0.f, 1.f, -5.f, 12.f, 225.5f, 226.f})
        rows.push_back({0, 0, z, 1, 0, 0, 1, 0});
    ContactSelection page;
    VisiblePage visible;
    page.fixed(rows);
    auto compare = [&] {
        std::vector<uint32_t> expected;
        const std::array<std::vector<WorldInstance>, 1> groups{rows};
        visibleGroups(scene, groups, CropPulses({}), [](size_t) { return "trees"; },
            [&](const WorldInstance &, float, uint32_t, size_t i) { expected.push_back(i); },
            [](size_t, uint32_t, uint32_t) {});
        page.select(InstanceView(scene), visible);
        check(visible.ids == expected, "resident contacts match packed camera rows");
    };
    compare();
    check(visible.changed && visible.ids == std::vector<uint32_t>{0, 1, 3, 4}, "fragmented contact rows");
    compare();
    check(!visible.changed, "steady contacts");
    scene.eyeNight[2] = .25f;
    compare();
    check(!visible.changed, "unchanged contact IDs after camera motion");
    scene.viewForward[2] = -1;
    compare();
    check(visible.changed, "reversed contact view");
    scene.eyeNight[0] = 300;
    compare();
    check(visible.ids.empty(), "no remote contacts");
    scene.eyeNight[0] = 0;
    scene.viewForward[2] = 1;
    compare();
    page.fixed({rows.front()});
    page.select(InstanceView(scene), visible);
    check(!visible.changed && visible.ids.size() == 1, "shorter unchanged contact prefix");
    page.fixed({});
    page.select(InstanceView(scene), visible);
    check(visible.ids.empty(), "new empty page invalidates the same view");
}
void propPages() {
    const WorldProp first{1, 2, 3, 2, 0, .4f, 3}, last{7, 8, 9, 3, 0, .5f, 3};
    std::vector<WorldChunk> chunks(2);
    chunks[0].props = {first, {4, 5, 6, 1, 1, 0, 0}};
    chunks[1].props = {last, {11, 12, 13, 1, 1, 0, 19}};
    wild::render::BiomeProps native, web;
    check(native.assignChunks(chunks) && native.matches(chunks), "native prop groups");
    float rows[] = {1, 2, 3, 2, 0, .4f, 3, 4,  5,  6,  1, 1, 0, 0,
                    7, 8, 9, 3, 0, .5f, 3, 11, 12, 13, 1, 1, 0, 19};
    unsigned char raw[sizeof(rows) + 1];
    std::memcpy(raw + 1, rows, sizeof rows);
    check(web.assignRows(raw + 1, 4) && web.matches(chunks), "unaligned web prop groups");
    std::vector<wild::render::WorldInstance> page;
    std::array<unsigned, 2> counts{};
    for (auto *groups : {&native, &web}) {
        check(groups->page(2, 2, page, counts) && !counts[0] && counts[1] == 2 && page.size() == 2 &&
                  page[0].x == 1 && page[1].x == 7 && groups->maxScale(3) == 3,
              "stable prop order and caster scale");
        check(groups->page(19, 1, page, counts) && page.size() == 1 && page.front().x == 11, "last page");
        check(!groups->page(19, 2, page, counts) && !groups->page(0, 0, page, counts), "invalid page");
    }
    for (float slot : {3.5f, 20.f, -1.f, std::numeric_limits<float>::quiet_NaN()}) {
        rows[6] = slot;
        check(!web.assignRows(rows, 4) && web.matches(chunks), "invalid slot keeps published groups");
    }
    chunks.front().props.front().scale = 0;
    check(!native.matches(chunks) && !native.assignChunks(chunks), "invalid prop scale");
}
void shadowPlan() {
    using wild::render::ShadowPass;
    using wild::render::fullShadow;
    using namespace wild::render::geometry_plan;
    wild::sun::Matrix matrix{};
    matrix.x[0] = matrix.x[5] = 2.f / wild::render::shadowResolution;
    const wild::geometry::ShadowProjection projection(matrix.x, wild::render::shadowResolution);
    std::vector<wild::geometry::Meshlet> levels(2);
    levels[0].error = .5f;
    levels[0].parentError = std::numeric_limits<float>::max();
    levels[0].indexCount = 3;
    levels[1].parentError = levels[0].error;
    levels[1].firstIndex = 3;
    levels[1].indexCount = 6;
    std::vector<wild::geometry::Range> cut;
    wild::render::shadowRanges(levels, wild::render::shadowTolerance(projection, 1.f), cut);
    check(cut.size() == 1 && cut[0].first == 0 && cut[0].count == 3, "sun coarse cut");
    wild::render::shadowRanges(levels, wild::render::shadowTolerance(projection, 2.f), cut);
    check(cut.size() == 1 && cut[0].first == 3 && cut[0].count == 6, "sun enlarged instance");
    {
        std::vector<PlacedDraw> draws(3);
        for (auto &m : draws) {
            m.clusters = {0, 2};
            m.casters.reach = 1;
            m.shadowRecords = levels;
        }
        draws[1].castsSun = false;
        std::vector<Instance> rows(3, {0,0,0,1,0,1,1,0});
        std::array<unsigned,3> counts{1,2,0};
        std::vector<wild::geometry::SelectionBatch<void>> jobs;
        wild::geometry::ShadowRegion pending{};
        bool changed;
        auto update = [&] { return preparePlacement(projection, rows, counts, draws, pending, changed, jobs); };
        check(update() && changed && jobs.size() == 2 && draws[2].job == SIZE_MAX &&
              draws[0].shadow.at(0).first == 0 && draws[1].shadow.empty() &&
              jobs[1].instances.first == 1 && jobs[1].instances.count == 2, "resident placement");
        const std::vector<std::string> names{"house", "crop:maiz", "wall"};
        const std::vector<WorldEffect> pulse{{"growth", 0, 0, 0, 10, .755f, 2}};
        updateMargins(draws, names, wild::render::CropPulses(pulse), jobs);
        check(jobs[0].displacement == 0 && jobs[1].displacement == 1, "resident growth margin");
        updateMargins(draws, names, wild::render::CropPulses({}), jobs);
        check(jobs[1].displacement == 0, "expired crop margin");
        rows[0].scale = 2;
        check(update() && !changed && draws[0].shadow.at(0).first == 3, "recut without bundle change");
        counts = {0,0,3};
        check(update() && changed && jobs.size() == 1 && draws[2].job == 0 &&
              draws[1].job == SIZE_MAX && draws[0].shadow.empty(), "replace placement");
        rows.clear();
        check(!update(), "reject truncated placement");
        counts = {};
        check(update() && changed && jobs.empty() && draws[2].job == SIZE_MAX, "retire last bundle");
    }
    {
        // Removing the largest copy changes the light cut of the distant,
        // stationary copy. Compare fully resident and paged submissions.
        struct Pages {
            uint32_t available = 2;
            uint32_t pages(size_t) const { return available; }
        } pages;
        std::vector<Mesh> meshes(1);
        auto &mesh = meshes.front();
        mesh.name = "unit:home";
        mesh.base = 1;
        mesh.reach = 1;
        auto &directory = mesh.source.directory;
        directory.records = levels;
        directory.refinement = {1, UINT32_MAX};
        directory.pages = {{{0, 1}, {0, 3}, true}, {{1, 1}, {3, 6}, false}};
        directory.validate(9, 2);
        std::vector<PlacedDraw> draws(1);
        auto &draw = draws.front();
        draw.clusters = {0, 2};
        draw.casters.reach = 1;
        draw.shadowRecords = levels;
        Groups groups(1);
        auto &rows = groups.front();
        rows = {{-40,0,0,1,0,1,1,0}, {40,0,0,2,0,1,1,0}};
        const auto small = projection.project({-40,0,0,1});
        const auto large = projection.project({40,0,0,2});
        std::vector<wild::geometry::SelectionBatch<void>> jobs;
        wild::geometry::ShadowRegion paged{}, resident{};
        prepareSun(true, matrix, meshes, groups, pages, paged);
        auto compare = [&](unsigned first, bool left, bool right) {
            paged = resident = {};
            prepareSun(false, matrix, meshes, groups, pages, paged);
            bool repartition;
            const std::array<size_t,1> counts{rows.size()};
            check(preparePlacement(projection, rows, counts, draws, resident, repartition, jobs),
                  "prepare resident shadow");
            check(paged.left == resident.left && paged.right == resident.right &&
                  paged.top == resident.top && paged.bottom == resident.bottom &&
                  paged.overlaps(small) == left && paged.overlaps(large) == right,
                  "same affected shadow region");
            if (rows.empty()) {
                check(draw.shadow.empty() && jobs.empty() && !mesh.shadowPages, "no remaining caster");
                return;
            }
            check(draw.shadow.size() == 1 && mesh.shadow.size() == 1 &&
                  draw.shadow[0].first == first && mesh.shadow[0].first == first &&
                  draw.shadow[0].count == mesh.shadow[0].count, "same shadow cut");
        };
        bool changed;
        check(preparePlacement(projection, rows, std::array<unsigned,1>{2}, draws, resident, changed, jobs),
              "initial resident shadows");
        compare(3, false, false);
        pages.available = 1;
        prepareSun(false, matrix, meshes, groups, pages, paged);
        check(paged.overlaps(small) && paged.overlaps(large) && mesh.shadow.at(0).first == 0 &&
              mesh.shadowPages == 2, "fall back to the available root");
        pages.available = 2;
        paged = {};
        prepareSun(false, matrix, meshes, groups, pages, paged);
        check(paged.overlaps(small) && paged.overlaps(large), "restore both detailed shadows");
        compare(3, false, false);
        rows.pop_back();
        compare(0, true, true);
        compare(0, false, false);
        rows.clear();
        compare(0, true, false);
        rows.push_back({-40,0,0,1,0,1,1,0});
        compare(0, true, false);
    }
    {
        struct Stream {
            int buffer = 0, calls = 0;
            int *records(size_t id) { return id == 3 || id == 0 ? &buffer : nullptr; }
            uint32_t count(size_t id) { ++calls; return id == 3 ? 5 : 7; }
        } stream;
        struct Pulse {
            bool affects(const std::string &name) const { return name == "crop:maiz"; }
        } pulses;
        std::vector<Sector> sectors(2);
        sectors[0].clusters = {10, 2};
        sectors[1].clusters = {15, 3};
        std::vector<Mesh> meshes(2);
        meshes[0].name = "crop:maiz";
        meshes[0].clusters = {30, 4};
        meshes[1].clusters = {40, 2};
        std::vector<wild::geometry::SelectionBatch<int>> out;
        prepareSelections(out, {1, 0}, sectors, meshes, {{0, 0, 9}, {1, 9, 10}}, 9, stream, pulses);
        check(out.size() == 4 && stream.calls == 2, "resident count queries");
        check(out[0].clusters.first == 0 && out[0].clusters.count == 5 && out[0].resident &&
              out[1].clusters.first == 10 && !out[1].resident, "sector order and local offsets");
        check(out[2].clusters.count == 7 && out[2].instances.count == 9 && out[2].displacement == 1 &&
              out[3].clusters.first == 40 && out[3].displacement == wild::render::Meadow::windMargin,
              "pulses and wind");
    }
    {
        const float input[]{0,0,0,1,0,1,4, 0,0,0,2,0,1,6};
        wild::render::BiomeProps props;
        check(props.assignRows(input, 2), "fixed slots");
        std::vector<FixedDraw> draws(3);
        draws[0].count = draws[2].count = 1;
        draws[2].first = 1;
        std::vector<wild::geometry::Payload> payloads(3);
        for (auto &p : payloads) p.records = levels;
        std::vector<wild::geometry::Meshlet> records;
        std::vector<wild::geometry::SelectionBatch<void>> jobs;
        check(prepareFixedPage(props, 4, projection, payloads, draws, records, jobs), "static selection");
        check(draws[0].shadow.at(0).count == 3 && draws[2].shadow.at(0).count == 6, "caster scale");
        check(records.size() == 4 && jobs.size() == 2 && draws[1].job == SIZE_MAX &&
              jobs[1].clusters.first == 2 && jobs[1].instances.first == 1, "skip unused slot");
        check(!prepareFixedPage(props, 19, projection, payloads, draws, records, jobs), "invalid last slot");
        payloads[1].records.resize(5);
        check(packPage(payloads, draws, records, true) && records.size() == 9, "retain hidden cover");
        check(prepareCoverSelections(draws, {{0,0,1},{2,1,257}}, 258, jobs), "split cover upload");
        wild::geometry::DispatchPlan active;
        check(!active.prepare(jobs, UINT64_MAX) && jobs.size() == 2 && draws[1].job == SIZE_MAX &&
              draws[2].job == 1 && jobs[1].clusters.first == 7 && jobs[1].instances.first == 1 &&
              jobs[1].draws.first == 2 && jobs[1].firstOutput == 2 &&
              jobs[1].displacement == wild::render::Meadow::windMargin, "packed cover offsets");
        check(prepareCoverSelections(draws, {{1,0,258}}, 258, jobs) && draws[0].job == SIZE_MAX &&
              draws[1].job == 0 && draws[2].job == SIZE_MAX, "camera cut retires stale jobs");
        check(!prepareCoverSelections(draws, {{0,0,2},{1,1,2}}, 3, jobs) &&
              !prepareCoverSelections(draws, {{0,0,2},{0,2,1}}, 3, jobs) &&
              !prepareCoverSelections(draws, {{0,0,2}}, 3, jobs), "cover must partition upload");
    }
    Mesh tree;
    tree.name = "prop:0";
    tree.shadowPages = 4;
    tree.cutPages = 2;
    check(tree.shadowCutChanged(1) && tree.shadowCutChanged(3) && !tree.shadowCutChanged(2),
          "partial detail eviction and upload");
    tree.cutPages = 5;
    check(tree.shadowCutChanged(3) && !tree.shadowCutChanged(4) && !tree.shadowCutChanged(6),
          "shadow cut saturated or reduced");
    tree.footprints.push_back({1,1,7,7});
    Mesh crop;
    crop.name = "crop:maiz:1";
    Groups groups(2);
    for (auto &g : groups) g.push_back({0,0,0,1,0,1,1,0});
    const ShadowPass empty({}), all(fullShadow), local({4,4,10,10});
    check(empty.empty() && !empty.clear && all.clear && !all.empty() && !local.clear &&
          local.width() == 6 && local.height() == 6, "sun pass damage");
    for (const auto &plan : {empty, ShadowPass({7,7,10,10})}) {
        std::vector<Instance> instances;
        std::vector<Batch> batches;
        casters({tree,crop}, groups, plan, instances, batches);
        check(instances.empty() && batches.empty(), "empty and disjoint regions");
    }
    for (const auto &plan : {local,all}) {
        std::vector<Instance> instances;
        std::vector<Batch> batches;
        casters({tree,crop}, groups, plan, instances, batches);
        check(instances.size() == 1 && batches.size() == 1 && batches[0].mesh == 0,
              "only static casters in both sun passes");
    }
    // Damage can select a non-contiguous subset in a page whose first row
    // is not zero. Reusing the upload for another page must retire old draws.
    tree.shadow = {{3, 6}, {17, 3}};
    Mesh stone;
    stone.name = "prop:1";
    stone.shadow = {{23, 9}};
    stone.footprints = {{1,1,7,7}, {11,11,15,15}, {8,8,11,11}};
    groups.push_back({{12,0,0,1,0,1,1,0}, {13,0,0,1,0,1,1,0}, {14,0,0,1,0,1,1,0}});
    groups[0][0].x = 10;
    std::vector<Mesh> meshes{tree, crop, stone};
    std::vector<PlacedDraw> page(3);
    for (size_t i = 0; i < page.size(); ++i) {
        page[i].casters.footprints = meshes[i].footprints;
        page[i].count = uint32_t(groups[i].size());
        page[i].first = uint32_t(10 + i);
        page[i].castsSun = i != 1;
        page[i].shadow = meshes[i].shadow;
    }
    std::vector<Batch> batches;
    std::vector<Instance> instances;
    std::vector<uint32_t> ids;
    const auto commands = [&](const auto &source) {
        std::vector<size_t> trace;
        drawCasters(source, batches,
            [&](const auto &, const Batch &b) { trace.insert(trace.end(), {b.mesh, b.first, b.count}); },
            [&](const auto &r, const Batch &) { trace.insert(trace.end(), {r.first, r.count}); });
        return trace;
    };
    for (const auto &plan : {all, local, empty}) {
        casters(meshes, groups, plan, instances, batches);
        const auto expected = commands(meshes);
        residentCasters(page, plan, ids, batches);
        check(expected == commands(page) && instances.size() == ids.size(), "shadow command parity");
        for (size_t i = 0; i < ids.size(); ++i)
            check(instances[i].x == ids[i], "shadow instance parity");
        if (plan.empty()) check(ids.empty() && batches.empty(), "retire previous page");
        else if (plan.clear) check(ids == std::vector<uint32_t>{10,12,13,14}, "full page shadow IDs");
        else check(ids == std::vector<uint32_t>{10,12,14} &&
                   expected == std::vector<size_t>{0,0,1, 3,6, 17,3, 2,1,2, 23,9},
                   "partial shadow cut, material bindings and base instances");
    }
}
void composition() {
    using namespace wild::render;
    {
        visible_plan::Projection projection;
        wild::WorldScene view{};
        float bounds[4]{}, lamps[48]{};
        const Environment light{1, 2, 0, 1, .6f, 20, bounds, lamps, nullptr};
        WorldCamera camera{};
        check(!projection.prepare(view, camera, 0, 720, light), "invalid surface");
        check(projection.prepare(view, camera, 1280, 720, light) &&
              view.eyeNight[3] == .6f && view.visual[2] == 1280 && view.visual[3] == 720 &&
              projection.selection.eyeScale[2] == view.eyeNight[2], "shared camera and lighting");
        const auto scale = projection.selection.eyeScale[3];
        check(scale > 0 && projection.prepare(view, camera, 2560, 1440, light) &&
              near(projection.selection.eyeScale[3], scale * 2), "physical target controls error budget");

        ActorProjection actors;
        projection.adapt(actors, view, 1440);
        const IndexSpan full{0, 300};
        ActorDetail levels{};
        levels.cuts[0] = {{1200, 150}, .007f};
        levels.cuts[1] = {{1800, 60}, .016f};
        levels.size = 2;
        auto at = [&](float distance, float size, bool portrait = false) {
            float placement[] = {0.f, 0.f, 0.f, size};
            for (int i = 0; i < 3; ++i)
                placement[i] = view.eyeNight[i] + distance * view.viewForward[i];
            return actors.select(full, levels, placement, portrait);
        };
        check(at(6, 1).count == 300 && at(60, 10).count == 300, "near and enlarged models");
        check(at(100, 1, true).count == 300 && at(100, 1).offset == 1800, "portrait and distant model");
        unsigned previous = full.count;
        bool intermediate = false;
        for (int i = 1; i <= 100; ++i) {
            const auto span = at(float(i), 1);
            check(span.count <= previous, "increasing distance never adds triangles");
            intermediate |= span.offset == 1200 && span.count == 150;
            previous = span.count;
        }
        check(intermediate && at(6, 1).offset == full.offset, "intermediate cut and return to full detail");
    }
    Recording gpu;
    gpu.guide.model = "guardian";
    gpu.guide.clip = "Attack";
    auto portrait = gpu.guide;
    portrait.clip = "Tutorial_Idle";
    portrait.time = 15;
    Layers layers{true, false, false, false, false, nullptr, 1280, 720, 128, 128};
    check(compose(gpu, layers, nullptr) && gpu.calls == "s", "sky before residency");
    float vp[16]{};
    vp[0] = vp[5] = vp[10] = vp[15] = 1;
    layers.props = layers.terrain = layers.water = layers.effects = true;
    layers.portrait = &portrait;
    gpu.calls.clear();
    check(compose(gpu, layers, vp) && gpu.calls == "stcpawev[PV]", "world layer order");
    gpu.calls.clear();
    gpu.guide.time = 2.2f;
    layers.water = layers.props = false;
    check(compose(gpu, layers, vp) && gpu.calls == "stcae[PV]", "expired cast and continuous guide");
    gpu.calls.clear();
    layers.water = gpu.stopAtWater = true;
    check(!compose(gpu, layers, vp) && gpu.calls == "stcaw", "failed layer stops submission");
    wild::WorldScene scene{};
    float lamps[48]{}, bounds[4]{};
    lamps[3] = 1;
    environment(scene, {1, 42, -4, 8, .47f, 15, bounds, lamps, nullptr}, 800, 600);
    check(near(scene.lamps[3], .5f) && lamps[3] == 1 && scene.sunVP[12] == 4 &&
          scene.visual[1] == 1 && scene.fluidOffset[3] == 8, "shared dusk and unready shadow atlas");
    WorldInstance disk{1, 0, 2, 1, 0, .5f, 1, 0};
    footprints(scene, &disk, 1);
    check(near(scene.footprints[0][3], 1.52f) && scene.footprints[0][1] == 2, "contact footprint");
    std::vector<WorldActor> actors(5);
    scene.viewForward[2] = -1;
    actors[0].z = actors[2].z = -10;
    actors[1].z = 6;
    actors[3].z = -80;
    actors[4].z = -240;
    std::vector<size_t> order;
    size_t contacts = 0;
    visibleActors(scene, actors, order, [&](const auto &) { ++contacts; });
    check(contacts == 3 && order == std::vector<size_t>({3,0,2}), "culling and stable back-to-front order");
    {
        ActorRequest request;
        check(!request.consider(-1) && request.consider(0) && !request.consider(1) &&
              request.consider(5) && !request.consider(4) && request.consider(wild::actors::guardianId) &&
              !request.consider(8) && request.id == wild::actors::guardianId, "missing model priority");
        struct Slot { std::uint64_t lastSeen; };
        Slot first{100}, second{100}, guide{100};
        std::array<Slot *, ActorDemand::capacity> slots{};
        ActorDemand demand;
        check(!demand.add(-1) && !demand.add(int(slots.size())) && demand.add(1) &&
              demand.add(7) && demand.add(7) && demand.add(4), "demand validates model indices");
        auto asked = demand.request(slots, false);
        check(asked.pending == 4 && asked.id == 7 && !asked.unavailable, "first animal and all waiting actors");
        ActorDemand::RetryTimes retry{};
        retry[7] = 900;
        asked = demand.request(slots, false, 899, &retry);
        check(asked.pending == 4 && asked.id == 4 && asked.unavailable &&
              demand.request(slots, false, 900, &retry).id == 7, "retry boundary permits other models");
        check(demand.request(slots, true).id == wild::actors::guardianId, "guide preempts animals");
        slots[7] = &first;
        slots[4] = &second;
        slots[wild::actors::guardianId] = &guide;
        check(demand.request(slots, true).pending == 1 && demand.expired(slots, true, 250) < 0,
              "several actors share a resident");
        ActorDemand future;
        future.anticipate((1u<<5) | (1u<<7) | (1u<<9));
        check(future.speculative(5) && !future.speculative(9) && future.request(slots,false).id==5 &&
              !future.request(slots,false).pending, "forecast is background-only and excludes non-animals");
        future.add(2);
        check(future.request(slots,false).id==2 && future.request(slots,false).pending==1,
              "current worker precedes forecast");
        future.add(5);
        check(!future.speculative(5) && future.request(slots,false).id==5, "real raid takes priority");
        ActorDemand empty;
        check(empty.expired(slots, true, 15249) < 0 && empty.expired(slots, true, 15250) == 4 &&
              guide.lastSeen == 15250, "15 second grace refreshes guide even on retirement");
        slots[4] = nullptr;
        check(empty.expired(slots, true, 15251) == 7 &&
              demand.expired(slots, false, 15252) < 0 && first.lastSeen == 15252 &&
              demand.request(slots, false).id == 4, "return renews usage and requests retired model");
        check(demand.expired(slots, false, 30251) == wild::actors::guardianId &&
              demand.add(wild::actors::guardianId) && demand.expired(slots, false, 30252) < 0,
              "summon protects guardian without portrait");
        CastSource cast;
        std::vector<WorldActor> rows(15);
        rows[0].model = rows[4].model = rows[6].model = "guardian";
        rows[0].id = "tutorial-guide";
        rows[4].id = "spell";
        rows[6].id = "next";
        for (size_t i = 0; i < rows.size(); ++i) {
            rows[i].x = float(i);
            rows[i].z = -float(i);
            cast.observe(rows[i], i);
        }
        const auto published = CastSource::published(rows);
        rows.reserve(40);
        check(published.get(rows) == &rows[4], "publication and visible cast agree before guide append");
        check(!CastSource::published({rows[0]}).present(), "guide alone cannot interrupt flight");
        check(cast.get(rows) == &rows[4], "first caster survives guide and reallocation");
        cast = {};
        cast.observe(rows[0], 0);
        check(!cast.get(rows), "guide cannot replace a missing caster");

        std::vector<WorldInstance> disks;
        auto project = [](const WorldActor &a, WorldInstance &disk) {
            if (a.model == "guardian") return false;
            disk = {a.x, 0, a.z, 1, 0, .7f, 1, 0};
            return true;
        };
        rows[6].model = "lion";
        check(actorContacts(scene, rows, order, disks, 0, project) && order.front() == 14 &&
              disks.size() == 13 && disks.back().x == 14 && scene.footprints[0][0] == 1 &&
              scene.footprints[11][0] == 13, "footprints follow publication, not transparent order");
        check(!actorContacts(scene, rows, order, disks, 0, project), "unchanged contact upload");
        rows[14].z = 12;
        check(!actorContacts(scene, rows, order, disks, 0, project) && disks.size() == 12,
              "shrinking contact prefix needs no rewrite");
        rows[2].x += 1;
        check(actorContacts(scene, rows, order, disks, 0, project) && disks[1].x == 3,
              "changed contact upload");
    }
    std::vector<WorldItem> items{{"house:0"}, {"crop:maiz:1"}};
    size_t placed = 0;
    check(prepareItems(items, lamps, [&](const auto &, const auto &) { ++placed; return true; }) &&
          placed == 2 && lamps[3] > 0, "structure lighting");
    auto changes = items;
    check(placementChange(items, changes) == PlacementChange::none &&
          placementChange({}, {}) == PlacementChange::none, "stable placement");
    changes[1].x = 2;
    check(placementChange(items, changes) == PlacementChange::crops, "crops cannot invalidate sun map");
    changes[0].x = 2;
    check(placementChange(items, changes) == PlacementChange::structures, "moving house invalidates sun map");
    changes = {items[1], items[0]};
    check(placementChange(items, changes) == PlacementChange::crops &&
          placementChange(changes, {items[0]}) == PlacementChange::crops &&
          placementChange(items, {items[1]}) == PlacementChange::structures, "ordered caster subsequence");
    {
        // The last lamp changes even though neither mesh slot needs an upload.
        std::vector<WorldItem> before(12, items[0]);
        before.back().x = 11;
        before.push_back({"unit:0", 12});
        auto after = before;
        std::swap(after[11], after[12]);
        GroupedInstances oldPage, newPage;
        auto group = [](const auto &rows, GroupedInstances &page, float *lights) {
            page.reset(2);
            return prepareItems(rows, lights, [&](const auto &name, const auto &row) {
                return page.add(name == "house:0" ? 0 : 1, row);
            });
        };
        float oldLights[48], newLights[48];
        check(group(before, oldPage, oldLights) && group(after, newPage, newLights) &&
              oldPage.same(newPage) && oldLights[44] == 11 && newLights[44] == 12 &&
              placementChange(before, after) == PlacementChange::structures, "lamp order across mesh slots");
        before = after;
        after[12].scaleX = 2;
        check(group(after, newPage, newLights) && !oldPage.same(newPage) &&
              placementChange(before, after) == PlacementChange::structures, "changed page stretch");
    }
    std::vector<WorldEffect> effects{{"growth",0,0,0,2,.755f,2},{"multiply",4,0,0,2,.755f,2}};
    const CropPulses pulses(effects);
    check(pulses.affects(items[1].mesh) && !pulses.affects(items[0].mesh) &&
          near(pulses.tag(0,0), -1) && near(pulses.tag(4,0), -3) && pulses.tag(7,0) == 0,
          "crop pulse tags");

    // A changed page must not erase the phase of a pulse on an unchanged page.
    GroupedInstances next;
    next.reset(3);
    WorldInstance crop{0, 0, 0, 1, 0, 1, 2, 0}, second = crop;
    second.x = 4;
    check(next.add(2, crop) && next.add(0, disk) && next.add(2, second) && !next.add(3, disk),
          "group slots");
    auto untagged = next;
    VisiblePage page;
    const std::vector<std::string> names{"house:0", "gate", "crop:maiz:1"};
    size_t writes = 0, offset = 0, changed = 0;
    auto selectRows = [&](const CropPulses &wave) {
        writes = 0;
        return next.select(scene, names, wave, page, [&](size_t first, const auto *rows, size_t count) {
            ++writes;
            offset = first;
            changed = count;
            check(rows && count, "empty instance upload");
        });
    };
    scene.viewForward[2] = 1;
    check(selectRows(pulses) && page.changed && page.ids == std::vector<uint32_t>({0,1,2}) &&
          page.ranges.size() == 3 && !page.ranges[1].count && page.ranges[2].first == 1 &&
          page.ranges[2].count == 2 && writes == 1 && offset == 1 && changed == 2 &&
          next.same(untagged) && selectRows(pulses) && !page.changed && !writes, "groups retain pulse state");
    std::array<unsigned, 3> sizes{};
    std::vector<WorldInstance> flat;
    check(!next.page(2, flat, sizes) && next.page(3, flat, sizes) &&
          sizes == std::array<unsigned, 3>{1,0,2} && flat.size() == 3 && flat[0].pad == 0 &&
          near(flat[1].pad,-1) && near(flat[2].pad,-3) && flat[1].scaleX == 2,
          "stable slot order and typed pulse tags");
    scene.viewForward[2] = -1;
    check(selectRows(pulses) && page.changed && !writes && page.ids == std::vector<uint32_t>({1,2}) &&
          !page.ranges[0].count && page.ranges[2].first == 0, "camera filters without moving shadow rows");
    scene.eyeNight[0] = 300;
    check(selectRows(pulses) && page.ids.empty() && !writes, "no uploads for camera-only changes");
    check(selectRows(CropPulses({})) && page.ids.empty() && writes == 1 && offset == 1 && changed == 2 &&
          next.page(3, flat, sizes) && !flat[1].pad && !flat[2].pad, "expire pulses on all resident rows");
    scene.eyeNight[0] = 0;
    scene.eyeNight[2] = -1.01f;
    check(selectRows(pulses) && page.ids.empty() && writes == 1 && offset == 1 && changed == 2 &&
          next.page(3, flat, sizes) && near(flat[1].pad,-1) && near(flat[2].pad,-3),
          "growth and multiply reach meshlets outside the contact plane");
    check(selectRows(CropPulses({})) && page.ids.empty() && writes == 1 &&
          selectRows(CropPulses({})) && !writes, "expire once before the camera returns");
    scene.eyeNight[2] = 0;
    check(selectRows(CropPulses({})) && page.changed && !writes &&
          !page.ranges[0].count && page.ids == std::vector<uint32_t>({1,2}) &&
          next.page(3, flat, sizes) && flat[0].z == 2 && !flat[1].pad && !flat[2].pad,
          "expired crop wave on return with stable shadow order");
    {
        for (unsigned crop=0;crop<8;++crop) {
            const auto planted=cropPose(crop,0,270);
            const auto later=cropPose(crop,10,270);
            check(planted.stage==1 && !planted.bridge && planted.key%1024==512 &&
                  planted.key<later.key && later.key/1024==planted.key/1024, "visible growing shoot at time zero");
        }
        const unsigned key = cropPose(0, 62.3835, 270).key;
        auto growing = items;
        growing[1].cropPose = key;
        check(key && placementChange(items, growing) == PlacementChange::crops,
              "growth pose invalidates placement only");
        WorldInstance a = crop, b = second;
        a.pad = b.pad = cropTag(key);
        GroupedInstances moving;
        moving.reset(3);
        check(moving.add(2, a) && moving.add(2, b), "bridge instances");
        const auto stable = moving;
        VisiblePage selection;
        auto refresh = [&](const CropPulses &wave) {
            return moving.select(scene, names, wave, selection, [](size_t, const auto *, size_t) {}) &&
                   moving.page(3, flat, sizes) && moving.same(stable) && flat.size() == 2;
        };
        check(refresh(pulses) && flat[0].pad == cropTag(key, -1) && flat[1].pad == cropTag(key, -3) &&
              refresh(CropPulses({})) && flat[0].pad == cropTag(key) && flat[1].pad == cropTag(key) &&
              cropKey(cropTag(74751u, -3)) == 74751u, "growth survives spell expiry");
    }
    struct Mesh { size_t fixed; };
    std::vector<Mesh> meshes{{1}, {0}, {0}};
    std::vector<std::vector<WorldInstance>> groups{{disk}, {disk}, {}};
    next.publish(groups, meshes);
    check(next.size() == 0 && groups[0].size() == 2 && groups[1].empty() && groups[2].size() == 2 &&
          groups[2][1].x == 4 && groups[2][1].pad == 0, "fixed prefix and grouped suffix");
    next.publish(groups, meshes);
    check(groups[0].size() == 1 && groups[2].empty(), "clear only mutable rows");
    items[1].scaleX = 0;
    check(!prepareItems(items, lamps, [](const auto &, const auto &) { return true; }),
          "reject invalid stretch before publishing");
}
static void lightBandTest() {
    wild::WorldScene scene{};
    scene.eyeNight[0] = -73.3f;
    scene.eyeNight[2] = 90.75f;
    scene.viewForward[0] = .25f;
    scene.viewForward[2] = -.75f;
    const auto cx = scene.eyeNight[0]+16.f*scene.viewForward[0];
    const auto cz = scene.eyeNight[2]+16.f*scene.viewForward[2];
    auto mask = [&](float x, float z) {
        auto slot = [](float d) { return std::clamp(int(std::floor(d/12.f))+2,0,3); };
        unsigned m[] = {unsigned(scene.viewForward[3]),unsigned(scene.viewRight[3]),
                        unsigned(scene.viewUp[3]),unsigned(-1.f-scene.fog[3])};
        return m[slot(x-cx)] & (m[slot(z-cz)] >> 12);
    };
    wild::render::visible_plan::lightBands(scene);
    check(mask(cx,cz)==0 && scene.fog[3]==-1.f, "empty local lights");
    for (int j=0; j<12; ++j) {
        auto *p = scene.lamps + 4*j;
        p[0]=cx+30; p[2]=cz+30; p[3]=1;
    }
    wild::render::visible_plan::lightBands(scene);
    check(mask(cx+30,cz+30)==4095 && mask(cx,cz)==0 && scene.fog[3]==-16777216.f,
          "packed 24-bit lamp masks");
    for (int k=-40;k<=40;++k) {
        for (int j=0;j<12;++j) {
            auto *p=scene.lamps+4*j;
            p[0]=cx+k+j*.33f; p[2]=cz-k+j*.27f; p[3]=j==7?0.f:.25f;
        }
        wild::render::visible_plan::lightBands(scene);
        for (int j=0;j<12;++j) {
            const auto *p=scene.lamps+4*j;
            for (float dx : {-8.f,-4.f,.001f,4.f,8.f})
                for (float dz : {-8.f,-4.f,0.f,4.f,8.f})
                    check(bool(mask(p[0]+dx,p[2]+dz)&(1u<<j)) == (j!=7), "light on a band edge");
        }
    }
}
int main() {
    try {
        lightBandTest();
        propPages();
        groundEdges();
        contactPages();
        shadowPlan();
        composition();
        wild::WorldScene s{};
        s.viewForward[3] = 9;
        s.eyeNight[0] = 7;
        check(wild::setWorldView(s, 0, 0, -2, 1600, 800), "horizontal");
        float k = std::tan(20.f * 3.14159265f / 180.f);
        check(near(s.viewForward[2], -1) && near(s.viewRight[0], 2 * k) && near(s.viewUp[1], k), "axis");
        check(s.viewForward[3] == 9 && s.eyeNight[0] == 7, "unrelated fields");
        check(wild::setWorldView(s, 1, 10000, 0, 800, 800), "high pitch");
        check(near(s.viewRight[2], k) && s.viewUp[0] < 0, "orientation");
        auto saved = s;
        check(!wild::setWorldView(s, 0, 1, 0, 800, 800), "vertical");
        check(s.viewForward[0] == saved.viewForward[0], "invalid mutation");
        check(!wild::setWorldView(s, 0, 0, 0, 1, 1) &&
                  !wild::setWorldView(s, std::numeric_limits<float>::quiet_NaN(), 0, 1, 1, 1) &&
                  !wild::setWorldView(s, 0, 0, 1, 0, 1),
              "invalid inputs");
        check(wild::worldNight(0, 1) == 0 && wild::worldNight(0, 2) == 1 && wild::worldNight(300, 2) == 0 &&
                  wild::worldNight(310, 1) == 1,
              "night endpoints");
        check(wild::worldNight(300.1, 1) > 0 && wild::worldNight(.1, 2) > 0, "night interpolation");
        std::cout << "PASS world scene axes and day/night\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
