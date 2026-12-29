#include "../motion-file.h"
#include "../../motion/animal-sampler.h"
#include "../../motion/impact-launch.h"
#include "../../motion/impact-cycle.h"
#include "../../motion/roll-player.h"
#include "../../motion/brace-pose.h"
#include "../../motion/generic-rise.h"
#include "../../motion/rise-ground.h"
#include "../../motion/impact-sequence.h"
#include "../../motion/roll-session.h"
#include "../../physics/fall-rest.h"
#include "recovery-file.h"
#include <chrono>
#include <cstring>
#include <memory>
#include "../../physics/collider-asset.h"
#include "count-new.h"
#include "impact-delta-check.h"
#include "limb-ik-check.h"
#include "timeout-check.h"
#include "sequence-contact-check.h"
#include "confirmed-impact-check.h"
#include "reimpulse-check.h"
#include "impact-group-check.h"
#include "scene-exit-check.h"
#include "exit-benchmark.h"
#include "hip-chain-check.h"
#include "distinct-hull-check.h"
#include "terrain-hull-check.h"
#include "box-model-check.h"
#include "box-benchmark.h"
#include "prepared-terrain-check.h"
#include "terrain-benchmark.h"
#include "exit-transaction-check.h"
#include "exit-projection-check.h"
#include "exit-blend-check.h"
#include "ordinary-pose-check.h"
#include "exit-recovery-check.h"
#include "session-life-check.h"
#include "session-strike-check.h"
#include "scene-poses-check.h"
#include "scene-cancel-check.h"
#include "impact-publish-check.h"
#include "reimpact-roll-check.h"
#include "relaunch-time-check.h"
#include "relaunch-generic-check.h"
#include "reimpact-time-check.h"
#include <array>
#include <cmath>
#include <filesystem>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;
using namespace wild;
static void require(bool value, const char *why) {
    if (!value)
        throw std::runtime_error(why);
}
static double slope(void *, double x, double z) { return .015 * x - .01 * z; }
static double flat(void *, double, double) { return 0.; }
static void checkCycle(const fs::path &directory, const animation::MotionAsset &asset,
                       const animation::SupportAsset &support, const physics::ColliderAsset &colliders) {
    using namespace std::chrono;
    const auto recovery = animation::loadRecovery(asset, directory);
    const auto recoverySupport = animation::loadSupportFile(directory / (asset.species + ".recovery.wgs1"));
    motion::AnimalSampler sampler(asset, support);
    auto cycle = std::make_unique<motion::ImpactCycle>(asset, colliders, recovery, recoverySupport);
    auto cadence = std::make_unique<motion::ImpactCycle>(asset, colliders, recovery, recoverySupport);
    std::vector<std::array<float, 49 * 49>> heights(25);
    std::vector<physics::TerrainTile> tiles;
    tiles.reserve(25);
    for (int z = -2; z <= 2; ++z)
        for (int x = -2; x <= 2; ++x) {
            auto &h = heights[tiles.size()];
            h.fill(0.f);
            tiles.push_back({x, z, h.data(), h.size()});
        }
    const physics::TerrainView terrain{tiles.data(), tiles.size()};
    const double duration = animation::actionDuration(asset.species, "Walking");
    require(sampler.sampleAction(71, "Walking", duration * .23, 2., 3., 0., flat, nullptr),
            "cycle standing sample");
    const auto pose = sampler.launchPose();
    animation::checkImpactDelta(asset, pose);
    animation::checkLimbIK(asset, pose);
    // Actual terrain steps and joint drive reach the roll deadline on this launch.
    if (asset.species == "lion") {
        const physics::Hit timeoutHit{0., {2.35, .7, 3.2}, {0., 0., -1.}, 0., 1.};
        animation::checkTimeout(asset, colliders, recovery, recoverySupport, pose, terrain, timeoutHit);
        animation::checkRelaunchGeneric(asset, colliders, recovery, recoverySupport, pose, timeoutHit,
                                        terrain);
    }
    const physics::Hit hit{10.1, {2.38, .5, 3.24}, {.9682458366, -.25, 0.}, 0., 2.};
    {
        auto prepared = std::make_unique<motion::ImpactLaunch>(asset, colliders);
        require(prepared->prepare(pose, hit, 0.), "terrain support test launch");
        animation::checkTerrainHull(asset, prepared->fitted(), terrain);
        animation::checkBoxModel(asset, *prepared, terrain);
        if (std::getenv("WG_TERRAIN_BENCH"))
            animation::benchmarkBox(asset, *prepared, terrain);
    }
    animation::checkPreparedTerrain(asset, colliders, support, pose, hit, terrain);
    animation::benchmarkTerrain(asset, colliders, pose, hit, terrain);
    animation::checkRelaunchTime(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkReimpactRoll(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkReimpactTime(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkScenePoses(asset, colliders, recovery, recoverySupport, support, pose, hit, terrain);
    animation::checkSceneCancel(asset, colliders, recovery, recoverySupport, support, pose, hit, terrain);
    animation::checkOrdinaryPose(asset, support);
    animation::checkExitProjection(asset, support, pose);
    animation::checkExitTransaction(asset, support, pose);
    animation::checkHipChain(asset, pose);
    animation::benchmarkExit(asset, pose);
    animation::checkSceneExit(asset, support, pose);
    animation::checkExitBlend(asset, pose);
    animation::checkExitRecovery(asset, colliders, recovery, recoverySupport, support, pose, hit, terrain);
    animation::checkSessionLife(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkSessionStrike(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkImpactGroup(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkImpactPublish(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkReimpulse(asset, colliders, recovery, pose, hit, terrain);
    animation::checkConfirmedImpact(asset, colliders, recovery, recoverySupport, pose, hit, terrain);
    animation::checkSequenceContacts(asset, colliders, recovery, recoverySupport, support, pose, terrain,
                                     hit);
    auto rollA = std::make_unique<motion::RollSession>(asset, recovery);
    auto rollB = std::make_unique<motion::RollSession>(asset, recovery);
    auto launch = std::make_unique<motion::ImpactLaunch>(asset, colliders);
    const auto playerLinks = physics::bindLinks(asset, physics::ragdollSpecs);
    auto player = std::make_unique<motion::RollPlayer>(asset, recovery, recoverySupport, playerLinks);
    auto control = std::make_unique<motion::RollPlayer>(asset, recovery, recoverySupport, playerLinks);
    auto seq = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, recoverySupport);
    auto irregular = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, recoverySupport);
    auto brace = std::make_unique<motion::BracePose>(asset, playerLinks);
    auto generic = std::make_unique<motion::GenericRise>(asset, playerLinks, recoverySupport);
    std::vector<motion::JointMatrix> standing(asset.rig.jointCount());
    const auto before = allocation_test::calls;
    require(!cycle->start(0, pose, hit, 0.), "zero actor accepted");
    require(cycle->start(71, pose, hit, 0.) && cadence->start(71, pose, hit, 0.), "cycle start");
    require(cycle->ticks() == 0 && !cycle->complete() && cycle->actorPalette().data, "initial palette");
    const auto poseBytes = standing.size() * sizeof(motion::JointMatrix);
    std::memcpy(standing.data(), cycle->actorPalette().data, poseBytes);
    require(cycle->advance(nanoseconds(0), 150, terrain, flat, nullptr) && cycle->ticks() == 0,
            "pause advanced time");
    require(cycle->advance(seconds(1), 0, terrain, flat, nullptr) && cycle->ticks() == 0 &&
                cycle->pending() == 60,
            "debt dropped");
    require(cycle->advance(nanoseconds(0), 60, terrain, flat, nullptr) && cycle->ticks() == 60 &&
                cycle->pending() == 0,
            "debt not consumed");
    require(cycle->actorPalette().data && std::memcmp(standing.data(), cycle->actorPalette().data, poseBytes),
            "impact kept the standing pose");
    require(cycle->advance(milliseconds(1500), 90, terrain, flat, nullptr) && cycle->ticks() == 150 &&
                !cycle->complete() && cycle->actorPalette().data,
            "missing age-zero recovery pose");
    require(cycle->advance(milliseconds(4050), 243, terrain, flat, nullptr) && cycle->ticks() == 393 &&
                cycle->complete() && cycle->actorPalette().data,
            "recovery did not complete");
    for (int i = 0; i < 393; ++i) {
        const auto dt = nanoseconds((1000000000LL * (i + 1) + 59) / 60 - (1000000000LL * i + 59) / 60);
        require(cadence->advance(dt, 1, terrain, flat, nullptr) && cadence->ticks() == std::uint64_t(i + 1),
                "cadence step failed");
    }
    require(cadence->ticks() == 393 && cadence->complete(), "cadence not complete");
    const auto a = cycle->actorPalette(), b = cadence->actorPalette();
    require(a.id == b.id && a.origin == b.origin && a.count == b.count && a.data && b.data &&
                std::memcmp(a.data, b.data, a.count * sizeof(motion::JointMatrix)) == 0,
            "cadence changed final palette");
    // At 5x a 25 ms frame advances by 125 ms. Loading in the middle of
    // the authored rise must reconstruct this same palette in one call.
    require(cycle->start(71, pose, hit, 0.) && cadence->start(71, pose, hit, 0.), "restore cycle start");
    for (int i = 0; i < 36; ++i)
        require(cycle->advance(milliseconds(125), 8, terrain, flat, nullptr), "5x cycle failed");
    require(cadence->advance(milliseconds(4500), 270, terrain, flat, nullptr), "restore cycle failed");
    const auto continuous = cycle->actorPalette(), restored = cadence->actorPalette();
    require(cycle->ticks() == 270 && cadence->ticks() == 270 && !cycle->complete() && !cadence->complete() &&
                continuous.origin == restored.origin && continuous.data && restored.data &&
                continuous.count == standing.size() && restored.count == standing.size() &&
                std::memcmp(continuous.data, restored.data, poseBytes) == 0,
            "restored recovery differs from 5x playback");
    cycle->reset();
    require(!cycle->actorPalette().data && !cycle->complete() && cycle->ticks() == 0 && cycle->pending() == 0,
            "reset retained state");
    require(cycle->start(71, pose, hit, 0.), "restart failed");
    require(!cycle->advance(nanoseconds(-1), 1, terrain, flat, nullptr) && !cycle->actorPalette().data,
            "negative time did not invalidate");
    require(!cycle->advance(nanoseconds(0), 0, terrain, flat, nullptr) && !cycle->actorPalette().data,
            "invalidated cycle published a pose");
    require(cycle->start(71, pose, hit, 0.) && !cycle->advance(milliseconds(17), 1, {}, flat, nullptr) &&
                cycle->ticks() == 0 && cycle->pending() == 1 && !cycle->actorPalette().data,
            "missing terrain committed fall");
    require(cycle->start(71, pose, hit, 0., 1) && cycle->advance(seconds(10), 500, terrain, flat, nullptr) &&
                cycle->complete() && cycle->ticks() == 244 && !cycle->pending(),
            "did not cap excess simulation time");
    require(launch->prepare(pose, hit, 0.) && launch->ready(), "roll launch failed");
    physics::Bodies fallen{};
    require(physics::startFall(launch->fitted(), fallen), "roll fall start");
    physics::FallRest rest;
    while (rest.reason() == physics::RollReason::none && rest.ticks() <= 301) {
        require(physics::terrainStep(fallen, launch->fitted(), terrain, {0., -9.81, 0.}),
                "roll fall terrain");
        require(rest.step(fallen), "fall rest step");
    }
    require(rest.reason() != physics::RollReason::none, "fall never settled or timed out");
    require(rollA->start(pose, *launch, fallen) && rollB->start(pose, *launch, fallen), "roll start");
    const auto target = rollA->target().target;
    const double norm = std::hypot(std::hypot(target[0], target[1]), std::hypot(target[2], target[3]));
    require(std::isfinite(norm) && std::abs(norm - 1.) < 1e-8, "roll target not normalized");
    auto sameBodies = [](const physics::Bodies &left, const physics::Bodies &right) {
        for (std::size_t i = 0; i < left.size(); ++i)
            if (left[i].pose.center != right[i].pose.center ||
                left[i].pose.orientation != right[i].pose.orientation || left[i].linear != right[i].linear ||
                left[i].angular != right[i].angular)
                return false;
        return true;
    };
    const auto beforeInvalid = rollB->bodies();
    const auto clockBefore = rollB->drive().clock().ticks();
    require(!rollB->step({}, false) && rollB->drive().clock().ticks() == clockBefore &&
                sameBodies(beforeInvalid, rollB->bodies()),
            "invalid terrain changed roll state");
    unsigned rollTicks = 0;
    while (rollA->drive().clock().state() == physics::RollState::running && rollTicks < 451) {
        require(rollA->step(terrain) && rollB->step(terrain), "roll step failed");
        require(rollA->drive().clock().ticks() == rollB->drive().clock().ticks() &&
                    rollA->drive().clock().state() == rollB->drive().clock().state() &&
                    sameBodies(rollA->bodies(), rollB->bodies()),
                "invalid step changed subsequent roll");
        ++rollTicks;
    }
    const auto rollState = rollA->drive().clock().state();
    require(rollState == physics::RollState::aligned || rollState == physics::RollState::timeout,
            "roll did not finish");
    const double rollError = rollA->drive().error();
    require(std::isfinite(rollError), "invalid final roll error");
    require(rollState == physics::RollState::aligned
                ? (rollError < .45 && rollA->drive().speed() < .65 && rollA->drive().clock().quiet() >= 9)
                : (rollTicks >= 210 && rollTicks <= 300),
            "invalid terminal roll");
    require(!rollA->step(terrain) && sameBodies(rollA->bodies(), rollB->bodies()), "terminal roll advanced");
    require(player->start(pose, *launch, fallen) && control->start(pose, *launch, fallen), "player start");
    // Brace works in local bone space with a shared parent. Keep explicit copies
    // to check both input immutability and ownership of the bound transforms.
    const auto fallenPose = player->view();
    require(fallenPose.bones && fallenPose.count == pose.count && pose.count <= 80, "brace input pose");
    std::array<motion::Transform, 80> standingBones{}, fallenBones{}, beforeStanding{}, beforeFallen{};
    std::copy_n(pose.bones, pose.count, standingBones.data());
    std::copy_n(fallenPose.bones, pose.count, fallenBones.data());
    beforeStanding = standingBones;
    beforeFallen = fallenBones;
    motion::PoseView braceStanding{fallenPose.root, fallenPose.model, standingBones.data(), pose.count};
    motion::PoseView braceFallen{fallenPose.root, fallenPose.model, fallenBones.data(), pose.count};
    require(brace->bind(braceStanding, braceFallen), "brace bind failed");
    require(generic->start(braceStanding, braceFallen, flat, nullptr), "generic rise start");
    require(generic->ticks() == 0 && !generic->complete(), "generic age zero");
    require(
        std::memcmp(standingBones.data(), beforeStanding.data(), pose.count * sizeof(motion::Transform)) ==
                0 &&
            std::memcmp(fallenBones.data(), beforeFallen.data(), pose.count * sizeof(motion::Transform)) == 0,
        "brace mutated input");
    standingBones[0].v[0] += 100.;
    fallenBones[0].v[0] -= 100.;
    const auto genericHip = std::find(asset.jointNames.begin(), asset.jointNames.end(), "Hips");
    require(genericHip != asset.jointNames.end(), "generic Hips missing");
    const auto hipIndex = static_cast<std::size_t>(genericHip - asset.jointNames.begin());
    const auto fallenPalette = player->actorPalette(71);
    const auto entryPalette = generic->actorPalette(71);
    require(fallenPalette.data && entryPalette.data && hipIndex < fallenPalette.count &&
                hipIndex < entryPalette.count,
            "generic entry palette");
    double entryHipJump = 0.;
    for (std::size_t k = 0; k < 3; ++k) {
        const auto delta = entryPalette.origin[k] + entryPalette.data[hipIndex].v[12 + k] -
                           fallenPalette.origin[k] - fallenPalette.data[hipIndex].v[12 + k];
        entryHipJump += delta * delta;
    }
    entryHipJump = std::sqrt(entryHipJump);
    require(std::isfinite(entryHipJump), "generic Hips displacement invalid");
    const auto root = generic->view().root.v;
    auto verifyRise = [&](animation::Surface surface = flat) {
        const auto v = generic->view();
        const auto p = generic->actorPalette(71);
        require(v.bones && v.count == pose.count && v.root.v == root && p.data && p.count && p.id == 71,
                "generic pose or root invalid");
        for (std::size_t i = 0; i < v.count; ++i)
            for (double n : v.bones[i].v)
                require(std::isfinite(n), "generic bone nonfinite");
        for (std::size_t i = 0; i < p.count; ++i)
            for (float n : p.data[i].v)
                require(std::isfinite(n), "generic matrix nonfinite");
        double clearance = 0.;
        require(
            motion::riseClearance(recoverySupport, p.data, p.count, p.origin, surface, nullptr, clearance) &&
                clearance >= .01 - 1e-5,
            "generic support clearance");
    };
    verifyRise();
    for (unsigned i = 1; i <= 114; ++i) {
        require(generic->step(flat, nullptr) && generic->ticks() == i, "generic rise tick");
        verifyRise();
        if (i < 114)
            require(!generic->complete(), "generic rise ended early");
    }
    require(generic->complete(), "generic rise did not finish");
    require(standingBones[0].v[0] == beforeStanding[0].v[0] + 100. &&
                fallenBones[0].v[0] == beforeFallen[0].v[0] - 100.,
            "generic mutated borrowed input");
    standingBones = beforeStanding;
    fallenBones = beforeFallen;
    require(generic->start(braceStanding, braceFallen, flat, nullptr) && generic->ticks() == 0,
            "generic restart");
    require(!generic->step(nullptr, nullptr) && !generic->view().bones && !generic->actorPalette(71).data,
            "generic error exposed stale pose");
    require(generic->start(braceStanding, braceFallen, flat, nullptr) && generic->ticks() == 0,
            "generic restart after error");
    require(generic->start(braceStanding, braceFallen, slope, nullptr), "generic slope start");
    verifyRise(slope);
    auto missing = [](void *, double, double) { return std::numeric_limits<double>::quiet_NaN(); };
    require(!generic->step(missing, nullptr) && generic->ticks() == 0 && !generic->actorPalette(71).data,
            "generic consumed failed surface");
    for (unsigned i = 1; i <= 114; ++i) {
        require(generic->step(slope, nullptr) && generic->ticks() == i, "generic slope step");
        verifyRise(slope);
    }
    require(generic->complete(), "generic slope not complete");
    auto nearTransform = [](const motion::Transform &a, const motion::Transform &b, double limit) {
        double direct = 0., inverse = 0.;
        for (std::size_t k = 0; k < 10; ++k) {
            if (!std::isfinite(a.v[k]) || !std::isfinite(b.v[k]))
                return false;
            if (k >= 3 && k <= 6) {
                direct += (a.v[k] - b.v[k]) * (a.v[k] - b.v[k]);
                inverse += (a.v[k] + b.v[k]) * (a.v[k] + b.v[k]);
            } else if (std::abs(a.v[k] - b.v[k]) > limit)
                return false;
        }
        return std::min(direct, inverse) <= limit * limit * 4;
    };
    const auto startBrace = brace->sample(0.);
    require(startBrace.bones && startBrace.count == pose.count, "brace start unavailable");
    for (std::size_t i = 0; i < pose.count; ++i)
        require(nearTransform(startBrace.bones[i], beforeFallen[i], 1e-6), "brace start not fallen");
    std::array<motion::Transform, 80> left{}, middle{}, right{};
    const double pivot = .42 * 1.9;
    auto captureBrace = [&](double t, std::array<motion::Transform, 80> &out) {
        const auto v = brace->sample(t);
        require(v.bones && v.count == pose.count, "brace sample unavailable");
        std::copy_n(v.bones, v.count, out.data());
    };
    captureBrace(pivot - 1e-6, left);
    captureBrace(pivot, middle);
    captureBrace(pivot + 1e-6, right);
    bool different = false;
    for (std::size_t i = 0; i < pose.count; ++i) {
        require(nearTransform(left[i], middle[i], 1e-4) && nearTransform(right[i], middle[i], 1e-4),
                "brace discontinuity at crouch");
        different |= !nearTransform(middle[i], beforeFallen[i], 1e-5) &&
                     !nearTransform(middle[i], beforeStanding[i], 1e-5);
    }
    require(different, "brace interpolation did not change");
    const auto endBrace = brace->sample(1.9);
    require(endBrace.bones && endBrace.count == pose.count, "brace end unavailable");
    for (std::size_t i = 0; i < pose.count; ++i)
        require(nearTransform(endBrace.bones[i], beforeStanding[i], 1e-6), "brace end not standing");
    require(seq->start(71, pose, hit, 0.) && irregular->start(71, pose, hit, 0.), "sequence start");
    // Invalidate the input borrow after both players have taken their own state.
    require(!sampler.sampleAction(71, "invalid-clip", 0., 2., 3., 0., flat, nullptr),
            "borrow invalidation fixture");
    require(!sampler.launchPose().bones, "original pose remains borrowed");
    const auto hipIt = std::find(asset.jointNames.begin(), asset.jointNames.end(), "Hips");
    require(hipIt != asset.jointNames.end(), "Hips joint missing");
    const auto hip = static_cast<std::size_t>(hipIt - asset.jointNames.begin());
    std::array<std::array<double, 3>, 80> previous{};
    std::size_t joints = 0;
    double maxJump = 0., hipJump = 0.;
    auto samplePlayers = [&](bool transition) {
        const auto a = player->actorPalette(71), b = control->actorPalette(71);
        require(a.id == 71 && b.id == 71 && a.data && b.data && a.count == b.count &&
                    a.count <= previous.size() && hip < a.count && a.origin == b.origin &&
                    std::memcmp(a.data, b.data, a.count * sizeof(motion::JointMatrix)) == 0,
                "borrow affected player palette");
        for (std::size_t i = 0; i < a.count; ++i) {
            std::array<double, 3> point{};
            for (std::size_t k = 0; k < 3; ++k) {
                point[k] = a.origin[k] + a.data[i].v[12 + k];
                require(std::isfinite(point[k]), "nonfinite world joint");
            }
            if (joints) {
                const double distance = std::hypot(point[0] - previous[i][0], point[1] - previous[i][1],
                                                   point[2] - previous[i][2]);
                maxJump = std::max(maxJump, distance);
                if (transition && i == hip)
                    hipJump = distance;
            }
            previous[i] = point;
        }
        joints = a.count;
    };
    samplePlayers(false);
    unsigned playerTicks = 0;
    while (player->session().drive().clock().state() == physics::RollState::running && playerTicks < 451) {
        require(player->step(terrain) && control->step(terrain), "player roll step failed");
        samplePlayers(false);
        ++playerTicks;
    }
    require(player->session().drive().clock().state() == physics::RollState::aligned &&
                control->session().drive().clock().state() == physics::RollState::aligned,
            "player roll did not align");
    const auto old = player->actorPalette(71);
    std::array<motion::JointMatrix, 80> beforeRise{};
    std::copy_n(old.data, old.count, beforeRise.data());
    require(player->beginRise(flat, nullptr) && control->beginRise(flat, nullptr), "begin rise failed");
    samplePlayers(true);
    const auto now = player->actorPalette(71);
    const auto riseOrigin = now.origin;
    std::array<motion::JointMatrix, 80> riseReference{};
    require(now.count <= riseReference.size(), "rise palette too large");
    std::copy_n(now.data, now.count, riseReference.data());
    require(old.count == now.count, "joint count changed on transition");
    double matrixJump = 0;
    for (std::size_t j = 0; j < now.count; ++j)
        for (int k = 0; k < 16; ++k) {
            const bool position = k >= 12 && k <= 14;
            const double a = beforeRise[j].v[k] + (position ? old.origin[k - 12] : 0.);
            const double b = now.data[j].v[k] + (position ? now.origin[k - 12] : 0.);
            require(std::isfinite(a) && std::isfinite(b), "invalid transition");
            matrixJump = std::max(matrixJump, std::abs(a - b));
        }
    require(matrixJump < 1e-5, "world palette discontinuity on rise");
    require(hipJump < 1e-5, "Hips discontinuity at rise transition");
    for (unsigned i = 0; i < 243; ++i) {
        require(player->riseStep(flat, nullptr) && control->riseStep(flat, nullptr), "rise step failed");
        samplePlayers(false);
    }
    require(seq->advance(nanoseconds(0), 0, terrain, flat, nullptr) && seq->ticks() == 0,
            "sequence pause changed clock");
    bool checkedRise = false;
    unsigned ticks = 0;
    while (!seq->complete() && ticks < 1500) {
        for (unsigned j = 0; j < 6 && !seq->complete(); ++j) {
            const auto dt =
                nanoseconds((1000000000LL * (ticks + 1) + 59) / 60 - (1000000000LL * ticks + 59) / 60);
            require(seq->advance(dt, 1, terrain, flat, nullptr), "sequence tick failed");
            ++ticks;
            if (!checkedRise && seq->phase() == motion::ImpactPhase::rising) {
                const auto p = seq->actorPalette();
                require(
                    p.id == 71 && p.data && p.count == now.count && p.origin == riseOrigin &&
                        std::memcmp(p.data, riseReference.data(), p.count * sizeof(motion::JointMatrix)) == 0,
                    "sequence differs from reference rise start");
                checkedRise = true;
            }
        }
        require(irregular->advance(milliseconds(100), 2, terrain, flat, nullptr), "irregular advance failed");
        while (irregular->pending() && !irregular->complete())
            require(irregular->advance(nanoseconds(0), 2, terrain, flat, nullptr), "debt drain failed");
        require(seq->ticks() == irregular->ticks() && seq->phase() == irregular->phase() &&
                    seq->fallTicks() == irregular->fallTicks() && seq->rollTicks() == irregular->rollTicks(),
                "cadence changed sequence state");
        const auto one = seq->actorPalette(), two = irregular->actorPalette();
        require(one.id == two.id && one.data && two.data && one.count == two.count &&
                    one.origin == two.origin &&
                    std::memcmp(one.data, two.data, one.count * sizeof(motion::JointMatrix)) == 0,
                "cadence changed sequence palette");
    }
    require(seq->complete() && checkedRise && seq->phase() == motion::ImpactPhase::complete &&
                seq->fallTicks() == rest.ticks() && seq->rollTicks() == playerTicks,
            "sequence did not match fall and roll reference");
    const auto final = seq->actorPalette(), playerFinal = player->actorPalette(71);
    require(final.id == playerFinal.id && final.data && playerFinal.data &&
                final.count == playerFinal.count && final.origin == playerFinal.origin &&
                std::memcmp(final.data, playerFinal.data, final.count * sizeof(motion::JointMatrix)) == 0,
            "sequence differs from reference recovery");
    require(!player->riseStep(flat, nullptr), "rise exceeded 243 steps");
    seq->reset();
    require(seq->phase() == motion::ImpactPhase::empty && !seq->actorPalette().data && !seq->ticks(),
            "sequence reset retained state");
    require(sampler.sampleAction(71, "Walking", duration * .23, 2., 3., 0., flat, nullptr),
            "sequence restart standing sample");
    const auto restartPose = sampler.launchPose();
    require(seq->start(71, restartPose, hit, 0.), "sequence restart failed");
    require(!seq->advance(nanoseconds(-1), 1, terrain, flat, nullptr) &&
                seq->phase() == motion::ImpactPhase::failed && !seq->actorPalette().data,
            "sequence invalid time was not rejected");
    require(seq->start(71, restartPose, hit, 0.) && seq->phase() == motion::ImpactPhase::falling,
            "sequence did not restart after error");
    require(allocation_test::calls == before, "cycle tick allocated");
    std::cout << asset.species << " generic_entry_hips_jump=" << entryHipJump << "\n";
    std::cout << asset.species << " player_roll_ticks=" << playerTicks << " max_world_joint_jump=" << maxJump
              << " world_matrix_transition=" << matrixJump << " hips_transition=" << hipJump << "\n";
    std::cout << asset.species << " fallReason=" << int(rest.reason())
              << " roll=" << (rollState == physics::RollState::aligned ? "aligned" : "timeout")
              << " ticks=" << rollTicks << " error=" << rollError << "\n";
}
static void check(const fs::path &directory, const std::string &name) {
    const auto asset = animation::loadMotionFile(directory / (name + ".wgm2"));
    const auto support = animation::loadSupportFile(directory / (name + ".wgs1"));
    const auto bytes =
        animation::motion_file_detail::readBounded(directory / (name + ".wgc1"), 72 + 32 + 4096 * 36);
    const auto colliders = physics::readColliders(bytes.data(), bytes.size());
    motion::AnimalSampler sampler(asset, support);
    motion::ImpactLaunch launch(asset, colliders);
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> evaluated(asset.rig.jointCount());
    const double x = 2., z = 3., yaw = .37, y = slope(nullptr, x, z);
    physics::Hit hit{10.1,
                     {x + .38, y + .5, z + .24},
                     {std::cos(yaw) * .9682458366, -.25, -std::sin(yaw) * .9682458366},
                     y,
                     2.};
    const auto before = allocation_test::calls;
    for (const char *clip : {"Walking", "Running"}) {
        const double duration = animation::actionDuration(name, clip);
        require(std::isfinite(duration) && duration > 0, "missing duration");
        for (int i = 0; i < 8; ++i) {
            require(sampler.sampleAction(71, clip, duration * (.1 + .1 * i), x, z, yaw, slope, nullptr),
                    "sampleAction failed");
            const auto pose = sampler.launchPose();
            const auto palette = sampler.actorPalette();
            require(pose.bones && pose.count == asset.rig.boneCount() && palette.id == 71 &&
                        palette.count == evaluated.size(),
                    "missing standing pose");
            require(std::abs(pose.root.v[0] - x) < 1e-8 && std::abs(pose.root.v[1] - y) < 1e-8 &&
                        std::abs(pose.root.v[2] - z) < 1e-8,
                    "incorrect world root");
            require(
                asset.rig.evaluate(pose, scratch.data(), scratch.size(), evaluated.data(), evaluated.size()),
                "standing evaluation failed");
            for (std::size_t j = 0; j < evaluated.size(); ++j)
                for (std::size_t k = 0; k < 16; ++k)
                    require(std::isfinite(evaluated[j].v[k]) && std::isfinite(palette.data[j].v[k]) &&
                                std::abs(evaluated[j].v[k] - palette.data[j].v[k]) < 2e-5f,
                            "launch pose differs from drawn palette");
            require(launch.prepare(pose, hit, yaw) && launch.ready(), "launch preparation failed");
            const auto &links = launch.links();
            const auto &frame = launch.frame();
            const auto &fitted = launch.fitted();
            physics::Bodies bodies{};
            require(physics::startFall(fitted, bodies), "cannot start articulated bodies from action");
            require(links.size() == 14 && frame.size() == 14 && fitted.volumes.size() == 14,
                    "wrong body count");
            for (std::size_t b = 0; b < 14; ++b) {
                require(links[b].bone < asset.rig.nodeCount() && std::isfinite(frame[b].length) &&
                            frame[b].length > 0 && std::isfinite(fitted.launch.parts[b].radius) &&
                            fitted.launch.parts[b].radius > 0 &&
                            (fitted.volumes[b].samples == 0 ||
                             (fitted.volumes[b].samples >= 8 && fitted.volumes[b].radius > 0)),
                        "invalid real body");
                for (double v : frame[b].start)
                    require(std::isfinite(v), "invalid body position");
            }
        }
        require(!sampler.sampleAction(71, "invalid-clip", 0., x, z, yaw, slope, nullptr),
                "invalid action accepted");
        require(!sampler.launchPose().bones, "failed sampling retained borrowed pose");
        require(sampler.sampleAction(71, clip, duration * .23, x, z, yaw, slope, nullptr), "retry failed");
        auto bad = hit;
        bad.intensity = std::numeric_limits<double>::quiet_NaN();
        require(!launch.prepare(sampler.launchPose(), bad, yaw) && !launch.ready(), "bad impact accepted");
        motion::ImpactHistory history;
        require(sampler.sampleAction(71, clip, duration * .23, x, z, yaw, slope, nullptr, &history, &hit,
                                     10.195, .8),
                "impact sample failed");
        require(!sampler.launchPose().bones, "impact retained standing pose");
    }
    require(allocation_test::calls == before, "allocation during launch loop");
    checkCycle(directory, asset, support, colliders);
    std::cout << name << " launch pose and 14 bodies passed\n";
}
int main(int argc, char **argv) {
    if (argc != 2) {
        std::cerr << "Usage: impact-launch-test motion-packs-directory\n";
        return 2;
    }
    try {
        wild::animation::checkDistinctHull();
        const auto directory = fs::u8path(argv[1]);
        for (const char *name : {"warthog", "lion", "rhino", "hyena", "buffalo"})
            check(directory, name);
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "impact-launch-test: " << e.what() << '\n';
        return 1;
    }
}
