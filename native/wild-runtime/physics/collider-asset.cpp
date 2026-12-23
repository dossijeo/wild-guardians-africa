#include "collider-asset.h"
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <utility>
namespace wild::physics {
static_assert(sizeof(float) == 4);
namespace {
struct Reader {
    const std::uint8_t *p;
    std::size_t n;
    void need(std::size_t k) const {
        if (k > n)
            throw std::runtime_error("Truncated collider asset");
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
            throw std::runtime_error("Nonfinite collider value");
        return v;
    }
};
} // namespace
ColliderAsset readColliders(const std::uint8_t *bytes, std::size_t size) {
    if (!bytes || size < 72 || std::memcmp(bytes, "WGC1", 4))
        throw std::runtime_error("Invalid collider header");
    Reader r{bytes + 4, size - 4};
    if (r.u32() != size)
        throw std::runtime_error("Invalid collider length");
    const auto joints = r.u32(), nameLen = r.u32();
    if (!joints || joints > 1024 || !nameLen || nameLen > 32)
        throw std::runtime_error("Invalid collider metadata");
    std::array<std::uint32_t, 14> counts{};
    std::size_t total = 0;
    for (auto &n : counts) {
        n = r.u32();
        if (n > 4096 - total)
            throw std::runtime_error("Too many collider points");
        total += n;
    }
    if (!total || nameLen > r.n || total > (r.n - nameLen) / 36 || (r.n - nameLen) != total * 36)
        throw std::runtime_error("Invalid collider data size");
    std::string name(reinterpret_cast<const char *>(r.p), nameLen);
    r.p += nameLen;
    r.n -= nameLen;
    for (char c : name)
        if (c < 'a' || c > 'z')
            throw std::runtime_error("Invalid collider species");
    ColliderAsset result{std::move(name), joints, {}};
    for (std::size_t i = 0; i < counts.size(); i++) {
        auto &group = result.groups[i];
        group.reserve(counts[i]);
        for (std::uint32_t j = 0; j < counts[i]; j++) {
            animation::SupportPoint point{};
            for (auto &x : point.position)
                x = r.f32();
            for (auto &x : point.joints) {
                x = r.u16();
                if (x >= joints)
                    throw std::runtime_error("Invalid collider joint");
            }
            double sum = 0;
            for (auto &x : point.weights) {
                x = r.f32();
                if (x < 0)
                    throw std::runtime_error("Negative collider weight");
                sum += x;
            }
            if (std::abs(sum - 1) > .01)
                throw std::runtime_error("Invalid collider weights");
            group.push_back(point);
        }
    }
    return result;
}
} // namespace wild::physics
