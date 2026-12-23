#include "impact-pose.h"
#include "local-rotation.h"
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
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    Rig rig({Node{-1, true, Matrix{}}, Node{0, true, Matrix{}}}, {Joint{0, Matrix{}}, Joint{1, Matrix{}}});
    MotionAsset asset{"test", std::move(rig),   {"Spine", "Head"}, {}, {Transform{}, Transform{}},
                      {},     {"Spine", "Head"}};
    ImpactPose impact(asset);
    Transform bones[2];
    PoseView pose;
    pose.bones = bones;
    pose.count = 2;
    bones[0].v[4] = std::sin(.2);
    bones[0].v[6] = std::cos(.2);
    check(impact.prepare(1, pose, nullptr, 0, nullptr, 0), "prepare baseline");
    impact.commit();
    bones[0].v[4] = std::sin(.4);
    bones[0].v[6] = std::cos(.4);
    wild::physics::Response response{0, 0, 0, 0};
    check(impact.prepare(1, pose, nullptr, 0, &response, 1), "prepare first hit");
    check(near(std::abs(impact.view().bones[0].v[4]), std::sin(.2)), "captures last committed base");
    impact.commit();
    bones[0].v[4] = std::sin(.6);
    bones[0].v[6] = std::cos(.6);
    check(impact.prepare(1, pose, nullptr, 0, &response, 1), "same key");
    check(near(std::abs(impact.view().bones[0].v[4]), std::sin(.2)), "same key retains capture");
    check(impact.prepare(1, pose, nullptr, 0, &response, 2), "new key proposal");
    check(near(std::abs(impact.view().bones[0].v[4]), std::sin(.4)),
          "new key captures last base not reaction");
    // Discard proposal; same key 1 must still use its committed capture.
    check(impact.prepare(1, pose, nullptr, 0, &response, 1), "discarded proposal");
    check(near(std::abs(impact.view().bones[0].v[4]), std::sin(.2)), "discard leaves history intact");
    check(impact.prepare(2, pose, nullptr, 0, &response, 5), "different actor");
    check(near(impact.view().bones[0].v[4], 0), "new actor uses rest");
    check(near(bones[0].v[4], std::sin(.6)), "source remains intact");
    Matrix local;
    const double a = .5, c = std::cos(a), s = std::sin(a);
    local.v = {2 * c, 0, -2 * s, 0, 0, 3, 0, 0, 4 * s, 0, 4 * c, 0, 7, 8, 9, 1};
    wild::physics::Quaternion q{};
    check(localRotation(local, q), "scaled rotation accepted");
    check(near(std::abs(q[1]), std::sin(a / 2)) && near(std::abs(q[3]), std::cos(a / 2)),
          "column axes and scale");
    check(impact.prepare(3, pose, &local, 0, nullptr, 0), "lion local override");
    check(near(std::abs(impact.view().bones[0].v[4]), std::sin(a / 2)), "override applied");
    const auto prior = impact.view().bones[0].v;
    check(!impact.prepare(0, pose, nullptr, 0, nullptr, 0), "zero id rejected");
    PoseView invalid = pose;
    invalid.count = 1;
    check(!impact.prepare(1, invalid, nullptr, 0, nullptr, 0), "incorrect count rejected");
    check(!impact.prepare(1, pose, nullptr, 0, &response, std::numeric_limits<double>::quiet_NaN()),
          "invalid key rejected");
    Matrix bad = local;
    bad.v[0] = std::numeric_limits<double>::quiet_NaN();
    check(!localRotation(bad, q), "nonfinite matrix rejected");
    check(!impact.prepare(1, pose, &bad, 0, nullptr, 0), "invalid override rejected");
    check(near(bones[0].v[4], std::sin(.6)), "failures preserve input");
    (void)prior;
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
