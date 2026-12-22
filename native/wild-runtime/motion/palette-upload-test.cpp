#include "palette-upload.h"
#include <array>
#include <cstdio>
#include <cstring>
#include <vector>

int main() {
    using namespace wild::motion;
    int failures = 0;
    auto check = [&](bool ok, const char *msg) {
        if (!ok) {
            std::fprintf(stderr, "FAIL: %s\n", msg);
            ++failures;
        }
    };
    wild::animation::Rig rig({wild::animation::Node{-1, true, Matrix{}}},
                             {wild::animation::Joint{0, Matrix{}}});
    Transform bone;
    PoseView view;
    view.bones = &bone;
    view.count = 1;
    PaletteBatch batch(2, 2, 1);
    check(batch.append(1, rig, view), "first actor");
    bone.v[0] = 2;
    check(batch.append(2, rig, view), "second actor");
    std::array<unsigned char, 2 * sizeof(JointMatrix) + 2> data;
    data.fill(0x5a);
    std::array<std::uint32_t, 4> offsets{{99, 99, 99, 99}};
    check(copyPalette(batch, data.data() + 1, data.size() - 2, offsets.data() + 1, 2),
          "unaligned destination");
    check(data.front() == 0x5a && data.back() == 0x5a, "byte sentinels");
    check(offsets[0] == 99 && offsets[1] == 0 && offsets[2] == 4 && offsets[3] == 99,
          "offsets and sentinels");
    check(std::memcmp(data.data() + 1, batch.data(), 2 * sizeof(JointMatrix)) == 0, "palette bytes");
    const auto saved = data;
    const auto savedOffsets = offsets;
    check(!copyPalette(batch, data.data() + 1, 2 * sizeof(JointMatrix) - 1, offsets.data() + 1, 2),
          "short destination");
    check(data == saved && offsets == savedOffsets, "short destination unchanged");
    check(!copyPalette(batch, data.data() + 1, 2 * sizeof(JointMatrix), offsets.data() + 1, 1),
          "short offsets");
    check(data == saved && offsets == savedOffsets, "short offsets unchanged");
    alignas(std::uint32_t) std::array<unsigned char, 2 * sizeof(JointMatrix) + 8> overlap{};
    const auto overlapBefore = overlap;
    check(!copyPalette(batch, overlap.data(), 2 * sizeof(JointMatrix),
                       reinterpret_cast<std::uint32_t *>(overlap.data() + 4), 2),
          "overlap rejected");
    check(overlap == overlapBefore, "overlap unchanged");
    batch.reset();
    check(copyPalette(batch, nullptr, 0, nullptr, 0), "empty batch");
    return failures ? 1 : 0;
}
