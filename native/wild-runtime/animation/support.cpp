#include "support.h"
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <utility>
namespace wild::animation {
namespace {
struct Reader {
    const std::uint8_t *p;
    std::size_t n;
    void need(std::size_t k) const {
        if (k > n)
            throw std::runtime_error("Truncated support asset");
    }
    std::uint16_t u16() {
        need(2);
        auto v = std::uint16_t(p[0]) | std::uint16_t(std::uint16_t(p[1]) << 8);
        p += 2;
        n -= 2;
        return v;
    }
    std::uint32_t u32() {
        need(4);
        auto v = std::uint32_t(p[0]) | (std::uint32_t(p[1]) << 8) | (std::uint32_t(p[2]) << 16) |
                 (std::uint32_t(p[3]) << 24);
        p += 4;
        n -= 4;
        return v;
    }
    float f32() {
        auto u = u32();
        float v;
        std::memcpy(&v, &u, 4);
        if (!std::isfinite(v))
            throw std::runtime_error("Nonfinite support value");
        return v;
    }
};
} // namespace
SupportAsset readSupport(const std::uint8_t *bytes, std::size_t size) {
    if (!bytes || size < 24 || size > 8u * 1024u * 1024u || std::memcmp(bytes, "WGS1", 4))
        throw std::runtime_error("Invalid support header");
    Reader r{bytes + 4, size - 4};
    if (r.u32() != size)
        throw std::runtime_error("Invalid support length");
    const auto joints = r.u32(), ground = r.u32(), feet = r.u32(), nameLen = r.u32();
    if (!joints || joints > 1024 || !nameLen || nameLen > 32)
        throw std::runtime_error("Invalid support counts");
    r.need(nameLen);
    std::string name(reinterpret_cast<const char *>(r.p), nameLen);
    r.p += nameLen;
    r.n -= nameLen;
    for (char c : name)
        if (c < 'a' || c > 'z')
            throw std::runtime_error("Invalid species");
    if (ground > r.n / 36 || feet > r.n / 36)
        throw std::runtime_error("Support count exceeds payload");
    const std::size_t points = std::size_t(ground) + std::size_t(feet);
    if (points > r.n / 36 || points * 36 != r.n)
        throw std::runtime_error("Invalid support point length");
    SupportAsset result{std::move(name), joints, {}, {}};
    result.ground.reserve(ground);
    result.feet.reserve(feet);
    auto read = [&]() {
        SupportPoint p{};
        for (auto &x : p.position)
            x = r.f32();
        for (auto &x : p.joints) {
            x = r.u16();
            if (x >= joints)
                throw std::runtime_error("Invalid support joint");
        }
        double sum = 0;
        for (auto &x : p.weights) {
            x = r.f32();
            if (x < 0)
                throw std::runtime_error("Negative support weight");
            sum += x;
        }
        if (std::abs(sum - 1) > .01)
            throw std::runtime_error("Invalid support weights");
        return p;
    };
    for (std::uint32_t i = 0; i < ground; i++)
        result.ground.push_back(read());
    for (std::uint32_t i = 0; i < feet; i++)
        result.feet.push_back(read());
    return result;
}
} // namespace wild::animation
