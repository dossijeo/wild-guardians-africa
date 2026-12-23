#pragma once
#include "../../motion/impact-sequence.h"
#include "../../motion/rise-contacts.h"
#include "count-new.h"
#include <array>
#include <chrono>
#include <cmath>
#include <cstring>
#include <cstdio>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkSequenceContacts(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                                  const RecoveryClip &recovery, const SupportAsset &samples,
                                  const SupportAsset &skin, const motion::PoseView &standing,
                                  physics::TerrainView terrain, const physics::Hit &hit) {
    using namespace std::chrono;
    auto require = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto withWall = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    auto control = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    std::array<motion::JointMatrix, 80> wallScratch{}, plainScratch{};
    const auto allocations = allocation_test::calls;
    require(withWall->start(71, standing, hit, 0.) && control->start(71, standing, hit, 0.),
            "contact sequence start");
    require(!withWall->contacts(), "contacts available before rise");
    std::uint64_t ticks = 0;
    auto step = [&](motion::ImpactSequence &value, const motion::RiseContacts *contacts) {
        const auto dt =
            nanoseconds((1000000000LL * (ticks + 1) + 59) / 60 - (1000000000LL * ticks + 59) / 60);
        return value.advance(dt, 1, terrain, flat, nullptr, false, contacts);
    };
    while (withWall->phase() != motion::ImpactPhase::rising && ticks < 1000) {
        require(withWall->phase() != motion::ImpactPhase::failed && !withWall->complete() &&
                    !withWall->generic(),
                "fixture did not reach authored rise");
        require(step(*withWall, nullptr) && step(*control, nullptr), "contact lead-in step");
        ++ticks;
    }
    require(withWall->phase() == motion::ImpactPhase::rising &&
                control->phase() == motion::ImpactPhase::rising,
            "authored rise unavailable");
    const auto baseline = control->actorPalette();
    physics::ContactBox envelope{};
    require(baseline.data && motion::riseEnvelope(samples, &skin, baseline.data, baseline.count,
                                                  baseline.origin, envelope),
            "contact envelope");
    const double edge = envelope.max[0];
    physics::ContactBox wall{{edge - .1, -100., -100.}, {edge + 2., 100., 100.}};
    motion::RiseContacts contact{
        {wall.min[0] - 2., baseline.origin[1], baseline.origin[2]}, {&wall, 1}, nullptr, &skin};
    bool corrected = false, shadowMoved = false;
    unsigned shifts = 0;
    for (unsigned i = 0; i < 243; ++i) {
        require(step(*withWall, &contact) && step(*control, nullptr), "contact rise step");
        ++ticks;
        const auto *c = withWall->contacts();
        require(c && !c->unresolved, "contact result absent or unresolved");
        const auto a = withWall->actorPalette(), b = control->actorPalette();
        require(a.data && b.data && a.count == b.count && a.count <= wallScratch.size(), "contact palette");
        if (std::abs(c->shift.x) + std::abs(c->shift.z) > 1e-6) {
            corrected = true;
            require(a.origin != b.origin ||
                        std::memcmp(a.data, b.data, a.count * sizeof(motion::JointMatrix)) != 0,
                    "contact did not change pose");
            const auto p = withWall->project(flat, nullptr, wallScratch.data(), wallScratch.size());
            const auto q = control->project(flat, nullptr, plainScratch.data(), plainScratch.size());
            require(p.data && q.data && p.count == a.count, "contact projection missing");
            for (std::size_t j = 0; j < a.count; ++j)
                for (int k = 0; k < 16; ++k) {
                    const bool pos = k >= 12 && k <= 14;
                    const double v = a.data[j].v[k] + (pos ? a.origin[k - 12] : 0.);
                    const double w = p.data[j].v[k] + (pos ? p.origin[k - 12] : 0.);
                    require(std::isfinite(v) && std::isfinite(w) && std::abs(v - w) < 1e-4,
                            "contact projection changed world matrix");
                }
            require(std::abs(p.origin[0] - a.origin[0] - c->shift.x) < 1e-6 &&
                        std::abs(p.origin[2] - a.origin[2] - c->shift.z) < 1e-6 && p.origin[1] == 0.,
                    "Shadow did not follow corrected position");
            ++shifts;
            shadowMoved |= std::hypot(p.origin[0] - q.origin[0], p.origin[2] - q.origin[2]) > 1e-6;
        }
        if (i < 242)
            require(!withWall->complete(), "contact rise ended early");
    }
    require(withWall->complete() && control->complete() && corrected && shadowMoved && withWall->contacts(),
            "contact completion, correction, shadow or retained result missing");
    require(!withWall->advance(nanoseconds(-1), 1, terrain, flat, nullptr, false, &contact) &&
                !withWall->contacts() && !withWall->actorPalette().data,
            "error retained contact pose");
    withWall->reset();
    require(!withWall->contacts() && !withWall->actorPalette().data && !withWall->ticks(),
            "reset retained contact");
    require(withWall->start(71, standing, hit, 0.) && !withWall->contacts(), "contact restart failed");
    require(allocation_test::calls == allocations, "contact sequence allocated");
    std::printf("SEQUENCE_CONTACT %s corrected=%u/243\n", asset.species.c_str(), shifts);
}
} // namespace wild::animation
