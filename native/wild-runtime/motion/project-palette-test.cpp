#include "project-palette.h"
#include <array>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::motion;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    JointMatrix p{};
    for (int i = 0; i < 4; i++)
        p.v[i * 5] = 1;
    PaletteBatch batch(3, 3, 1);
    check(batch.appendPalette(11, {1, 2, 3}, &p, 1), "first palette");
    check(batch.appendPalette(22, {4, 5, 6}, &p, 1), "second palette");
    check(batch.appendPalette(33, {7, 8, 9}, &p, 1), "extra palette");
    PaletteFrame frame{8, &batch};
    WorldActor actors[3]{};
    actors[0].model = "lion";
    actors[0].motionId = 22;
    actors[0].scale = 1;
    actors[1].model = "hyena";
    actors[1].motionId = 11;
    actors[1].scale = 1;
    actors[2].model = "youngMale";
    actors[2].x = 71;
    actors[2].y = 72;
    actors[2].z = 73;
    check(projectPalette(frame, 2, actors, 3), "reader accepts skipped sequences");
    check(actors[0].motionIndex == 1 && actors[0].x == 4 && actors[0].y == 5 && actors[0].z == 6,
          "reversed actor index");
    check(actors[1].motionIndex == 0 && actors[1].x == 1 && actors[1].y == 2 && actors[1].z == 3,
          "first palette identity");
    check(actors[2].x == 71 && actors[2].y == 72 && actors[2].z == 73 && actors[2].motionId == 0,
          "ordinary actor untouched");
    auto verifyFailure = [&](PaletteFrame f, std::uint64_t after, WorldActor *list, std::size_t count,
                             const char *text) {
        const float x = list[0].x, y = list[1].y;
        const auto index = list[0].motionIndex;
        check(!projectPalette(f, after, list, count), text);
        check(list[0].x == x && list[1].y == y && list[0].motionIndex == index, "failure is atomic");
    };
    verifyFailure(frame, 8, actors, 3, "repeated frame rejected");
    verifyFailure(frame, 9, actors, 3, "stale frame rejected");
    check(!projectPalette(frame, 0, nullptr, 1), "null actor list rejected");
    WorldActor missing[2] = {actors[0], actors[1]};
    missing[0].x = -1;
    missing[0].motionIndex = 55;
    missing[1].motionId = 999;
    verifyFailure(frame, 0, missing, 2, "missing identity rejected");
    WorldActor duplicate[2] = {actors[0], actors[1]};
    duplicate[1].motionId = duplicate[0].motionId;
    verifyFailure(frame, 0, duplicate, 2, "duplicate identity rejected");
    PaletteFrame nullFrame{9, nullptr};
    verifyFailure(nullFrame, 0, actors, 3, "missing batch rejected");
    PaletteBatch huge(1, 1, 1);
    check(huge.appendPalette(11, {std::numeric_limits<double>::max(), 0, 0}, &p, 1),
          "large finite origin stored");
    PaletteFrame overflow{9, &huge};
    WorldActor overflowActors[2] = {actors[1], actors[2]};
    verifyFailure(overflow, 0, overflowActors, 2, "float overflow rejected");
    WorldActor invalid[2] = {actors[0], actors[1]};
    invalid[1].bones.assign(16, 0);
    verifyFailure(frame, 0, invalid, 2, "owned bones rejected");
    check(projectPalette(frame, 7, actors, 3), "valid retry");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
