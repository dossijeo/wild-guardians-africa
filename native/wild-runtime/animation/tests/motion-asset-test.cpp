#include "../motion-asset.h"
#include <cstdint>
#include <cstring>
#include <cmath>
#include <exception>
#include <iostream>
#include <limits>
#include <string>
#include <vector>

namespace {
using Bytes = std::vector<std::uint8_t>;
struct Writer {
    Bytes b;
    void u32(std::uint32_t x) {
        for (int i = 0; i < 4; i++)
            b.push_back(static_cast<std::uint8_t>(x >> (8 * i)));
    }
    void f32(float x) {
        std::uint32_t u;
        std::memcpy(&u, &x, 4);
        u32(u);
    }
    void f64(double x) {
        std::uint64_t u;
        std::memcpy(&u, &x, 8);
        for (int i = 0; i < 8; i++)
            b.push_back(static_cast<std::uint8_t>(u >> (8 * i)));
    }
    void str(const char *s) {
        const auto n = std::strlen(s);
        u32(static_cast<std::uint32_t>(n));
        b.insert(b.end(), s, s + n);
    }
    void matrix() {
        for (int i = 0; i < 16; i++)
            f64(i % 5 == 0 ? 1 : 0);
    }
};
void put32(Bytes &b, std::size_t p, std::uint32_t v) {
    for (int i = 0; i < 4; i++)
        b[p + i] = static_cast<std::uint8_t>(v >> (8 * i));
}
struct Fixture {
    Bytes bytes;
    std::size_t parent, boneFlag, joint, keyBone, channel, keys, time0, time1, value;
};
Fixture fixture() {
    Writer w;
    w.b = {'W', 'G', 'M', '2'};
    w.u32(0);
    w.u32(1);
    w.u32(1);
    w.u32(1);
    w.str("lion");
    const auto parent = w.b.size();
    w.u32(0xffffffffu);
    const auto boneFlag = w.b.size();
    w.u32(1);
    w.str("Hips");
    w.matrix();
    for (double v : {0., 0., 0., 0., 0., 0., 1., 1., 1., 1.})
        w.f64(v);
    const auto joint = w.b.size();
    w.u32(0);
    w.matrix();
    w.str("Running");
    w.u32(1);
    const auto keyBone = w.b.size();
    w.u32(0);
    const auto channel = w.b.size();
    w.u32(0);
    w.u32(0);
    const auto keys = w.b.size();
    w.u32(2);
    const auto time0 = w.b.size();
    w.f32(0);
    const auto time1 = w.b.size();
    w.f32(1);
    const auto value = w.b.size();
    for (float v : {0.f, 0.f, 0.f, 2.f, 4.f, 6.f})
        w.f32(v);
    put32(w.b, 4, static_cast<std::uint32_t>(w.b.size()));
    return {w.b, parent, boneFlag, joint, keyBone, channel, keys, time0, time1, value};
}
void require(bool ok, const char *message) {
    if (!ok)
        throw std::runtime_error(message);
}
bool rejects(const Bytes &b) {
    try {
        (void)wild::animation::readMotionAsset(b.data(), b.size());
        return false;
    } catch (const std::exception &) {
        return true;
    }
}
} // namespace
int main() {
    try {
        const Fixture f = fixture();
        auto asset = wild::animation::readMotionAsset(f.bytes.data(), f.bytes.size());
        require(asset.species == "lion" && asset.boneNames.size() == 1 && asset.clipNames.size() == 1 &&
                    asset.rest.size() == 1 && asset.clips.size() == 1,
                "fixture metadata");
        wild::motion::Transform out;
        require(asset.clips[0].sample(.5, asset.rest.data(), &out, 1), "clip sample");
        require(std::abs(out.v[0] - 1) < 1e-6 && std::abs(out.v[1] - 2) < 1e-6 &&
                    std::abs(out.v[2] - 3) < 1e-6,
                "translation interpolation");
        for (std::size_t n = 0; n < f.bytes.size(); n++) {
            Bytes truncated(f.bytes.begin(), f.bytes.begin() + n);
            if (n >= 8)
                put32(truncated, 4, static_cast<std::uint32_t>(n));
            require(rejects(truncated), "truncation accepted");
        }
        auto bad = f.bytes;
        bad.push_back(0);
        put32(bad, 4, static_cast<std::uint32_t>(bad.size()));
        require(rejects(bad), "trailing data accepted");
        for (auto offset : {std::size_t(8), std::size_t(12), std::size_t(16), f.keys}) {
            bad = f.bytes;
            put32(bad, offset, 0xffffffffu);
            require(rejects(bad), "oversized count accepted");
        }
        bad = f.bytes;
        put32(bad, 4, 0xffffffffu);
        require(rejects(bad), "oversized length accepted");
        bad = f.bytes;
        put32(bad, f.parent, 0);
        require(rejects(bad), "invalid parent accepted");
        bad = f.bytes;
        put32(bad, f.boneFlag, 2);
        require(rejects(bad), "invalid bone flag accepted");
        bad = f.bytes;
        put32(bad, f.joint, 1);
        require(rejects(bad), "invalid joint accepted");
        bad = f.bytes;
        put32(bad, f.keyBone, 1);
        require(rejects(bad), "invalid track bone accepted");
        bad = f.bytes;
        put32(bad, f.channel, 3);
        require(rejects(bad), "invalid channel accepted");
        bad = f.bytes;
        put32(bad, f.time1, 0);
        require(rejects(bad), "duplicate key accepted");
        bad = f.bytes;
        put32(bad, f.time0, 0x7fc00000u);
        require(rejects(bad), "NaN time accepted");
        bad = f.bytes;
        put32(bad, f.value, 0x7fc00000u);
        require(rejects(bad), "NaN value accepted");
        std::cout << "motion asset synthetic checks passed, truncated=" << f.bytes.size() << '\n';
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "motion asset test: " << e.what() << '\n';
        return 1;
    }
}
