#include "collider-asset.h"
#include <cmath>
#include <cstdio>
#include <cstring>
#include <exception>
#include <limits>
#include <vector>

int main() {
    using namespace wild::physics;
    using wild::motion::Matrix;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    std::vector<std::uint8_t> bytes;
    auto u32 = [&](std::uint32_t x) {
        for (int i = 0; i < 4; i++)
            bytes.push_back(std::uint8_t(x >> (8 * i)));
    };
    auto f32 = [&](float x) {
        std::uint32_t bits;
        std::memcpy(&bits, &x, 4);
        u32(bits);
    };
    for (char c : std::array<char, 4>{'W', 'G', 'C', '1'})
        bytes.push_back(std::uint8_t(c));
    u32(112);
    u32(2);
    u32(4);
    for (int i = 0; i < 14; i++)
        u32(i == 0 ? 1 : 0);
    for (char c : std::array<char, 4>{'l', 'i', 'o', 'n'})
        bytes.push_back(std::uint8_t(c));
    f32(0);
    f32(0);
    f32(0);
    bytes.insert(bytes.end(), {0, 0, 1, 0, 0, 0, 0, 0});
    f32(.25f);
    f32(.75f);
    f32(0);
    f32(0);
    auto rejected = [&](const std::vector<std::uint8_t> &b) {
        try {
            (void)readColliders(b.data(), b.size());
        } catch (const std::exception &) {
            return true;
        }
        return false;
    };
    auto shortBytes = bytes;
    shortBytes.pop_back();
    check(rejected(shortBytes), "truncation rejected");
    auto bad = bytes;
    bad[0] = 'X';
    check(rejected(bad), "bad magic rejected");
    bad = bytes;
    bad[16] = 2;
    check(rejected(bad), "inconsistent count rejected");
    bad = bytes;
    bad[72] = 'A';
    check(rejected(bad), "invalid species rejected");
    bad = bytes;
    bad[76 + 12] = 2;
    check(rejected(bad), "invalid joint rejected");
    bad = bytes;
    bad[76 + 20] = 0;
    bad[76 + 21] = 0;
    bad[76 + 22] = 0xc0;
    bad[76 + 23] = 0x7f;
    check(rejected(bad), "nonfinite weight rejected");
    bad = bytes;
    bad[76 + 20] = 0;
    bad[76 + 21] = 0;
    bad[76 + 22] = 0;
    bad[76 + 23] = 0;
    check(rejected(bad), "invalid weight sum rejected");
    const auto asset = readColliders(bytes.data(), bytes.size());
    check(asset.species == "lion" && asset.jointCount == 2 && asset.groups[0].size() == 1 &&
              asset.groups[1].empty(),
          "decoded groups");
    Matrix matrices[2];
    matrices[0].v[12] = 4;
    matrices[0].v[13] = 5;
    matrices[1].v[12] = 8;
    matrices[1].v[13] = 5;
    Segment segment{};
    segment.start = {3, 4, 0};
    segment.end = {3, 6, 0};
    segment.length = 2;
    segment.offset = {0, 0, 0, 1};
    Point out{99, 99, 99};
    check(sampleGroup(asset.groups[0].data(), 1, matrices, 2, segment, &out, 1), "sample weighted point");
    check(near(out[0], 4) && near(out[1], 0) && near(out[2], 0), "world origin and weights");
    segment.start = {2, 5, 0};
    segment.end = {4, 5, 0};
    check(sampleGroup(asset.groups[0].data(), 1, matrices, 2, segment, &out, 1) && near(out[0], 0) &&
              near(out[1], 4) && near(out[2], 0),
          "horizontal segment");
    segment.start = {3, 6, 0};
    segment.end = {3, 4, 0};
    check(sampleGroup(asset.groups[0].data(), 1, matrices, 2, segment, &out, 1) && near(out[0], -4) &&
              near(out[1], 0) && near(out[2], 0),
          "opposite segment");
    const auto saved = out;
    check(!sampleGroup(asset.groups[0].data(), 1, matrices, 2, segment, &out, 0) && out == saved,
          "short output untouched");
    check(!sampleGroup(asset.groups[0].data(), 1, matrices, 1, segment, &out, 1) && out == saved,
          "short palette untouched");
    matrices[0].v[0] = std::numeric_limits<double>::quiet_NaN();
    check(!sampleGroup(asset.groups[0].data(), 1, matrices, 2, segment, &out, 1) && out == saved,
          "nonfinite matrix untouched");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
