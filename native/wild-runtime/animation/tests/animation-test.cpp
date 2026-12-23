#include "../wild-animation.h"
#include "clip-reference.h"
#include "motion-asset-reference.h"
#include "recovery-reference.h"
#include "recovery-crowd.h"
#include "playback-reference.h"
#include "action-reference.h"
#include "walk-reference.h"
#include "support-reference.h"
#include "campaign-reference.h"
#include "impact-reference.h"
#include "ragdoll-reference.h"
#include "body-reference.h"
#include "contact-reference.h"
#include "collider-reference.h"
#include "moving-collider-reference.h"
#include <filesystem>
#include "../../physics/fixed-step.h"
#include "../../motion/palette-batch.h"
#include "../../motion/pose-arena.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <limits>
#include <new>
#include <stdexcept>

using namespace wild::animation;
using wild::motion::Transform;
using wild::physics::FixedStep;
using Json = nlohmann::json;

static std::size_t allocations = 0, requestedBytes = 0;
void* operator new(std::size_t size) {
    ++allocations;
    requestedBytes += size;
    if (void* p = std::malloc(size ? size : 1)) return p;
    throw std::bad_alloc();
}
void* operator new[](std::size_t size) { return ::operator new(size); }
void operator delete(void* p) noexcept { std::free(p); }
void operator delete[](void* p) noexcept { std::free(p); }
void operator delete(void* p, std::size_t) noexcept { std::free(p); }
void operator delete[](void* p, std::size_t) noexcept { std::free(p); }

static void require(bool ok, const char* message) {
    if (!ok) throw std::runtime_error(message);
}

static void testClock() {
    using namespace std::chrono;
    for (int frames : {1, 24, 60, 144}) {
        FixedStep clock;
        int position = 0;
        auto move = [&](std::uint64_t tick, double dt) {
            require(tick == std::uint64_t(position) && dt == 1.0 / 60, "Clock drift");
            ++position;
            return true;
        };
        for (int i = 0; i < frames; ++i) {
            require(clock.add(nanoseconds(1000000000LL*(i+1)/frames - 1000000000LL*i/frames)), "Clock");
            require(clock.run(8, move) <= 8, "Work limit");
        }
        if (frames == 1) require(clock.pending() == 52, "Lost backlog");
        while (clock.pending()) clock.run(8, move);
        require(position == 60 && clock.ticks() == 60, "Frame dependence");
    }
    FixedStep clock;
    require(!clock.add(nanoseconds(-1)) && !clock.add(nanoseconds::max()), "Invalid time");
    require(clock.add(seconds(1)) && !clock.run(1, [](auto, double){ return false; }) &&
            clock.pending() == 60 && !clock.ticks(), "Failed step consumed");
}

static void testLayout() {
    bool rejected = false;
    try { Rig bad({{0,true,{}}}, {{0,{}}}); }
    catch (const std::invalid_argument&) { rejected = true; }
    require(rejected, "Self parent");
    Matrix rest;
    rest.v[13] = 4;
    Rig rig({{-1,false,rest},{0,true,{}},{1,true,{}}}, {{2,{}},{1,{}}});
    Transform input[2];
    input[1].v[0] = 7;
    PoseView pose{{},{},input,2};
    pose.root.v[0] = 9;
    pose.model.v[1] = 2;
    Matrix scratch[3];
    JointMatrix output[2];
    require(rig.evaluate(pose,scratch,3,output,2) && output[0].v[12] == 7 &&
            output[1].v[12] == 0 && output[0].v[13] == 6, "Joint order or root offset");
    require(!rig.evaluate(pose,scratch,2,output,2) && !rig.evaluate(pose,scratch,3,output,1), "Capacity");
    pose.count = 1;
    require(!rig.evaluate(pose,scratch,3,output,2), "Missing bone");
    pose.count = 2;
    input[1].v[2] = std::numeric_limits<double>::quiet_NaN();
    require(!rig.evaluate(pose,scratch,3,output,2), "NaN");
    input[1].v[2] = std::numeric_limits<double>::max();
    require(!rig.evaluate(pose,scratch,3,output,2), "Float overflow");
}

static void compare(const Json& asset) {
    std::vector<Node> nodes;
    std::vector<Joint> joints;
    for (const auto& n : asset.at("nodes"))
        nodes.push_back({n.at("parent").get<int>(), n.at("bone").get<bool>(),
                         {n.at("local").get<std::array<double,16>>()}});
    for (const auto& j : asset.at("joints"))
        joints.push_back({j.at("node").get<std::size_t>(), {j.at("inverse").get<std::array<double,16>>()}});
    const Rig rig(std::move(nodes), std::move(joints));
    const auto& clips = asset.at("clips");
    require(clips.size() == (asset.at("species") == "warthog" ? 7u : 6u), "Missing animal clips");
    for (const auto& clip : clips) {
        require(clip.at("samples").size() == 5 && clip.at("rest").size() == rig.boneCount(), "Clip coverage");
        checkClipReference(clip);
    }
    const auto& samples = asset.at("samples");
    require(samples.size() == 3, "Missing reference pose");
    wild::motion::PoseArena arena(samples.size(), rig.boneCount() * samples.size());
    wild::motion::PaletteBatch batch(samples.size(), rig.jointCount() * samples.size(), rig.nodeCount());
    std::size_t id = 0;
    for (const auto& s : samples) {
        auto* begin = arena.reserve(++id, rig.boneCount());
        require(begin && s.at("bones").size() == rig.boneCount(), "Bone count");
        for (std::size_t i = 0; i < rig.boneCount(); ++i) s.at("bones").at(i).get_to(begin[i].v);
        Transform root, model;
        s.at("root").get_to(root.v);
        s.at("model").get_to(model.v);
        require(arena.setPlacement(id, root, model), "Placement");
    }
    const auto start = allocations;
    for (int round = 0; round < 1000; ++round) {
        batch.reset();
        for (std::size_t i = 1; i <= arena.size(); ++i)
            require(batch.append(i, rig, arena.view(i)), "Pose rejection");
    }
    require(allocations == start, "Allocation during evaluation");
    const auto* output = batch.data();
    double worst = 0;
    for (std::size_t i = 0; i < batch.size(); ++i) {
        const auto& expected = samples.at(i).at("expected");
        require(expected.size() == rig.jointCount()*16, "Palette size");
        for (std::size_t k = 0; k < expected.size(); ++k) {
            double x = output[batch.offset(i)+k/16].v[k%16];
            worst = std::max(worst, std::abs(x - expected.at(k).get<double>()));
        }
    }
    std::cout << asset.at("species") << " clips=" << clips.size() << " joints=" << rig.jointCount()
              << " maxError=" << worst << " newCalls=0 evaluations=3000\n";
    require(worst < 2e-5, "Palette differs from reference");
}

