#include "render-palette.h"
#include <array>
#include <cmath>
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
    JointMatrix p[3]{};
    for (auto &m : p)
        for (int i = 0; i < 4; i++)
            m.v[i * 5] = 1;
    PaletteBatch batch(2, 3, 1);
    check(batch.appendPalette(12, {1, 2, 3}, p, 2), "first palette");
    check(batch.appendPalette(44, {-5, 4, 7}, p + 2, 1), "second palette");
    WorldActor a{};
    a.model = "lion";
    a.x = -5;
    a.y = 4;
    a.z = 7;
    a.scale = 1;
    a.yaw = 0;
    a.motionId = 44;
    a.motionIndex = 1;
    std::uint32_t offset = 999;
    check(resolveRenderPalette(a, &batch, 1, offset) && offset == 8,
          "unordered actor resolves indexed offset in float4");
    // External batch, inline physical pose and the tutorial tail.
    PaletteLayout layout{96};
    PaletteLayout shortBuffer{47};
    check(!shortBuffer.beginBatch(&batch) && !shortBuffer.floats, "reject oversized external prefix");
    check(!layout.beginBatch(nullptr) && layout.beginBatch(&batch) && layout.floats == 48,
          "whole external prefix");
    check(!layout.beginBatch(&batch) && layout.floats == 48, "cannot replace an active batch");
    check(layout.append(16, offset) && offset == 12, "inline matrix");
    check(layout.append(32, offset) && offset == 16 && layout.floats == 96, "guide at capacity");
    check(!layout.append(16, offset) && offset == 16 && layout.floats == 96, "overflow unchanged");
    PaletteLayout compact{96};
    check(compact.append(0, offset) && !offset && !compact.floats, "empty world");
    check(!compact.append(4, offset) && !compact.append(std::numeric_limits<std::size_t>::max()-15, offset)
          && !compact.floats && !offset, "incomplete matrix or huge input");
    check(compact.append(16, offset) && !offset && compact.append(32, offset) && offset == 4,
          "packed in draw order");
    WorldActor b{};
    b.model = "hyena";
    b.x = 1;
    b.y = 2;
    b.z = 3;
    b.scale = 1;
    b.motionId = 12;
    b.motionIndex = 0;
    check(resolveRenderPalette(b, &batch, 2, offset) && offset == 0, "first actor resolves");
    auto reject = [&](const WorldActor &actor, const PaletteBatch *ptr, std::size_t joints,
                      const char *message) {
        std::uint32_t marker = 777;
        check(!resolveRenderPalette(actor, ptr, joints, marker), message);
        check(marker == 777, "failed resolve preserves offset");
    };
    reject(a, nullptr, 1, "null batch");
    auto bad = a;
    bad.motionIndex = 0;
    reject(bad, &batch, 1, "index and identity mismatch");
    bad = a;
    bad.motionIndex = 2;
    reject(bad, &batch, 1, "index outside batch");
    bad = a;
    bad.motionId = 0;
    reject(bad, &batch, 1, "missing identity");
    reject(a, &batch, 2, "wrong joint count");
    bad = a;
    bad.x += .1f;
    reject(bad, &batch, 1, "origin mismatch");
    bad = a;
    bad.model = "youngMale";
    reject(bad, &batch, 1, "non-animal model");
    bad = a;
    bad.bones.assign(16, 0);
    reject(bad, &batch, 1, "external palette with owned bones");
    bad = a;
    bad.yaw = .1f;
    reject(bad, &batch, 1, "yaw must already be applied");
    bad = a;
    bad.scale = 2;
    reject(bad, &batch, 1, "scale must already be applied");
    bad = a;
    bad.y = std::numeric_limits<float>::quiet_NaN();
    reject(bad, &batch, 1, "nonfinite position");
    check(resolveRenderPalette(a, &batch, 1, offset) && offset == 8, "valid after rejection");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
