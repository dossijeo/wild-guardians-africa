#include "grounded-playback.h"
#include "playback.h"
#include "../animation/support.h"
#include "../animation/motion-asset.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::motion;
    using namespace wild::animation;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-5; };
    Rig rig({Node{-1, true, Matrix{}}}, {Joint{0, Matrix{}}});
    Clip clip(1, {{0, Channel::Translation, false, {0, 2}, {0, 0, 0, 4, 0, 0}}});
    MotionAsset asset{"test", std::move(rig), {"bone"}, {"move"}, {Transform{}}, {std::move(clip)}, {"bone"}};
    SupportPoint point{{0, 0, 0}, {0, 0, 0, 0}, {1, 0, 0, 0}};
    SupportAsset support{"test", 1, {point}, {point}};
    const SupportAsset *supports[2] = {&support, &support};
    Playback a{};
    a.id = 1;
    a.asset = &asset;
    a.time = .5;
    a.root.v[0] = 10;
    Playback b{};
    b.id = 2;
    b.asset = &asset;
    b.time = 1.5;
    b.root.v[0] = -4;
    Playback actors[2] = {a, b};
    auto surface = [](void *, double x, double) -> double { return x * .1 + 2; };
    auto badSurface = [](void *, double, double) -> double {
        return std::numeric_limits<double>::quiet_NaN();
    };
    PoseArena arena(2, 2);
    PaletteBatch batch(2, 2, 1);
    check(samplePlayback(actors, 2, arena, batch), "reference playback");
    const auto original0 = batch.data()[0], original1 = batch.data()[1];
    Lift lift0{}, lift1{};
    check(measureLift(support, batch.data() + batch.offset(0), batch.count(0), batch.origin(0), surface,
                      nullptr, lift0),
          "reference lift 0");
    check(measureLift(support, batch.data() + batch.offset(1), batch.count(1), batch.origin(1), surface,
                      nullptr, lift1),
          "reference lift 1");
    check(sampleGrounded(actors, supports, 2, surface, nullptr, arena, batch), "grounded actors");
    check(batch.size() == 2 && batch.offset(0) == 0 && batch.offset(1) == 1, "offsets retained");
    check(near(batch.data()[0].v[13], original0.v[13] + lift0.ground + lift0.terrain) &&
              near(batch.data()[1].v[13], original1.v[13] + lift1.ground + lift1.terrain),
          "each palette elevated by its own origin");
    check(!near(lift0.terrain, lift1.terrain), "different origins influence terrain");
    const auto saved0 = batch.data()[0], saved1 = batch.data()[1];
    check(!batch.elevate(0, -1), "negative elevation");
    check(!batch.elevate(1, std::numeric_limits<double>::max()), "elevation overflow");
    check(!batch.elevate(2, 1), "invalid elevate index");
    check(!batch.elevate(0, std::numeric_limits<double>::quiet_NaN()), "nonfinite elevation");
    check(batch.data()[0].v == saved0.v && batch.data()[1].v == saved1.v,
          "failed elevate leaves palettes intact");
    SupportAsset incompatible = support;
    incompatible.species = "other";
    const SupportAsset *wrong[2] = {&support, &incompatible};
    check(!sampleGrounded(actors, wrong, 2, surface, nullptr, arena, batch),
          "reject partial incompatible support");
    check(arena.size() == 0 && batch.size() == 0 && batch.used() == 0, "partial failure clears output");
    incompatible = support;
    incompatible.jointCount = 2;
    check(!sampleGrounded(actors, wrong, 2, surface, nullptr, arena, batch), "reject wrong joint count");
    check(arena.size() == 0 && batch.size() == 0, "wrong count clears output");
    check(!sampleGrounded(actors, supports, 2, badSurface, nullptr, arena, batch),
          "reject nonfinite terrain");
    check(arena.size() == 0 && batch.size() == 0 && batch.used() == 0, "terrain failure clears output");
    Playback invalid[2] = {a, b};
    invalid[1].time = std::numeric_limits<double>::quiet_NaN();
    check(!sampleGrounded(invalid, supports, 2, surface, nullptr, arena, batch), "reject nonfinite time");
    check(arena.size() == 0 && batch.size() == 0, "invalid actor clears output");
    check(sampleGrounded(nullptr, nullptr, 0, nullptr, nullptr, arena, batch), "empty batch accepts null");
    check(arena.size() == 0 && batch.size() == 0, "empty output");
    check(sampleGrounded(actors, supports, 2, surface, nullptr, arena, batch), "recovery after failure");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
