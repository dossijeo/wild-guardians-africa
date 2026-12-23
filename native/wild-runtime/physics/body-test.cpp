#include "body-snapshot.h"
#include "body-binding.h"
#include "../motion/matrix.h"
#include <cmath>
#include <cstdio>
#include <limits>
#include <string>
#include <vector>

int main() {
    using namespace wild::physics;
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
    std::vector<Node> nodes;
    std::vector<Joint> joints;
    std::vector<std::string> names;
    std::vector<Transform> rest(15);
    Matrix world[15];
    for (std::size_t i = 0; i < 15; i++) {
        rest[i].v[1] = double(i);
        world[i] = compose(rest[i]);
        nodes.push_back(Node{-1, true, world[i]});
        joints.push_back(Joint{i, Matrix{}});
        names.push_back("bone" + std::to_string(i));
    }
    Rig rig(std::move(nodes), std::move(joints));
    MotionAsset asset{"test", std::move(rig), names, {}, rest, {}, names};
    Links links{};
    for (std::size_t i = 0; i < 14; i++) {
        links[i].bone = i;
        links[i].tip = i + 1;
        links[i].parent = -1;
        links[i].virtualTip = false;
        links[i].localTip = {0, 0, 0};
    }
    Point origin{3, 4, -5};
    BodyFrame captured{};
    check(captureFrame(links, world, 15, origin, captured), "capture frame");
    BodySnapshot snapshot{};
    check(snapshotBodies(links, world, 15, origin, captured, snapshot), "body snapshot");
    check(near(snapshot[0].center[0], 3) && near(snapshot[0].center[1], 4.5) &&
              near(snapshot[0].center[2], -5),
          "snapshot center and origin");
    for (const auto &item : snapshot)
        check(near(std::abs(item.orientation[3]), 1), "identity orientation");
    const auto validSnapshot = snapshot;
    BodyFrame invalidCapture = captured;
    invalidCapture[0].length = std::numeric_limits<double>::quiet_NaN();
    check(!snapshotBodies(links, world, 15, origin, invalidCapture, snapshot), "invalid capture rejected");
    check(snapshot[0].center == validSnapshot[0].center &&
              snapshot[0].orientation == validSnapshot[0].orientation,
          "snapshot failure untouched");
    PoseView pose;
    pose.bones = rest.data();
    pose.count = rest.size();
    pose.root.v[0] = origin[0];
    pose.root.v[1] = origin[1];
    pose.root.v[2] = origin[2];
    BodyBinding binding(asset, links);
    check(!binding.apply(pose, validSnapshot, 1), "bind required");
    check(binding.bind(pose, captured), "bind standing");
    check(!binding.bind(pose, invalidCapture), "bad bind rejected");
    BodySnapshot displaced = validSnapshot;
    for (auto &segment : displaced)
        segment.center[0] += 2;
    for (double weight : {0., .5, 1.}) {
        check(binding.apply(pose, displaced, weight), "apply weight");
        const auto result = binding.view();
        check(result.count == 15 && result.bones, "view published");
        if (result.bones) {
            check(near(result.bones[0].v[0], 2 * weight), "hip translation blended");
            check(near(result.bones[14].v[1], rest[14].v[1]), "passive bone retained");
        }
        check(result.root.v == pose.root.v && result.model.v == pose.model.v, "placement preserved");
        check(near(rest[0].v[0], 0), "borrowed input untouched");
    }
    check(!binding.apply(pose, displaced, -.1), "invalid weight rejected");
    check(binding.view().count == 0, "failure clears view");
    auto broken = displaced;
    broken[1].orientation[0] = std::numeric_limits<double>::quiet_NaN();
    check(!binding.apply(pose, broken, 1), "nonfinite pose rejected");
    check(binding.view().count == 0, "nonfinite failure clears view");
    broken = displaced;
    broken[1].orientation = {0, 0, 1e-20, 0};
    check(!binding.apply(pose, broken, 1), "tiny orientation rejected");
    invalidCapture = captured;
    invalidCapture[1].offset = {0, 0, 1e-9, 0};
    check(!binding.bind(pose, invalidCapture), "tiny bind offset rejected");
    check(!snapshotBodies(links, world, 15, origin, invalidCapture, snapshot),
          "tiny snapshot offset rejected");
    rest[14].v[1] = 100;
    check(binding.apply(pose, validSnapshot, 1), "successful binding survives invalid attempts");
    check(binding.view().bones && near(binding.view().bones[14].v[1], 14), "saved pose owns passive data");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