static void checkPlaybackAllocations(const MotionAsset& asset) {
    using namespace wild::motion;
    constexpr std::size_t count = 5;
    std::array<Playback, count> actors{};
    std::array<std::uint32_t, count> offsets{};
    PoseArena arena(count, count * asset.rig.boneCount());
    PaletteBatch batch(count, count * asset.rig.jointCount(), asset.rig.nodeCount());
    std::vector<std::uint8_t> bytes(count * asset.rig.jointCount() * sizeof(JointMatrix));
    const auto start = allocations;
    for (std::size_t frame = 0; frame < 600; ++frame) {
        for (std::size_t i = 0; i < count; ++i) {
            const auto clip = (i + frame / 30) % asset.clips.size();
            const auto t = (frame % 30) * asset.clips[clip].duration() / 30.0;
            actors[i] = {i + 1, &asset, clip, t, {}, {}};
        }
        require(samplePlayback(actors.data(), count, arena, batch), "Playback failed");
        require(copyPalette(batch, bytes.data(), bytes.size(), offsets.data(), offsets.size()), "Transfer failed");
        require(batch.size() == count && offsets.back() == (count - 1) * asset.rig.jointCount() * 4,
                "Invalid playback span");
    }
    require(allocations == start, "Allocation during playback or staging");
}

static void comparePackage(const Json& reference, const std::filesystem::path& directory) {
    const auto name = reference.at("species").get<std::string>();
    const auto path = directory / (name + ".wgm2");
    std::ifstream input(path, std::ios::binary | std::ios::ate);
    const auto size = input.tellg();
    require(size > 0 && size <= 32 * 1024 * 1024, "Missing or invalid motion package");
    std::vector<std::uint8_t> bytes(static_cast<std::size_t>(size));
    input.seekg(0);
    require(bool(input.read(reinterpret_cast<char*>(bytes.data()), size)), "Short motion package");
    const auto asset = readMotionAsset(bytes.data(), bytes.size());
    std::fill(bytes.begin(), bytes.end(), 0); // decoded data must survive input reuse
    checkMotionAsset(asset, reference);
    const auto recovery = loadRecovery(asset, directory);
    checkRecovery(asset, reference.at("recovery"), recovery, allocations);
    checkPlayback(asset, reference);
    checkActionStates(asset, reference.at("actions"));
    checkWalk(asset, reference.at("walk"));
    checkSupport(asset, reference, directory / (name + ".wgs1"), allocations);
    wild::physics::checkImpact(name, reference.at("impacts"), allocations);
    wild::physics::checkRagdoll(asset, reference.at("ragdoll"), allocations);
    wild::physics::checkBodies(asset, reference.at("bodies"), reference.at("launch"), allocations);
    wild::physics::checkColliders(name, reference.at("colliders"), allocations);
    wild::physics::checkMovingColliders(asset, recovery, directory / (name + ".wgc1"), reference.at("moving"), reference.at("fitted"), allocations);
    checkPlaybackAllocations(asset);
    std::cout << name << " walk=" << reference.at("walk").size() << " actions=24 playbackNewCalls=0 poses=3000 WGM2 bytes=" << size << " clips=" << asset.clips.size() << '\n';
}

int main(int argc, char** argv) try {
    if (argc == 4 && std::string(argv[1]) == "--campaign") {
        checkCampaignAnimals(argv[2], argv[3], allocations);
        return 0;
    }
    if (argc == 3 && std::string(argv[1]) == "--contacts") {
        wild::physics::checkContactOffsets(argv[2], allocations);
        return 0;
    }
    if (argc == 3 && std::string(argv[1]) == "--crowd") {
        checkRecoveryCrowd(argv[2], allocations, requestedBytes);
        return 0;
    }
    testClock();
    testLayout();
    require(argc <= 3, "Expected optional reference JSON and package directory");
    if (argc >= 2) {
        std::ifstream file(argv[1]);
        const auto assets = Json::parse(file);
        require(assets.is_array() && assets.size() == 5, "Expected five species");
        for (const auto& asset : assets) {
            compare(asset);
            if (argc == 3) comparePackage(asset, argv[2]);
        }
    }
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
