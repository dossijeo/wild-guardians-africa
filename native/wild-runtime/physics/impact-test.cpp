#include "impact.h"
#include "impact-rotation.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    using wild::motion::Transform;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-8; };
    Hit hit{10, {1, 2, .5}, {.7, -.3, .4}, 1.5, 1.3};
    ImpactProfile profile{2, .8};
    Response out{9, 8, 7, 6};
    auto same = [](const Response &a, const Response &b) {
        return a.pitch == b.pitch && a.roll == b.roll && a.yaw == b.yaw && a.blend == b.blend;
    };
    const Response marker = out;
    check(impactResponse(hit, profile, 9, 0, 0, .4, .7, out) == ImpactResult::Inactive && same(out, marker),
          "before impact inactive and untouched");
    check(impactResponse(hit, profile, 11.11, 0, 0, .4, .7, out) == ImpactResult::Inactive &&
              same(out, marker),
          "after impact inactive and untouched");
    check(impactResponse(hit, profile, 10, 0, 0, .4, .7, out) == ImpactResult::Active && near(out.pitch, 0) &&
              near(out.blend, 0),
          "impact start");
    check(impactResponse(hit, profile, 10.08, 0, 0, .4, .7, out) == ImpactResult::Active &&
              near(out.blend, .5),
          "blend midpoint");
    check(std::abs(out.pitch) + std::abs(out.roll) + std::abs(out.yaw) > 1e-6, "nontrivial response");
    const Response forward = out;
    Hit reversed = hit;
    for (double &d : reversed.direction)
        d = -d;
    Response other{};
    check(impactResponse(reversed, profile, 10.08, 0, 0, .4, .7, other) == ImpactResult::Active,
          "reverse active");
    check(std::abs(forward.roll - other.roll) > 1e-6, "direction affects response");
    check(impactResponse(hit, profile, 10.16, 0, 0, .4, .7, out) == ImpactResult::Active &&
              near(out.blend, 1),
          "blend end");
    ImpactProfile bad = profile;
    bad.mass = 0;
    out = marker;
    check(impactResponse(hit, bad, 10.1, 0, 0, 0, 1, out) == ImpactResult::Invalid && same(out, marker),
          "invalid mass untouched");
    hit.intensity = std::numeric_limits<double>::quiet_NaN();
    check(impactResponse(hit, profile, 10.1, 0, 0, 0, 1, out) == ImpactResult::Invalid && same(out, marker),
          "nonfinite input untouched");
    Transform bone;
    Quaternion opposite{0, 0, 0, -1};
    Response zero{0, 0, 0, 0};
    check(blendImpact(bone, opposite, false, zero), "blend equivalent quaternion");
    check(near(std::abs(bone.v[6]), 1) && near(bone.v[3], 0) && near(bone.v[4], 0),
          "opposite sign same orientation");
    bone = Transform{};
    Quaternion rotated{0, std::sin(.4), 0, std::cos(.4)};
    check(blendImpact(bone, rotated, false, zero) && near(std::abs(bone.v[4]), std::sin(.4)),
          "blend zero uses captured");
    bone = Transform{};
    Response full{0, 0, 0, 1};
    check(blendImpact(bone, rotated, false, full) && near(bone.v[4], 0) && near(std::abs(bone.v[6]), 1),
          "blend one uses native");
    bone = Transform{};
    Response reaction{.1, .2, .05, 1};
    check(blendImpact(bone, rotated, true, reaction), "reactive bone");
    check(std::abs(bone.v[3]) + std::abs(bone.v[4]) + std::abs(bone.v[5]) > 1e-6, "reactive bone rotates");
    Transform model;
    model.v[4] = std::sin(.3);
    model.v[6] = std::cos(.3);
    const auto initial = model.v;
    check(rotateImpactModel(model, reaction) && model.v != initial, "world response rotates oriented model");
    const auto saved = model.v;
    Response invalid = reaction;
    invalid.roll = std::numeric_limits<double>::quiet_NaN();
    check(!rotateImpactModel(model, invalid) && model.v == saved, "invalid model rotation untouched");
    const auto boneSaved = bone.v;
    check(!blendImpact(bone, rotated, true, invalid) && bone.v == boneSaved,
          "invalid bone rotation untouched");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
