#include "../support.h"
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <exception>
#include <limits>
#include <vector>

int main() {
    using namespace wild::animation;
    using wild::motion::JointMatrix;
    int failures = 0;
    auto check = [&](bool ok, const char *text) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", text);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-5; };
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
    for (char c : std::array<char, 4>{'W', 'G', 'S', '1'})
        bytes.push_back(std::uint8_t(c));
    u32(24 + 4 + 72);
    u32(2);
    u32(1);
    u32(1);
    u32(4);
    for (char c : std::array<char, 4>{'l', 'i', 'o', 'n'})
        bytes.push_back(std::uint8_t(c));
    auto point = [&]() {
        f32(0);
        f32(0);
        f32(0);
        bytes.insert(bytes.end(), {0, 0, 1, 0, 0, 0, 0, 0});
        f32(.25f);
        f32(.75f);
        f32(0);
        f32(0);
    };
    point();
    point();
    auto rejected = [&](const std::vector<std::uint8_t> &b) {
        try {
            (void)readSupport(b.data(), b.size());
        } catch (const std::exception &) {
            return true;
        }
        return false;
    };
    auto shortBytes = bytes;
    shortBytes.pop_back();
    check(rejected(shortBytes), "truncated asset rejected");
    auto invalid = bytes;
    invalid[0] = 'X';
    check(rejected(invalid), "bad magic rejected");
    invalid = bytes;
    invalid[28 + 12] = 2;
    check(rejected(invalid), "out of range joint rejected");
    invalid = bytes;
    invalid[28 + 20] = 0;
    invalid[28 + 21] = 0;
    invalid[28 + 22] = 0xc0;
    invalid[28 + 23] = 0x7f;
    check(rejected(invalid), "nonfinite weight rejected");
    SupportAsset asset = readSupport(bytes.data(), bytes.size());
    check(asset.species == "lion" && asset.jointCount == 2 && asset.ground.size() == 1 &&
              asset.feet.size() == 1,
          "decoded layout");
    JointMatrix palette[2]{};
    for (auto &m : palette)
        for (int i = 0; i < 4; i++)
            m.v[i * 5] = 1;
    palette[1].v[12] = 4;
    const std::array<double, 3> origin{10, 2, -3};
    Lift out{};
    auto low = [](void *, double, double) -> double { return -10; };
    auto high = [](void *, double, double) -> double { return 3; };
    auto slope = [](void *, double x, double) -> double { return .1 * x + 1.5; };
    check(measureLift(asset, palette, 2, origin, low, nullptr, out), "flat measurement");
    check(near(out.ground, .022) && near(out.terrain, 0), "ground local clearance");
    check(measureLift(asset, palette, 2, origin, high, nullptr, out), "high plane");
    check(near(out.ground, .022) && near(out.terrain, .988), "foot clearance on high plane");
    check(measureLift(asset, palette, 2, origin, slope, nullptr, out), "slope measurement");
    check(near(out.terrain, .788), "weighted x and separate origin on slope");
    check(!measureLift(asset, palette, 1, origin, low, nullptr, out), "palette capacity rejected");
    check(!measureLift(asset, nullptr, 2, origin, low, nullptr, out), "missing palette rejected");
    auto broken = origin;
    broken[0] = std::numeric_limits<double>::quiet_NaN();
    check(!measureLift(asset, palette, 2, broken, low, nullptr, out), "nonfinite origin rejected");
    palette[0].v[0] = std::numeric_limits<float>::quiet_NaN();
    check(!measureLift(asset, palette, 2, origin, low, nullptr, out), "nonfinite palette rejected");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
