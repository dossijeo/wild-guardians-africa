#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <filesystem>
#include "live-pipe.h"
#include "motion/live-hit.h"
#include "motion/live-animal.h"
#include "motion/impact-owner.h"
#include "motion/impact-tracker.h"
#include "motion/impact-presentation.h"
#include "motion/observed-impact-drive.h"
#include "animation/tests/impact-trace.h"
#include "animation/tests/campaign-impact-check.h"
#include "animation/tests/raid-observations.h"
#include "animation/tests/raid-stream.h"
#include "animation/tests/raid-profile-check.h"
#include "motion/animal-sampler.h"
#include "motion/impact-launch.h"
#include "motion/impact-cycle.h"
#include "motion/roll-session.h"
#include "motion/roll-player.h"
#include "motion/impact-sequence.h"
#include "motion/palette-exchange.h"
#include <memory>
#include <cstring>
#include <cstdlib>
#include "motion/roll-root.h"
#include "animation/tests/recovery-file.h"
#include "animation/tests/count-new.h"
#include <chrono>
#include "animation/motion-file.h"
#include "physics/fall.h"
#include "world-frame.h"
#include <json.hpp>
#include <charconv>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
using Json = nlohmann::json;
static void check(bool condition, const char *why) {
    if (!condition)
        throw std::runtime_error(why);
}
static Json request(LivePipe &pipe, const Json &input) {
    pipe.send(input.dump());
    const auto deadline = SDL_GetTicks() + 45000;
    std::string text;
    while (!pipe.poll(text)) {
        if (SDL_GetTicks() >= deadline)
            throw std::runtime_error("LivePipe timeout");
        SDL_Delay(1);
    }
    auto result = Json::parse(text);
    if (result.contains("error"))
        throw std::runtime_error(result.at("error").dump());
    return result;
}
static const Json &nativeActor(const Json &view, const std::string &id) {
    for (const auto &a : view.at("actors"))
        if (a.is_object() && a.value("id", std::string{}) == id)
            return a;
    throw std::runtime_error("Native ordinary actor missing or replaced by physical tuple");
}
static const Json &standardActor(const Json &view, const std::string &id) {
    for (const auto &a : view.at("actors"))
        if (a.is_array() && !a.empty() && a.at(0) == id)
            return a;
    throw std::runtime_error("Standard actor missing");
}
static void noPhysical(const Json &view, const std::string &id) {
    for (const auto &p : view.at("palettes"))
        check(p.at(0) != id, "Target has physical palette");
}
static std::uint64_t numericId(const std::string &id) {
    check(id.rfind("animal-", 0) == 0, "Unexpected animal id");
    std::uint64_t value = 0;
    const auto p = std::from_chars(id.data() + 7, id.data() + id.size(), value);
    check(p.ec == std::errc{} && p.ptr == id.data() + id.size() && value > 0, "Invalid animal id");
    return value;
}
static void checkNativeLaunch(const std::string &snapshot, const std::filesystem::path &packs,
                              const Json &row, double at, const wild::motion::LiveHit &hit,
                              const wild::animation::ImpactTrace &trace,
                              const wild::animation::RaidObservations &raidTrace,
                              const wild::motion::ImpactTracker &entryTracker,
                              const std::vector<Json> &driveViews) {
    using namespace wild;
    WorldActor actor;
    check(motion::decodeLiveAnimal(row, at, actor) && actor.sampleId == hit.id, "Native launch identity");
    const auto saved = Json::parse(snapshot);
    check(saved.at("seed") == "712" && saved.at("biome") == "sabana", "Unexpected terrain fixture");
    Campaign campaign;
    campaign.seed = "712";
    campaign.biome = 0;
    campaign.culture = 0;
    campaign.snapshot = snapshot;
    WorldFrame frame = generateWorld(campaign);
    motion::checkCampaignImpact(packs, row, at, hit.hit.at, frame, std::getenv("WG_EXPORT_CAMPAIGN_IMPACT"));
    auto surface = [](void *ctx, double x, double z) -> double {
        return static_cast<const WorldFrame *>(ctx)->heightAt(static_cast<float>(x), static_cast<float>(z));
    };
    auto asset = animation::loadMotionFile(packs / (actor.model + ".wgm2"));
    auto support = animation::loadSupportFile(packs / (actor.model + ".wgs1"));
    const auto bytes =
        animation::motion_file_detail::readBounded(packs / (actor.model + ".wgc1"), 72 + 32 + 4096 * 36);
    const auto colliders = physics::readColliders(bytes.data(), bytes.size());
    motion::AnimalSampler sampler(asset, support);
    motion::ImpactHistory history;
    check(at >= hit.key && at < hit.hit.at && hit.hit.at - at <= .051, "Missing pre-contact sample");
    check(sampler.sampleAction(actor.sampleId, motion::actionName(actor.clip), actor.time, actor.x, actor.z,
                               actor.yaw, surface, &frame, &history, &hit.hit, at, hit.radius, hit.key),
          "Native launch pose failed");
    const auto pose = sampler.launchPose();
    check(pose.bones && pose.count, "Native launch pose missing");
    motion::ImpactLaunch launch(asset, colliders);
    check(launch.prepare(pose, hit.hit, actor.yaw) && launch.ready(), "Native launch preparation failed");
    physics::Bodies bodies{};
    check(physics::startFall(launch.fitted(), bodies), "Native launch start failed");
    std::vector<physics::TerrainTile> tiles;
    for (const auto &chunk : frame.chunks)
        tiles.push_back({chunk.cx, chunk.cz, chunk.heights.data(), chunk.heights.size()});
    const physics::TerrainView terrain{tiles.data(), tiles.size()};
    physics::BodySnapshot first{}, last{};
    check(physics::fallSnapshot(bodies, first), "Initial native fall snapshot failed");
    physics::FallRest fallRest;
    for (int i = 0; i < 23; ++i)
        check(physics::terrainStep(bodies, launch.fitted(), terrain, {0, -9.81, 0}) && fallRest.step(bodies),
              "Native fall step failed");
    check(physics::fallSnapshot(bodies, last), "Final native fall snapshot failed");
    bool moved = false;
    for (std::size_t i = 0; i < first.size(); ++i)
        for (int k = 0; k < 3; ++k) {
            check(std::isfinite(last[i].center[k]), "Nonfinite native fall");
            moved |= std::abs(last[i].center[k] - first[i].center[k]) > 1e-8;
        }
    check(moved, "Native fall did not move");
    std::cout << "native_fall id=" << hit.id << " steps=23\n";
    const auto recovery = animation::loadRecovery(asset, packs);
    const auto recoverySupport = animation::loadSupportFile(packs / (actor.model + ".recovery.wgs1"));
    // Compare the adapter against the already validated C++ pose from the same
    // pre-contact source. The session owns no campaign authority.
    motion::AnimalSampler adapterSampler(asset, support);
    auto adapterOwner = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, recoverySupport);
    const motion::ImpactSlot adapterSlots[] = {{asset.species, adapterOwner.get()}};
    motion::ImpactSession adapterSession(adapterSlots, 1);
    check(entryTracker.owner().id == hit.id && entryTracker.owner().since == trace.since &&
              entryTracker.sourceTime() == at && entryTracker.source() == row,
          "Adapter owner or source mismatch");
    check(motion::startObservedImpact(adapterSession, entryTracker, adapterSampler, surface, &frame),
          "Observed impact adapter failed");
    check(adapterSession.find(hit.id) == adapterOwner.get() && adapterOwner->active() &&
              adapterOwner->confirmedAt() == trace.since &&
              adapterOwner->sequence().phase() == motion::ImpactPhase::falling &&
              adapterOwner->sequence().ticks() == 0,
          "Adapter owner or start time mismatch");
    const auto adapterPalette = adapterOwner->sequence().actorPalette();
    const auto baselinePalette = sampler.actorPalette();
    check(adapterPalette.id == hit.id && baselinePalette.id == hit.id && adapterPalette.data &&
              baselinePalette.data && adapterPalette.count == baselinePalette.count,
          "Adapter initial palette missing");
    for (int k = 0; k < 3; ++k)
        check(std::abs(adapterPalette.origin[k] - baselinePalette.origin[k]) <= 1e-8,
              "Adapter initial origin mismatch");
    for (std::size_t j = 0; j < adapterPalette.count; ++j)
        for (int k = 0; k < 16; ++k)
            check(std::isfinite(adapterPalette.data[j].v[k]) &&
                      std::abs(adapterPalette.data[j].v[k] - baselinePalette.data[j].v[k]) <= 2e-5,
                  "Adapter initial palette mismatch");
    check(!motion::startObservedImpact(adapterSession, entryTracker, adapterSampler, surface, &frame) &&
              adapterSession.group().size() == 1, "Adapter accepted duplicate owner");
    check(adapterSession.release(hit.id) && !adapterSession.find(hit.id), "Adapter release failed");
    std::cout << "OBSERVED_IMPACT_START id=" << hit.id << " source=" << at << " since=" << trace.since
              << " matrices=" << adapterPalette.count << '\n';
    {
        auto driveOwner =
            std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, recoverySupport);
        motion::AnimalSampler driveSampler(asset, support);
        const motion::ImpactSlot driveSlots[] = {{asset.species, driveOwner.get()}};
        motion::ImpactSession driveSession(driveSlots, 1);
        motion::ObservedImpactDrive drive(driveSession, driveSampler);
        check(!driveViews.empty(), "Missing observed drive input");
        auto replayTracker = entryTracker;
        check(drive.observe(motion::OwnerEvent::entered, replayTracker, hit.id,
                            driveViews.front().at("elapsed").get<double>(), 2, terrain, surface, &frame),
              "Observed drive entry failed");
        std::size_t published = 0, recovering = 0;
        for (std::size_t i = 0; i < driveViews.size(); ++i) {
            const auto &view = driveViews[i];
            const double t = view.at("elapsed").get<double>();
            if (i) {
                const auto event = replayTracker.observe(view, hit.id);
                check(event == motion::OwnerEvent::active || event == motion::OwnerEvent::released,
                      "Observed drive replay event invalid");
                check(drive.observe(event, replayTracker, hit.id, t, 2, terrain, surface, &frame),
                      "Observed drive replay failed");
                if (event == motion::OwnerEvent::released) {
                    check(!drive.palette().data, "Released drive retained pose");
                    break;
                }
            }
            if (i == 0) {
                motion::ImpactTracker unrelated;
                check(!drive.observe(motion::OwnerEvent::released, unrelated, hit.id, t, 2, terrain, surface,
                                     &frame) &&
                          driveSession.find(hit.id) && !drive.palette().data,
                      "Unrelated release accepted");
                check(drive.drain(t, 2, terrain, surface, &frame),
                      "Observed drive failed after rejected release");
            }
            unsigned drains = 0;
            while (!driveSession.group().ready()) {
                check(++drains < 4096 && drive.drain(t, 2, terrain, surface, &frame),
                      "Observed drive debt failed");
            }
            const auto sample = drive.palette();
            check(sample.id == hit.id && sample.data && sample.count == asset.rig.jointCount(),
                  "Observed drive palette missing");
            for (double v : sample.origin)
                check(std::isfinite(v), "Observed drive origin nonfinite");
            for (std::size_t j = 0; j < sample.count; ++j)
                for (float v : sample.data[j].v)
                    check(std::isfinite(v), "Observed drive matrix nonfinite");
            ++published;
            const auto phase = driveOwner->sequence().phase();
            if (phase == motion::ImpactPhase::rising || phase == motion::ImpactPhase::generic ||
                phase == motion::ImpactPhase::complete)
                ++recovering;
        }
        check(published > 1 && recovering && !drive.palette().data && !driveSession.find(hit.id),
              "Observed drive lifecycle incomplete");
        std::cout << "OBSERVED_DRIVE palettes=" << published << " recovery=" << recovering << '\n';
    }
    animation::checkImpactTrace(trace, asset, colliders, recovery, recoverySupport, pose, hit, actor.yaw,
                                terrain, surface, &frame);
    animation::checkRaidStream(raidTrace, asset, colliders, recovery, recoverySupport, support, pose, hit,
                               actor.yaw, trace.since, terrain, surface, &frame);
    motion::ImpactCycle regular(asset, colliders, recovery, recoverySupport);
    motion::ImpactCycle irregular(asset, colliders, recovery, recoverySupport);
    const std::size_t joints = asset.rig.jointCount();
    std::vector<motion::JointMatrix> reference(394 * joints);
    std::array<std::array<double, 3>, 394> origins{};
    auto store = [&](std::size_t index, const motion::ActorPalette &pal) {
        check(pal.id == hit.id && pal.data && pal.count == joints, "Invalid cycle palette");
        for (int k = 0; k < 3; ++k) {
            check(std::isfinite(pal.origin[k]), "Invalid cycle origin");
            origins[index][k] = pal.origin[k];
        }
        for (std::size_t j = 0; j < joints; ++j)
            for (std::size_t k = 0; k < 16; ++k) {
                check(std::isfinite(pal.data[j].v[k]), "Invalid cycle matrix");
                reference[index * joints + j].v[k] = pal.data[j].v[k];
            }
    };
    auto compare = [&](std::size_t index, const motion::ActorPalette &pal) {
        check(index < origins.size() && pal.id == hit.id && pal.data && pal.count == joints,
              "Invalid comparison palette");
        for (int k = 0; k < 3; ++k)
            check(pal.origin[k] == origins[index][k], "Cycle origin differs");
        for (std::size_t j = 0; j < joints; ++j)
            for (std::size_t k = 0; k < 16; ++k)
                check(std::isfinite(pal.data[j].v[k]) &&
                          pal.data[j].v[k] == reference[index * joints + j].v[k],
                      "Cycle palette differs");
    };
    const auto samplerPalette = sampler.actorPalette();
    check(samplerPalette.id == hit.id && samplerPalette.count == joints, "Sampler continuity source missing");
    struct RestRecord {
        std::uint64_t ticks, quiet;
        double speed;
        bool settled;
        physics::RollReason reason;
    };
    std::array<RestRecord, 394> restReference{};
    auto restRecord = [](const physics::FallRest &r) {
        return RestRecord{r.ticks(), r.quietTicks(), r.speed(), r.settled(), r.reason()};
    };
    const auto startCalls = allocation_test::calls;
    check(regular.start(hit.id, pose, hit.hit, actor.yaw, 150), "Regular cycle start failed");
    auto initial = regular.actorPalette();
    check(initial.id == samplerPalette.id && initial.count == samplerPalette.count,
          "Cycle continuity identity");
    for (int k = 0; k < 3; ++k)
        check(std::abs(initial.origin[k] - samplerPalette.origin[k]) < 1e-8, "Cycle initial origin");
    for (std::size_t j = 0; j < joints; ++j)
        for (int k = 0; k < 16; ++k)
            check(std::abs(initial.data[j].v[k] - samplerPalette.data[j].v[k]) < 1e-5, "Cycle initial pose");
    store(0, initial);
    restReference[0] = restRecord(regular.rest());
    check(regular.rest().ticks() == 0, "Rest not reset");
    std::int64_t elapsedNs = 0;
    for (std::uint64_t t = 1; t <= 393; ++t) {
        const auto target = static_cast<std::int64_t>((t * 1000000000ull + 59) / 60);
        check(regular.advance(std::chrono::nanoseconds(target - elapsedNs), 4, terrain, surface, &frame),
              "Regular cycle step");
        elapsedNs = target;
        check(regular.ticks() == t && regular.pending() == 0, "Regular tick mismatch");
        store(static_cast<std::size_t>(t), regular.actorPalette());
        const auto rr = restRecord(regular.rest());
        check(rr.ticks == std::min<std::uint64_t>(t, 150) && rr.quiet <= rr.ticks &&
                  std::isfinite(rr.speed) && rr.speed >= 0,
              "Invalid rest observation");
        restReference[static_cast<std::size_t>(t)] = rr;
    }
    check(elapsedNs == 6550000000ll && regular.complete(), "Cycle duration");
    check(irregular.start(hit.id, pose, hit.hit, actor.yaw, 150), "Irregular cycle start failed");
    auto compareRest = [&](std::size_t tick) {
        const auto &want = restReference[tick];
        const auto got = restRecord(irregular.rest());
        check(got.ticks == want.ticks && got.quiet == want.quiet && got.settled == want.settled &&
                  got.reason == want.reason && std::abs(got.speed - want.speed) < 1e-10,
              "Rest cadence differs");
    };
    compare(0, irregular.actorPalette());
    compareRest(0);
    const std::int64_t segments[] = {83000000, 7000000, 41000000, 19000000};
    elapsedNs = 0;
    std::size_t turn = 0;
    while (elapsedNs < 6550000000ll) {
        const auto delta = std::min<std::int64_t>(segments[turn++ % 4], 6550000000ll - elapsedNs);
        check(irregular.advance(std::chrono::nanoseconds(delta), 4, terrain, surface, &frame),
              "Irregular cycle step");
        elapsedNs += delta;
        compare(static_cast<std::size_t>(irregular.ticks()), irregular.actorPalette());
        compareRest(static_cast<std::size_t>(irregular.ticks()));
        while (irregular.pending()) {
            const auto prior = irregular.pending();
            check(irregular.advance(std::chrono::nanoseconds(0), 4, terrain, surface, &frame),
                  "Debt drain failed");
            check(irregular.pending() < prior, "Stalled debt");
            compare(static_cast<std::size_t>(irregular.ticks()), irregular.actorPalette());
            compareRest(static_cast<std::size_t>(irregular.ticks()));
        }
    }
    check(irregular.ticks() == 393 && irregular.complete() && irregular.pending() == 0, "Irregular duration");
    check(allocation_test::calls == startCalls, "Cycle allocated on test thread");
    motion::ImpactCycle restRun(asset, colliders, recovery, recoverySupport);
    check(restRun.start(hit.id, pose, hit.hit, actor.yaw, 302), "Rest cycle start failed");
    std::int64_t restNs = 0;
    while (restRun.ticks() < 301 && restRun.rest().reason() == physics::RollReason::none) {
        const auto prior = restRun.ticks();
        const auto target = static_cast<std::int64_t>(((restRun.ticks() + 1) * 1000000000ull + 59) / 60);
        check(restRun.advance(std::chrono::nanoseconds(target - restNs), 4, terrain, surface, &frame),
              "Rest cycle step failed");
        restNs = target;
        const auto &r = restRun.rest();
        check(restRun.ticks() == prior + 1 && r.ticks() == restRun.ticks() && r.quietTicks() <= r.ticks() &&
                  std::isfinite(r.speed()) && r.speed() >= 0,
              "Invalid extended rest state");
    }
    const auto reason = restRun.rest().reason();
    check((reason == physics::RollReason::settled && restRun.ticks() >= 56 && restRun.rest().settled()) ||
              (reason == physics::RollReason::timeout && restRun.ticks() == 301),
          "Rest observation ended early");
    std::cout << "native_rest ticks=" << restRun.rest().ticks() << " quiet=" << restRun.rest().quietTicks()
              << " speed=" << restRun.rest().speed() << " reason=" << static_cast<int>(reason) << '\n';
    const auto observerCalls = allocation_test::calls;
    while (fallRest.reason() == physics::RollReason::none && fallRest.ticks() < 301) {
        check(physics::terrainStep(bodies, launch.fitted(), terrain, {0, -9.81, 0}) && fallRest.step(bodies),
              "Extended fall failed");
    }
    check(fallRest.reason() != physics::RollReason::none && fallRest.ticks() == restRun.rest().ticks() &&
              fallRest.reason() == restRun.rest().reason(),
          "Rest transition differs from cycle");
    check(allocation_test::calls == observerCalls, "Fall observation allocated");
    motion::RollSession roll(asset, recovery);
    const auto rollCalls = allocation_test::calls;
    check(roll.start(pose, launch, bodies), "Roll start failed");
    while (roll.drive().clock().state() == physics::RollState::running) {
        const auto prior = roll.drive().clock().ticks();
        check(prior < 450, "Roll exceeded limit");
        check(roll.step(terrain, false), "Roll step failed");
        const auto &drive = roll.drive();
        check(drive.clock().ticks() == prior + 1 && std::isfinite(drive.error()) && drive.error() >= 0 &&
                  std::isfinite(drive.speed()) && drive.speed() >= 0,
              "Invalid roll observation");
        physics::BodySnapshot rolling{};
        check(physics::fallSnapshot(roll.bodies(), rolling), "Invalid rolling pose");
    }
    const auto &drive = roll.drive();
    const auto result = drive.clock().state();
    check(result == physics::RollState::aligned || result == physics::RollState::timeout,
          "Missing roll result");
    if (result == physics::RollState::aligned)
        check(drive.clock().quiet() >= 9 && drive.error() < .45 && drive.speed() < .65, "Invalid alignment");
    else
        check(drive.clock().ticks() >= 210, "Premature roll timeout");
    check(allocation_test::calls == rollCalls, "Roll allocated on test thread");
    std::cout << "native_roll result=" << (result == physics::RollState::aligned ? "aligned" : "timeout")
              << " ticks=" << drive.clock().ticks() << " error=" << drive.error() << '\n';
    motion::RollPlayer player(asset, recovery, recoverySupport, launch.links());
    check(player.start(pose, launch, bodies), "Roll player start failed");
    auto sequenceA = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, recoverySupport);
    auto sequenceB = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, recoverySupport);
    motion::PaletteExchange exchangeA(1, joints), exchangeB(1, joints);
    check(sequenceA->start(hit.id, pose, hit.hit, actor.yaw) &&
              sequenceB->start(hit.id, pose, hit.hit, actor.yaw),
          "Impact sequence start failed");
    std::vector<motion::JointMatrix> shadowScratch(joints);
    check(!sequenceA->project(surface, &frame, shadowScratch.data(), joints - 1).data,
          "Short scratch accepted");
    check(!sequenceA->project(nullptr, &frame, shadowScratch.data(), joints).data,
          "Missing surface accepted");
    double maxShift = 0;
    std::uint64_t sequenceTick = 0;
    std::int64_t sequenceNs = 0;
    auto advanceSequences = [&] {
        const auto next = static_cast<std::int64_t>(((sequenceTick + 1) * 1000000000ull + 59) / 60);
        const auto dt = std::chrono::nanoseconds(next - sequenceNs);
        check(sequenceA->advance(dt, 1, terrain, surface, &frame, false) &&
                  sequenceB->advance(dt, 1, terrain, surface, &frame, false),
              "Impact sequence step failed");
        sequenceNs = next;
        ++sequenceTick;
        check(sequenceA->ticks() == sequenceTick && sequenceB->ticks() == sequenceTick &&
                  sequenceA->phase() == sequenceB->phase(),
              "Impact sequence clocks diverged");
        const auto a = sequenceA->actorPalette(), b = sequenceB->actorPalette();
        check(a.id == hit.id && b.id == hit.id && a.data && b.data && a.count == joints && b.count == joints,
              "Impact sequence palette missing");
        check(a.origin == b.origin && std::memcmp(a.data, b.data, joints * sizeof(motion::JointMatrix)) == 0,
              "Reader timing changed pose");
        const auto projected = sequenceA->project(surface, &frame, shadowScratch.data(), joints);
        check(projected.data && projected.count == joints && projected.id == a.id,
              "Missing projected palette");
        if (sequenceA->phase() == motion::ImpactPhase::rolling ||
            sequenceA->phase() == motion::ImpactPhase::falling) {
            check(std::abs(projected.origin[1] - surface(&frame, projected.origin[0], projected.origin[2])) <
                      1e-6,
                  "Detached ground anchor");
            maxShift = std::max(
                maxShift, std::hypot(projected.origin[0] - a.origin[0], projected.origin[2] - a.origin[2]));
        }
        for (std::size_t j = 0; j < joints; ++j)
            for (int k = 0; k < 16; ++k) {
                const bool position = k >= 12 && k <= 14;
                const double original = a.data[j].v[k] + (position ? a.origin[k - 12] : 0.);
                const double shifted = projected.data[j].v[k] + (position ? projected.origin[k - 12] : 0.);
                check(std::abs(original - shifted) < 1e-5, "Projection moved world pose");
            }
        check(exchangeA.publish(sequenceTick, &a, 1), "Unconsumed exchange publication failed");
        check(exchangeB.publish(sequenceTick, &b, 1), "Intermittent exchange publication failed");
        if (sequenceTick % 7 == 0) {
            const auto frameB = exchangeB.acquire();
            check(frameB.batch && frameB.sequence == sequenceTick && frameB.batch->size() == 1 &&
                      frameB.batch->id(0) == hit.id && frameB.batch->count(0) == joints &&
                      frameB.batch->origin(0) == b.origin &&
                      std::memcmp(frameB.batch->data(), b.data, joints * sizeof(motion::JointMatrix)) == 0,
                  "Intermittent exchange read failed");
            exchangeB.release();
        }
    };
    auto compareSequence = [&](const motion::ActorPalette &expected) {
        const auto a = sequenceA->actorPalette(), b = sequenceB->actorPalette();
        check(expected.data && expected.id == hit.id && expected.count == joints && a.count == joints &&
                  b.count == joints,
              "Sequence comparison missing");
        for (int k = 0; k < 3; ++k)
            check(std::abs(a.origin[k] - expected.origin[k]) < 1e-8 &&
                      std::abs(b.origin[k] - expected.origin[k]) < 1e-8,
                  "Sequence origin mismatch");
        for (std::size_t j = 0; j < joints; ++j)
            for (int k = 0; k < 16; ++k)
                check(std::abs(a.data[j].v[k] - expected.data[j].v[k]) < 1e-5 &&
                          std::abs(b.data[j].v[k] - expected.data[j].v[k]) < 1e-5,
                      "Sequence pose mismatch");
    };
    const auto fallCalls = allocation_test::calls;
    for (unsigned i = 0; i < 149; ++i) {
        advanceSequences();
        if (i < 148)
            check(sequenceA->phase() == motion::ImpactPhase::falling, "Early roll");
    }
    check(sequenceA->phase() == motion::ImpactPhase::rolling && sequenceA->fallTicks() == 149,
          "Fall transition mismatch");
    check(fallCalls == allocation_test::calls, "Fall sequence allocated");
    compareSequence(player.actorPalette(hit.id));
    const auto playerCalls = allocation_test::calls;
    while (player.session().drive().clock().state() == physics::RollState::running) {
        const auto prior = player.session().drive().clock().ticks();
        check(prior < 450 && player.step(terrain, false), "Roll player step failed");
        advanceSequences();
        const auto palette = player.actorPalette(hit.id);
        // The aligned step immediately rebases the sequence. Compare it below at rise age zero.
        if (sequenceA->phase() == motion::ImpactPhase::rolling)
            compareSequence(palette);
        check(palette.id == hit.id && palette.data && palette.count == joints,
              "Roll player palette unavailable");
        for (double v : palette.origin)
            check(std::isfinite(v), "Invalid roll origin");
        for (std::size_t j = 0; j < joints; ++j)
            for (float v : palette.data[j].v)
                check(std::isfinite(v), "Invalid roll matrix");
        check(player.session().drive().clock().ticks() == prior + 1, "Roll player tick mismatch");
    }
    check(sequenceA->phase() == motion::ImpactPhase::rising && sequenceA->rollTicks() == 105,
          "Roll transition mismatch");
    const auto &playerDrive = player.session().drive();
    check(result == physics::RollState::aligned && playerDrive.clock().state() == result &&
              playerDrive.clock().ticks() == drive.clock().ticks() &&
              std::abs(playerDrive.error() - drive.error()) < 1e-10,
          "Roll player differs from aligned session");
    check(allocation_test::calls == playerCalls, "Roll player allocated per step");
    const auto oldPalette = player.actorPalette(hit.id);
    std::vector<motion::JointMatrix> beforeRise(oldPalette.data, oldPalette.data + oldPalette.count);
    const auto beforeOrigin = oldPalette.origin;
    const auto pelvis = player.session().bodies()[0].pose;
    motion::Transform expectedRoot{};
    check(motion::rollRoot(pose, launch.frame(), pelvis, player.session().target().yaw, surface, &frame,
                           expectedRoot),
          "Expected rise root failed");
    std::vector<motion::Matrix> beforeWorld(asset.rig.nodeCount()), afterWorld(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> scratch(asset.rig.jointCount());
    check(asset.rig.evaluate(player.view(), beforeWorld.data(), beforeWorld.size(), scratch.data(),
                             scratch.size()),
          "Pre-rise world failed");
    const auto preView = player.view();
    const std::array<double, 3> preOrigin{preView.root.v[0], preView.root.v[1], preView.root.v[2]};
    const auto riseCalls = allocation_test::calls;
    check(player.beginRise(surface, &frame), "Roll player begin rise failed");
    const auto riseView = player.view();
    for (std::size_t k = 0; k < 10; ++k)
        check(std::abs(riseView.root.v[k] - expectedRoot.v[k]) < 1e-8, "Rise root or heading differs");
    check(asset.rig.evaluate(riseView, afterWorld.data(), afterWorld.size(), scratch.data(), scratch.size()),
          "Post-rise world failed");
    const auto hipNode = launch.links()[0].bone;
    check(hipNode < beforeWorld.size(), "Missing hip node");
    double hipJump = 0;
    for (int k = 0; k < 3; ++k) {
        const double a = beforeWorld[hipNode].v[12 + k] + preOrigin[k];
        const double b = afterWorld[hipNode].v[12 + k] + riseView.root.v[k];
        hipJump = std::max(hipJump, std::abs(a - b));
    }
    std::cout << "rise_hip_jump=" << hipJump << '\n';
    check(std::isfinite(hipJump) && hipJump < 1e-4, "Hip discontinuity at rise");
    const auto afterPalette = player.actorPalette(hit.id);
    compareSequence(afterPalette);
    check(afterPalette.data && afterPalette.count == joints && afterPalette.id == hit.id,
          "Rise palette missing");
    double maxJump = 0;
    for (std::size_t j = 0; j < joints; ++j)
        for (int k = 0; k < 16; ++k) {
            const int axis = k >= 12 && k <= 14 ? k - 12 : -1;
            const double a = beforeRise[j].v[k] + (axis >= 0 ? beforeOrigin[axis] : 0);
            const double b = afterPalette.data[j].v[k] + (axis >= 0 ? afterPalette.origin[axis] : 0);
            check(std::isfinite(a) && std::isfinite(b), "Invalid rise transition matrix");
            maxJump = std::max(maxJump, std::abs(a - b));
        }
    check(maxJump < 1e-5, "Discontinuity in world matrices at rise");
    std::cout << "rise_max_world_matrix_jump=" << maxJump << '\n';
    for (int i = 0; i < 243; ++i) {
        check(player.riseStep(surface, &frame), "Roll player rise step failed");
        advanceSequences();
        const auto current = player.actorPalette(hit.id);
        compareSequence(current);
        check(current.id == hit.id && current.data && current.count == joints, "Rise palette invalid");
        for (double v : current.origin)
            check(std::isfinite(v), "Invalid rise origin");
        for (std::size_t j = 0; j < joints; ++j)
            for (float v : current.data[j].v)
                check(std::isfinite(v), "Invalid rise matrix");
    }
    check(allocation_test::calls == riseCalls, "Rise allocated per step");
    check(sequenceA->phase() == motion::ImpactPhase::complete &&
              sequenceB->phase() == motion::ImpactPhase::complete && sequenceTick == 149 + 105 + 243,
          "Sequence completion mismatch");
    check(maxShift > .01, "Anchor stayed at launch");
    std::cout << "impact_anchor_max_shift=" << maxShift << '\n';
    std::cout << "impact_sequence ticks=" << sequenceTick << " newCalls=0\n";
    std::cout << "native_cycle ticks=393 duration_ms=6550 newCalls=0\n";
}
int main(int argc, char **argv) {
    try {
        check(argc == 3, "Usage: live-guardian-test <snapshot.json> <packs>");
        wild::animation::checkRaidProfile();
        SDL_SetMainReady();
        check(SDL_Init(0), "SDL initialization failed");
        std::ifstream in(std::filesystem::u8path(argv[1]), std::ios::binary);
        check(bool(in), "Cannot open snapshot");
        const std::string snapshot((std::istreambuf_iterator<char>(in)), {});
        LivePipe standard, native;
        standard.open();
        native.open();
        const Json initial = {{"action", "start"}, {"snapshot", snapshot}};
        auto nstart = initial;
        nstart["nativeAnimals"] = 1;
        nstart["traceImpact"] = 1;
        auto a = request(standard, initial), b = request(native, nstart);
        check(!a.contains("nativeAnimals") && b.value("nativeAnimals", 0) == 1, "Incorrect mode marker");
        check(a.at("elapsed") == b.at("elapsed"), "Start elapsed differs");
        check(a.at("defense").at("enabled").at(3) == true && b.at("defense").at("enabled").at(3) == true,
              "Attack unavailable in supplied snapshot");
        std::string target;
        for (const auto &candidate : b.at("defense").at("beasts"))
            if (candidate.at(3) > 0 && candidate.at(4) == true) {
                target = candidate.at(0).get<std::string>();
                break;
            }
        check(!target.empty(), "No eligible animal");
        const auto id = numericId(target);
        check(id == 2599, "Unexpected target for native launch");
        Json lastBefore = nativeActor(b, target);
        double lastBeforeTime = b.at("elapsed").get<double>();
        wild::motion::ImpactTracker tracker;
        std::unique_ptr<wild::motion::ImpactTracker> entryTracker;
        std::vector<Json> driveViews;
        wild::animation::ImpactTrace impactTrace;
        wild::animation::RaidObservations raidTrace;
        int entered = 0, active = 0, released = 0;
        Json firstOwnerView;
        double firstOwnerTime = 0., ownerSince = 0., ownerAt = 0., ownerImpactAt = 0., sourceAt = 0.;
        auto observe = [&](const Json &normal, const Json &traced) {
            check(!normal.contains("impactOwners") && traced.contains("impactOwners"), "trace mode leakage");
            const auto event = tracker.observe(traced, id);
            using Event = wild::motion::OwnerEvent;
            if (event == Event::invalid || event == Event::unmatched)
                std::cerr << "Owner observation rejected " << traced.at("impactOwners").dump() << " at "
                          << traced.at("elapsed") << '\n';
            check(event != Event::invalid && event != Event::unmatched, "unexpected tracker event");
            if (event == Event::entered) {
                ++entered;
                entryTracker = std::make_unique<wild::motion::ImpactTracker>(tracker);
                firstOwnerView = traced;
                firstOwnerTime = traced.at("elapsed").get<double>();
                const auto &owner = tracker.owner();
                sourceAt = tracker.sourceTime();
                ownerSince = owner.since;
                ownerAt = owner.at;
                ownerImpactAt = owner.impactAt;
                check(tracker.source() == lastBefore && tracker.sourceTime() == lastBeforeTime,
                      "takeover source differs from last ordinary actor");
                check(owner.id == id && owner.palette, "takeover did not identify palette owner");
            } else if (event == Event::active)
                ++active;
            else if (event == Event::released) {
                ++released;
                impactTrace.releasedAt = traced.at("elapsed").get<double>();
                raidTrace.released = wild::animation::observeRaid(traced);
            }
            if (event == Event::entered || event == Event::active || event == Event::released)
                driveViews.push_back({{"impactOwners", traced.at("impactOwners")},
                                      {"elapsed", traced.at("elapsed")}, {"actors", traced.at("actors")}});
            if (event == Event::entered || event == Event::active) {
                const auto &owner = tracker.owner();
                raidTrace.active.push_back(wild::animation::observeRaid(traced));
                check(owner.id == id && owner.palette, "Observed owner lacks palette");
                if (event == Event::entered)
                    impactTrace.since = owner.since;
                const Json *selected = nullptr;
                for (const auto &palette : traced.at("palettes")) {
                    if (palette.at(0) != target)
                        continue;
                    check(!selected, "Duplicate observed physical palette");
                    selected = &palette;
                }
                check(selected && selected->is_array() && selected->size() == 5 && selected->at(4).is_array(),
                      "Observed physical palette missing");
                wild::animation::ImpactObservation observation{};
                observation.elapsed = traced.at("elapsed").get<double>();
                observation.phase = owner.phase;
                for (int k = 0; k < 3; ++k)
                    observation.origin[k] = selected->at(k + 1).get<double>();
                observation.matrices = selected->at(4).get<std::vector<float>>();
                check(std::isfinite(observation.elapsed) && observation.matrices.size() == 21 * 16,
                      "Invalid observed impact palette size");
                for (double v : observation.origin)
                    check(std::isfinite(v), "Invalid observed origin");
                for (float v : observation.matrices)
                    check(std::isfinite(v), "Invalid observed matrix");
                check(impactTrace.rows.empty() || observation.elapsed >= impactTrace.rows.back().elapsed,
                      "Impact trace moved backwards");
                impactTrace.rows.push_back(std::move(observation));
            }
        };
        observe(a, b);
        const Json command = {{"action", "attack"}, {"targetId", target}};
        a = request(standard, command);
        b = request(native, command);
        check(b.value("nativeAnimals", 0) == 1 && !a.contains("nativeAnimals"), "Cast mode marker changed");
        observe(a, b);
        const auto &nativeRow = nativeActor(b, target);
        const auto &standardRow = standardActor(a, target);
        noPhysical(a, target);
        noPhysical(b, target);
        wild::motion::LiveHit hit{};
        check(wild::motion::readLiveHit(nativeRow, id, hit), "Missing or invalid projected hit");
        check(standardRow.at(1) == nativeRow.at("species"), "Species mismatch");
        check(std::abs(standardRow.at(3).get<double>() - nativeRow.at("x").get<double>()) < 1e-6 &&
                  std::abs(standardRow.at(4).get<double>() - nativeRow.at("z").get<double>()) < 1e-6,
              "Target position mismatch");
        check(std::abs(a.at("elapsed").get<double>() - b.at("elapsed").get<double>()) < 1e-9 &&
                  std::abs(hit.key - b.at("elapsed").get<double>()) < 1e-9 && hit.hit.at >= hit.key,
              "Hit clock mismatch");
        bool before = false, during = false, after = false;
        int physical = 0, reactive = 0;
        // A confirmed physics owner must take over the complete row in both streams.
        for (int step = 0; step < 40 && !after; ++step) {
            const Json advance = {{"action", "advance"}, {"seconds", .05}, {"requestId", step + 1}};
            a = request(standard, advance);
            b = request(native, advance);
            check(std::abs(a.at("elapsed").get<double>() - b.at("elapsed").get<double>()) < 1e-8,
                  "Evolution elapsed mismatch");
            const double age = b.at("elapsed").get<double>() - hit.hit.at;
            if (age < 0) {
                lastBefore = nativeActor(b, target);
                lastBeforeTime = b.at("elapsed").get<double>();
            }
            observe(a, b);
            before |= age < 0;
            during |= age >= 0 && age < .16;
            after = age > 1.1;
            if (age >= 0 && !b.at("palettes").empty()) {
                bool owned = false;
                for (const auto &palette : b.at("palettes")) {
                    if (palette.at(0) != target)
                        continue;
                    check(standardActor(a, target) == standardActor(b, target), "Physics tuple differs");
                    for (const auto &actor : b.at("actors"))
                        check(!actor.is_object() || actor.at("id") != target, "Two pose sources for same id");
                    check(palette.at(4).size() == 21 * 16 && a.at("palettes") == b.at("palettes"),
                          "Physics palette differs");
                    check(!owned, "Duplicate palette");
                    owned = true;
                    ++physical;
                }
                if (owned)
                    continue;
            }
            if (age >= 0 && !after)
                ++reactive;
            noPhysical(a, target);
            noPhysical(b, target);
            wild::motion::LiveHit next{};
            const auto &row = nativeActor(b, target);
            check(wild::motion::readLiveHit(row, id, next), "Projected hit lost during the reaction");
            check(next.id == id && next.key == hit.key && next.hit.at == hit.hit.at &&
                      next.radius == hit.radius && next.hit.point == hit.hit.point &&
                      next.hit.direction == hit.hit.direction && next.hit.ground == hit.hit.ground &&
                      next.hit.intensity == hit.hit.intensity,
                  "Hit metadata changed");
            check(standardActor(a, target).at(1) == row.at("species"), "Evolution species mismatch");
        }
        // Keep issuing matching requests until physical ownership ends. A visual
        // recovery-exit palette can still exist after the logical release.
        std::string lastPhase;
        bool sawRoll = false, sawRise = false;
        for (int step = 0; step < 60 && !released; ++step) {
            const Json advance = {{"action", "advance"}, {"seconds", .25}, {"requestId", 41 + step}};
            a = request(standard, advance);
            b = request(native, advance);
            check(std::abs(a.at("elapsed").get<double>() - b.at("elapsed").get<double>()) < 1e-8 &&
                      a.at("palettes") == b.at("palettes"),
                  "Trace changed recovery or clock");
            observe(a, b);
            if (!released && tracker.owner().phase != lastPhase) {
                lastPhase = tracker.owner().phase;
                sawRoll |= lastPhase == "rolling";
                sawRise |= lastPhase == "recovering";
                std::cout << "TRACE phase=" << lastPhase
                          << " age=" << b.at("elapsed").get<double>() - ownerSince << '\n';
            }
        }
        check(sawRoll && sawRise && active > 0 && tracker.owner().id == 0, "Incomplete owner lifecycle");
        check(std::abs(ownerSince - hit.hit.at) < 1e-8 && sourceAt <= ownerSince &&
                  firstOwnerTime >= ownerSince,
              "Inconsistent physical timing");
        check(released == 1 && tracker.source().is_null(), "No physical release in observation window");
        check(!impactTrace.rows.empty() &&
                  impactTrace.rows.size() == static_cast<std::size_t>(entered + active) &&
                  impactTrace.since == ownerSince &&
                  impactTrace.releasedAt >= impactTrace.rows.back().elapsed,
              "Impact trace lost observations");
        check(raidTrace.active.size() == impactTrace.rows.size() &&
                  raidTrace.released.elapsed == impactTrace.releasedAt,
              "Raid observations lost");
        check(entered == 1 && !firstOwnerView.is_null(), "owner takeover not observed exactly once");
        wild::motion::ImpactTracker emptyTracker;
        check(emptyTracker.observe(firstOwnerView, id) == wild::motion::OwnerEvent::unmatched,
              "owner without prior source was not unmatched");
        wild::motion::ImpactTracker duplicateTracker;
        const auto initialOwnerEvent = duplicateTracker.observe(firstOwnerView, id);
        check(initialOwnerEvent == wild::motion::OwnerEvent::unmatched, "duplicate fixture lacks unmatched");
        check(duplicateTracker.observe(firstOwnerView, id) == wild::motion::OwnerEvent::invalid,
              "duplicate sequence accepted");
        // Malformed diagnostic inputs are copies, never sent to the game.
        auto malformed = firstOwnerView;
        auto &meta = malformed.at("impactOwners");
        meta["seq"] = meta.at("seq").get<std::uint64_t>() + 1;
        meta["rows"].push_back(Json(meta.at("rows").at(0)));
        check(duplicateTracker.observe(malformed, id) == wild::motion::OwnerEvent::invalid,
              "Duplicate owner accepted");
        meta["rows"].erase(1);
        meta["session"] = "different";
        check(duplicateTracker.observe(malformed, id) == wild::motion::OwnerEvent::invalid,
              "Session mixing accepted");
        duplicateTracker.reset();
        check(duplicateTracker.observe(malformed, id) == wild::motion::OwnerEvent::unmatched, "Reset failed");
        std::cout.precision(16);
        std::cout << "TRACE cue=" << hit.hit.at << " cast=" << hit.key << " source=" << sourceAt
                  << " since=" << ownerSince << " owner_at=" << ownerAt << " owner_impact=" << ownerImpactAt
                  << " first_view=" << firstOwnerTime << " entered=" << entered << " active=" << active
                  << " release_observed_age=" << b.at("elapsed").get<double>() - ownerSince
                  << " released_observed=" << released << "\n";
        std::cout << "physical=" << physical << " reactive=" << reactive << "\n";
        check(before && during && after && physical > 0 && reactive == 0, "Did not observe all three phases");
        // Logical release can precede the end of the visible get-up.
        bool verifiedStale = false;
        auto targetState = wild::animation::decodeRaid(raidTrace.released, id);
        // Follow the moving target beyond the 300 ms native blend.
        int extra = 0;
        for (int i = 0; i < 32 && (targetState.targetTuple || extra < 8); ++i) {
            if (targetState.targetTuple)
                check(i < 24 && extra == 0, "Invalid recovery exit interval");
            else
                ++extra;
            const Json advance = {{"action", "advance"}, {"seconds", .05}, {"requestId", 101 + i}};
            a = request(standard, advance);
            b = request(native, advance);
            check(std::abs(a.at("elapsed").get<double>() - b.at("elapsed").get<double>()) < 1e-8 &&
                      a.at("palettes") == b.at("palettes"),
                  "Trace changed recovery exit");
            for (const auto &actor : b.at("actors")) {
                if (!actor.is_object() || actor.at("id") != target || !actor.contains("magicImpact"))
                    continue;
                Json changed = b;
                for (auto &candidate : changed.at("actors"))
                    if (candidate.is_object() && candidate.at("id") == target)
                        candidate["magicImpact"]["intensity"] = hit.hit.intensity + .1;
                check(tracker.observe(changed, id) == wild::motion::OwnerEvent::invalid,
                      "Changed stale hit accepted");
                wild::motion::ImpactTracker fresh;
                check(fresh.observe(b, id) == wild::motion::OwnerEvent::invalid,
                      "Unmatched stale hit accepted");
                verifiedStale = true;
            }
            const auto exitEvent = tracker.observe(b, id);
            if (exitEvent != wild::motion::OwnerEvent::waiting) {
                std::cerr << "exit phase observation=" << i << " event=" << int(exitEvent)
                          << " time=" << b.at("elapsed") << " meta=" << b.at("impactOwners") << "\n";
                for (const auto &actor : b.at("actors"))
                    if ((actor.is_array() && actor.at(0) == target) ||
                        (actor.is_object() && actor.at("id") == target))
                        std::cerr << "exit target=" << actor << "\n";
                throw std::runtime_error("Invalid tracker event during recovery exit");
            }
            check(tracker.source().is_null(), "Resolved hit seeded another launch");
            raidTrace.exit.push_back(wild::animation::observeRaid(b));
            targetState = wild::animation::decodeRaid(raidTrace.exit.back(), id);
        }
        check(extra == 8, "Missing post-exit observations");
        check(verifiedStale, "Missing residual hit after recovery");
        check(targetState.targetOrdinary, "Target failed to resume ordinary motion");
        standard.close();
        native.close();
        check(entryTracker != nullptr, "Missing captured entry tracker");
        checkNativeLaunch(snapshot, std::filesystem::u8path(argv[2]), lastBefore, lastBeforeTime, hit,
                          impactTrace, raidTrace, *entryTracker, driveViews);
        std::cout << "PASS live guardian target=" << target << " at=" << hit.key << " cue=" << hit.hit.at
                  << " final=" << b.at("elapsed") << '\n';
        SDL_Quit();
        return 0;
    } catch (const std::exception &error) {
        std::cerr << "FAIL live guardian: " << error.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
