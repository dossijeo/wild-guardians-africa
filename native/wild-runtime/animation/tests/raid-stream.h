#pragma once
#include "raid-observations.h"
#include "raid-batch-check.h"
#include "raid-profile.h"
#include <chrono>
#include <cstdlib>
#include <cstring>
#include "count-new.h"
#include "../../motion/scene-poses.h"
#include "../../motion/impact-session.h"
#include "../../motion/live-hit.h"
#include "../../motion/exit-blend.h"
#include <cmath>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void checkRaidStream(const RaidObservations &trace, const MotionAsset &asset,
                            const physics::ColliderAsset &colliders, const RecoveryClip &recovery,
                            const SupportAsset &samples, const SupportAsset &support,
                            const motion::PoseView &pose, const motion::LiveHit &hit, double heading,
                            double since, physics::TerrainView terrain, Surface surface, void *context) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    require(!trace.active.empty() && hit.id && surface, "Invalid raid trace");
    auto owner = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    const motion::ImpactSlot slots[] = {{asset.species, owner.get()}};
    motion::ImpactSession session(slots, 1);
    require(session.start(asset.species, hit.id, pose, hit.hit, heading, since),
            "Cannot start confirmed impact");
    const auto &group = session.group();
    require(session.find(hit.id) == owner.get(), "Cannot attach impact");
    motion::AnimalSampler sampler(asset, support), reference(asset, support);
    motion::ExitBlend exitBlend(asset);
    bool exitStarted = false, exitDone = false, intermediate = false, returned = false;
    double exitSince = 0, exitUntil = 0;
    const motion::AnimalSource source{asset.species, &sampler};
    motion::PaletteExchange exchange(32, 32 * asset.rig.jointCount());
    std::vector<motion::JointMatrix> scratch(asset.rig.jointCount());
    std::uint64_t lastSeq = 0, totalSteps = 0;
    std::size_t updates = 0, publications = 0, mixed = 0, ordinaryRows = 0;
    double lastElapsed = since;
    const char *profileFlag = std::getenv("WG_RAID_COST");
    const bool profiling = profileFlag && std::strcmp(profileFlag, "1") == 0;
    RaidProfile profile;
    using ProfileClock = std::chrono::steady_clock;
    auto ns = [](ProfileClock::time_point a, ProfileClock::time_point b) -> std::uint64_t {
        return static_cast<std::uint64_t>(
            std::chrono::duration_cast<std::chrono::nanoseconds>(b - a).count());
    };
    auto process = [&](const RaidObservation &observation, bool active) {
        require(std::isfinite(observation.elapsed) && observation.seq > lastSeq &&
                    observation.elapsed >= lastElapsed,
                "Invalid raid observation sequence");
        const auto decodeStart = profiling ? ProfileClock::now() : ProfileClock::time_point{};
        const auto rows = decodeRaid(observation, hit.id);
        const auto decodeEnd = profiling ? ProfileClock::now() : ProfileClock::time_point{};
        std::uint64_t updateNs = 0;
        unsigned observationSteps = 0;
        if (active)
            require(rows.targetTuple && !rows.targetOrdinary, "Physical target missing");
        if (active && rows.count)
            ++mixed;
        ordinaryRows += rows.count;
        lastElapsed = observation.elapsed;
        std::size_t attempts = 0;
        do {
            const auto beforeTicks = owner->sequence().ticks();
            const auto allocations = allocation_test::calls;
            const auto updateStart = profiling ? ProfileClock::now() : ProfileClock::time_point{};
            const bool ok = session.update(observation.elapsed, 2, terrain, surface, context);
            if (profiling)
                updateNs += ns(updateStart, ProfileClock::now());
            require(allocation_test::calls == allocations, "Allocation during group update");
            require(ok, "Group update failed");
            updates++;
            const auto afterTicks = owner->sequence().ticks();
            require(afterTicks >= beforeTicks && afterTicks - beforeTicks <= 2, "Group budget exceeded");
            totalSteps += afterTicks - beforeTicks;
            observationSteps += static_cast<unsigned>(afterTicks - beforeTicks);
            require(++attempts <= 4096, "Group debt did not drain");
        } while (!group.ready());
        motion::ExitBlend *transition = nullptr;
        if (exitStarted && !exitDone) {
            const motion::CampaignAnimal *target = nullptr;
            for (std::size_t i = 0; i < rows.count; ++i)
                if (rows.rows[i].state.id == hit.id)
                    target = &rows.rows[i];
            require(!active && rows.targetOrdinary && !rows.targetTuple && target,
                    "Exit ordinary target missing");
            transition = &exitBlend;
        } else if (exitStarted && exitDone) {
            require(!active && rows.targetOrdinary && !rows.targetTuple, "Physical tuple after reentry");
            returned = true;
        }
        const auto allocations = allocation_test::calls;
        const auto publishStart = profiling ? ProfileClock::now() : ProfileClock::time_point{};
        const bool ok = motion::sampleAndPublishScenePoses(
            exchange, observation.seq, rows.rows.data(), rows.count, &source, 1, observation.elapsed, group,
            surface, context, scratch.data(), scratch.size(), transition ? &transition : nullptr,
            transition ? 1 : 0);
        const auto publishEnd = profiling ? ProfileClock::now() : ProfileClock::time_point{};
        require(allocation_test::calls == allocations, "Allocation during scene publication");
        require(ok, "Scene publication failed");
        if (transition) {
            require(exitBlend.elapsed() == observation.elapsed && exitBlend.actorPalette().id == hit.id &&
                        exitBlend.actorPalette().data,
                    "Exit sample failed");
            if (observation.elapsed > exitSince && !exitBlend.complete())
                intermediate = true;
            if (exitBlend.complete()) {
                exitUntil = observation.elapsed;
                exitDone = true;
            }
        }
        publications++;
        const auto acquireStart = profiling ? ProfileClock::now() : ProfileClock::time_point{};
        auto borrowed = exchange.acquire();
        const auto acquireEnd = profiling ? ProfileClock::now() : ProfileClock::time_point{};
        require(borrowed.batch && borrowed.sequence == observation.seq, "Scene acquisition failed");
        try {
            checkRaidBatch(borrowed, rows, active ? owner.get() : nullptr, observation.elapsed, reference,
                           surface, context, transition);
        } catch (...) {
            exchange.release();
            throw;
        }
        exchange.release();
        if (profiling) {
            const RaidSample sample{observation.seq,
                                    observation.elapsed,
                                    static_cast<unsigned>(rows.count + (active ? 1 : 0)),
                                    static_cast<unsigned>(attempts),
                                    observationSteps,
                                    active ? owner->sequence().phase() : motion::ImpactPhase::empty,
                                    transition != nullptr,
                                    ns(decodeStart, decodeEnd),
                                    updateNs,
                                    ns(publishStart, publishEnd),
                                    ns(acquireStart, acquireEnd)};
            require(profile.add(sample), "Raid profile capacity exceeded");
        }
        lastSeq = observation.seq;
        return rows.targetOrdinary;
    };
    for (const auto &observation : trace.active)
        process(observation, true);
    require(mixed > 0 && totalSteps > 0, "No ordinary animals during impact");
    // Hold the final native pose while the host still identifies the animal
    // by a transition tuple. Never omit it or consume a host matrix.
    auto finish = [&](const RaidObservation &row) {
        const auto decoded = decodeRaid(row, hit.id);
        if (decoded.targetTuple) {
            require(owner->sequence().complete(), "Release before native recovery completed");
            return process(row, true);
        }
        require(decoded.targetOrdinary && !decoded.targetTuple && owner->sequence().complete(),
                "Missing ordinary target after release");
        if (!exitStarted) {
            const auto beforeExit = allocation_test::calls;
            require(exitBlend.start(hit.id, owner->sequence().completedPose(), row.elapsed),
                    "Exit bind failed");
            require(allocation_test::calls == beforeExit, "Exit bind allocated");
            exitSince = row.elapsed;
            exitStarted = true;
            require(session.release(hit.id), "Impact release failed");
        }
        return process(row, false);
    };
    bool targetOrdinary = finish(trace.released);
    for (const auto &row : trace.exit) {
        if (targetOrdinary) {
            const auto decoded = decodeRaid(row, hit.id);
            require(decoded.targetOrdinary && !decoded.targetTuple, "Physical tuple after reentry");
            process(row, false);
        } else
            targetOrdinary = finish(row);
    }
    require(targetOrdinary && exitStarted && exitDone && intermediate && returned &&
                exitUntil >= exitSince + .3 && exitUntil < exitSince + .350001,
            "Incomplete exit blend or return to ordinary animation");
    std::cout << "RAID_EXIT_BLEND since=" << exitSince << " duration=" << exitUntil - exitSince
              << " final=" << lastElapsed << " intermediate=" << intermediate << " returned=" << returned
              << '\n';
    require(!session.find(hit.id) && !owner->active() && group.size() == 0, "Released actor retained");
    const auto allocationMark = allocation_test::calls;
    const std::uint64_t replacementId = hit.id + 1;
    require(replacementId > hit.id &&
                session.start(asset.species, replacementId, pose, hit.hit, heading, lastElapsed),
            "Released slot cannot be reused");
    require(!session.find(hit.id) && session.find(replacementId) == owner.get() && group.size() == 1,
            "Stale actor after slot reuse");
    require(session.release(replacementId) && !session.find(replacementId) && group.size() == 0,
            "Reused slot release failed");
    require(allocation_test::calls == allocationMark, "Slot reuse allocated");
    if (profiling)
        profile.report(std::cout);
    std::cout << "RAID_EXIT observations=" << trace.exit.size()
              << " firstReleasedTuple=" << decodeRaid(trace.released, hit.id).targetTuple
              << " seconds=" << lastElapsed - trace.released.elapsed << '\n';
    std::cout << "raid stream observations=" << trace.active.size() << " updates=" << updates
              << " steps=" << totalSteps << " publications=" << publications << " mixed=" << mixed
              << " ordinaryRows=" << ordinaryRows << " targetOrdinary=" << (targetOrdinary ? 1 : 0)
              << " update_new=0 publish_new=0\n";
}
} // namespace wild::animation
