#include "playback.h"
#include "pose-arena.h"
#include "palette-batch.h"
#include "../animation/motion-asset.h"
#include <cmath>
#include <cstdio>
#include <limits>
#include <vector>

int main() {
    using namespace wild::motion;
    using namespace wild::animation;
    int failures = 0;
    auto check = [&](bool ok, const char *text) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", text);
            ++failures;
        }
    };
    Rig rig({Node{-1, true, Matrix{}}}, {Joint{0, Matrix{}}});
    Clip clip(1, {{0, Channel::Translation, false, {0, 2}, {0, 0, 0, 4, 0, 0}}});
    MotionAsset asset{"test", std::move(rig), {"bone"}, {"move"}, {Transform{}}, {std::move(clip)}};
    PoseArena arena(2, 2);
    PaletteBatch batch(2, 2, 1);
    Playback a{};
    a.id = 1;
    a.asset = &asset;
    a.clip = 0;
    a.time = .5;
    a.root.v[0] = 10;
    Playback b{};
    b.id = 2;
    b.asset = &asset;
    b.clip = 0;
    b.time = 1.5;
    b.root.v[2] = -7;
    Playback input[2] = {a, b};
    auto near = [](double x, double y) { return std::abs(x - y) < 1e-5; };
    check(samplePlayback(input, 2, arena, batch), "two actors");
    check(arena.size() == 2 && batch.size() == 2 && batch.used() == 2, "batch counts");
    check(batch.id(0) == 1 && batch.id(1) == 2 && batch.offset(0) == 0 && batch.offset(1) == 1,
          "batch order");
    check(near(batch.data()[0].v[12], 1) && near(batch.data()[1].v[12], 3), "distinct clip times");
    check(near(batch.origin(0)[0], 10) && near(batch.origin(1)[2], -7), "origins preserved separately");
    Playback reversed[2] = {b, a};
    check(samplePlayback(reversed, 2, arena, batch), "reversed actors");
    check(batch.id(0) == 2 && batch.id(1) == 1 && near(batch.data()[0].v[12], 3) &&
              near(batch.data()[1].v[12], 1),
          "reordered data follows identity");
    auto reject = [&](Playback invalid, const char *label) {
        Playback sequence[2] = {a, invalid};
        check(!samplePlayback(sequence, 2, arena, batch), label);
        check(arena.size() == 0 && batch.size() == 0 && batch.used() == 0, "failure clears prefix");
        check(samplePlayback(input, 2, arena, batch), "recovery after failure");
    };
    Playback bad = b;
    bad.id = a.id;
    reject(bad, "duplicate id");
    bad = b;
    bad.time = std::numeric_limits<double>::quiet_NaN();
    reject(bad, "invalid time");
    bad = b;
    bad.asset = nullptr;
    reject(bad, "missing asset");
    bad = b;
    bad.clip = 1;
    reject(bad, "invalid clip");
    bad = b;
    bad.id = 0;
    reject(bad, "invalid identity");
    PoseArena shortArena(1, 1);
    PaletteBatch fullBatch(2, 2, 1);
    check(!samplePlayback(input, 2, shortArena, fullBatch), "arena capacity");
    check(shortArena.size() == 0 && fullBatch.size() == 0 && fullBatch.used() == 0, "arena failure clears");
    PoseArena fullArena(2, 2);
    PaletteBatch shortBatch(1, 1, 1);
    check(!samplePlayback(input, 2, fullArena, shortBatch), "palette capacity");
    check(fullArena.size() == 0 && shortBatch.size() == 0 && shortBatch.used() == 0,
          "palette failure clears");
    check(samplePlayback(nullptr, 0, arena, batch), "zero visible actors");
    check(arena.size() == 0 && batch.size() == 0 && batch.used() == 0, "zero clears previous data");
    check(samplePlayback(input, 2, arena, batch), "recover after zero");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
