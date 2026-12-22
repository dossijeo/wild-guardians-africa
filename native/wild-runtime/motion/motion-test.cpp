#include "frame-exchange.h"
#include "palette-batch.h"
#include "pose.h"
#include "../animation/wild-animation.h"
#include <cmath>
#include <cstdio>
#include <limits>
#include <vector>

int main() {
    using namespace wild::motion;
    int failures = 0;
    auto check = [&](bool ok, const char* message) {
        if (!ok) { std::fprintf(stderr, "FAIL: %s\n", message); ++failures; }
    };
    wild::animation::Rig rig({wild::animation::Node{-1, true, Matrix{}}},
                              {wild::animation::Joint{0, Matrix{}}});
    Transform bone;
    PoseView pose;
    pose.bones = &bone;
    pose.count = 1;
    PaletteBatch batch(2, 2, 1);
    check(batch.size() == 0 && batch.used() == 0, "initial batch empty");
    check(batch.append(11, rig, pose), "append first actor");
    check(batch.size() == 1 && batch.used() == 1 && batch.id(0) == 11 &&
          batch.offset(0) == 0 && batch.count(0) == 1, "first metadata");
    const JointMatrix first = batch.data()[0];
    check(!batch.append(11, rig, pose) && !batch.append(0, rig, pose), "duplicate or zero actor");
    pose.root.v[0] = 4;
    check(batch.append(22, rig, pose), "append second actor");
    check(batch.size() == 2 && batch.used() == 2 && batch.id(1) == 22 &&
          batch.offset(1) == 1 && batch.count(1) == 1, "second metadata");
    check(batch.data()[0].v == first.v, "actor palettes isolated");
    check(batch.data()[1].v == first.v && batch.origin(0)[0] == 0 && batch.origin(1)[0] == 4,
          "root translation travels separately and only once");
    check(!batch.append(33, rig, pose), "capacity rejects third actor");
    check(batch.size() == 2 && batch.used() == 2 && batch.data()[0].v == first.v,
          "capacity rejection preserves published entries");
    batch.reset();
    check(batch.size() == 0 && batch.used() == 0, "reset empties batch");
    pose.root.v[0] = std::numeric_limits<double>::quiet_NaN();
    check(!batch.append(44, rig, pose), "reject nonfinite pose");
    check(batch.size() == 0 && batch.used() == 0, "nonfinite rejection does not publish");
    pose.root.v[0] = 0;
    check(batch.append(55, rig, pose), "append after rejection");
    PaletteBatch noJoints(1, 0, 1);
    check(!noJoints.append(1, rig, pose) && noJoints.size() == 0, "joint capacity");
    PaletteBatch noNodes(1, 1, 0);
    check(!noNodes.append(1, rig, pose) && noNodes.size() == 0, "scratch capacity");

    FrameExchange exchange;
    check(exchange.acquire() == -1, "nothing initially published");
    int a = exchange.claim();
    check(a >= 0, "initial claim");
    exchange.cancel(a);
    check(exchange.acquire() == -1, "cancel does not publish");
    a = exchange.claim();
    check(a >= 0, "claim after cancel");
    exchange.publish(a);
    const int held = exchange.acquire();
    check(held == a, "acquire published slot");
    int b = exchange.claim();
    check(b >= 0 && b != held, "writer excludes reader");
    exchange.publish(b);
    int c = exchange.claim();
    check(c >= 0 && c != held, "pressure cannot recycle reader");
    exchange.publish(c);
    // Latest publication supersedes older pending frame, even under pressure.
    exchange.release(held);
    const int latest = exchange.acquire();
    check(latest == c, "latest wins");
    for (int i = 0; i < 30; ++i) {
        int slot = exchange.claim();
        check(slot >= 0 && slot != latest, "held slot remains protected");
        if (slot < 0) break;
        exchange.publish(slot);
    }
    exchange.release(latest);
    int next = exchange.acquire();
    check(next >= 0 && next != latest, "newest frame after pressure");
    if (next >= 0) exchange.release(next);
    check(exchange.acquire() == -1, "consumption clears pending frame");
    const int abandoned = exchange.claim();
    check(abandoned >= 0, "claim for cancellation");
    if (abandoned >= 0) exchange.cancel(abandoned);
    check(exchange.acquire() == -1, "cancelled frame invisible");
    if (failures) std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
