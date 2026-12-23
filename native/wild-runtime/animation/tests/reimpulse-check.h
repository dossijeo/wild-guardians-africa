#pragma once
#include "../../motion/impact-fall.h"
#include "../../motion/impact-launch.h"
#include "../../physics/reimpulse.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkReimpulse(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                           const RecoveryClip &recovery, const motion::PoseView &pose,
                           const physics::Hit &hit, physics::TerrainView terrain) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto launch = std::make_unique<motion::ImpactLaunch>(asset, colliders);
    auto fall = std::make_unique<motion::ImpactFall>(asset, launch->links(), recovery);
    std::array<motion::JointMatrix, 80> matrices{};
    std::array<motion::Transform, 80> bones{};
    const auto allocations = allocation_test::calls;
    check(launch->prepare(pose, hit, 0.) && fall->start(pose, *launch), "reimpulse fall start");
    for (unsigned i = 0; i < 12; ++i)
        check(fall->step(terrain), "reimpulse initial fall");
    const auto original = fall->bodies();
    const auto oldTicks = fall->rest().ticks();
    const auto oldQuiet = fall->rest().quietTicks();
    const auto oldSpeed = fall->rest().speed();
    const auto oldReason = fall->rest().reason();
    const auto row = fall->actorPalette(71);
    const auto standing = fall->standing();
    check(row.data && row.count && row.count <= matrices.size() && standing.bones &&
              standing.count <= bones.size(),
          "reimpulse reference unavailable");
    const auto oldCount = row.count;
    const auto oldOrigin = row.origin;
    const auto boneCount = standing.count;
    std::memcpy(matrices.data(), row.data, row.count * sizeof(motion::JointMatrix));
    std::copy_n(standing.bones, standing.count, bones.data());
    auto samePose = [](const physics::Bodies &a, const physics::Bodies &b) {
        for (std::size_t i = 0; i < a.size(); ++i)
            if (a[i].pose.center != b[i].pose.center || a[i].pose.orientation != b[i].pose.orientation)
                return false;
        return true;
    };
    auto sameMotion = [](const physics::Bodies &a, const physics::Bodies &b) {
        for (std::size_t i = 0; i < a.size(); ++i)
            if (a[i].linear != b[i].linear || a[i].angular != b[i].angular)
                return false;
        return true;
    };
    auto invalid = hit;
    invalid.intensity = std::numeric_limits<double>::quiet_NaN();
    check(!fall->reimpulse(fall->bodies(), invalid) && samePose(fall->bodies(), original) &&
              sameMotion(fall->bodies(), original) && fall->rest().ticks() == oldTicks &&
              fall->rest().quietTicks() == oldQuiet && fall->rest().speed() == oldSpeed &&
              fall->rest().reason() == oldReason,
          "invalid reimpulse changed bodies or rest");
    const auto afterInvalid = fall->actorPalette(71);
    check(afterInvalid.data && afterInvalid.count == oldCount && afterInvalid.origin == oldOrigin &&
              std::memcmp(afterInvalid.data, matrices.data(), oldCount * sizeof(motion::JointMatrix)) == 0,
          "invalid reimpulse changed palette");
    auto second = hit;
    second.at += 12. / 60.;
    second.direction = {.6, .2, -.8};
    second.intensity = 1.4;
    const physics::LaunchInput input{
        second.direction, {}, second.intensity, physics::impactProfile(asset.species).mass};
    physics::LaunchImpulse impulse;
    check(physics::prepareImpulse(input, impulse), "second impulse formula");
    const auto delta = physics::worldInverseInertia(original[0], impulse.torque);
    auto malformed = original;
    malformed.back().pose.orientation = {};
    check(!physics::reimpulse(malformed, input) && sameMotion(malformed, original),
          "partial impulse after invalid final body");
    check(!fall->reimpulse(malformed, second) && sameMotion(fall->bodies(), original) &&
              fall->rest().ticks() == oldTicks,
          "invalid source consumed impact");
    check(fall->reimpulse(fall->bodies(), second), "valid second impulse rejected");
    const auto &changed = fall->bodies();
    check(samePose(changed, original), "second impulse changed body poses");
    bool anyAngular = false;
    for (std::size_t i = 0; i < changed.size(); ++i) {
        check(changed[i].linear == impulse.velocity, "incorrect launch velocity");
        for (int k = 0; k < 3; ++k)
            check(changed[i].angular[k] == original[i].angular[k] + (i == 0 ? delta[k] : 0.),
                  "incorrect torque application");
        check(changed[i].linear != original[i].linear, "body did not receive linear impulse");
        for (double v : changed[i].linear)
            check(std::isfinite(v), "nonfinite linear impulse");
        for (double v : changed[i].angular)
            check(std::isfinite(v), "nonfinite angular impulse");
        anyAngular |= changed[i].angular != original[i].angular;
    }
    check(anyAngular && fall->rest().ticks() == 0 && fall->rest().quietTicks() == 0 &&
              !fall->rest().settled() && fall->rest().reason() == physics::RollReason::none,
          "missing angular impulse or rest reset");
    const auto after = fall->actorPalette(71);
    const auto saved = fall->standing();
    check(after.data && after.count == oldCount && after.origin == oldOrigin &&
              std::memcmp(after.data, matrices.data(), oldCount * sizeof(motion::JointMatrix)) == 0 &&
              saved.bones && saved.count == boneCount &&
              std::memcmp(saved.bones, bones.data(), boneCount * sizeof(motion::Transform)) == 0,
          "impulse changed visual pose or standing capture");
    check(fall->step(terrain) && fall->rest().ticks() == 1 && fall->actorPalette(71).data,
          "fall did not continue after impulse");
    for (std::size_t i = 0; i < fall->actorPalette(71).count; ++i)
        for (float v : fall->actorPalette(71).data[i].v)
            check(std::isfinite(v), "nonfinite palette after impulse");
    check(allocation_test::calls == allocations, "reimpulse allocated");
}
} // namespace wild::animation
