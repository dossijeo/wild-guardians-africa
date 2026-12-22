#include "motion-asset.h"
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <unordered_set>
#include <utility>

namespace wild::animation {
namespace {
static_assert(sizeof(float) == 4 && sizeof(double) == 8);
struct Reader {
    const std::uint8_t *p;
    std::size_t left;
    void need(std::size_t n) const {
        if (n > left)
            throw std::runtime_error("Truncated motion asset");
    }
    std::uint32_t u32() {
        need(4);
        auto v = std::uint32_t(p[0]) | (std::uint32_t(p[1]) << 8) | (std::uint32_t(p[2]) << 16) |
                 (std::uint32_t(p[3]) << 24);
        p += 4;
        left -= 4;
        return v;
    }
    float f32() {
        auto bits = u32();
        float v;
        std::memcpy(&v, &bits, 4);
        if (!std::isfinite(v))
            throw std::runtime_error("Nonfinite float");
        return v;
    }
    double f64() {
        const auto lo = u32(), hi = u32();
        std::uint64_t bits = std::uint64_t(lo) | (std::uint64_t(hi) << 32);
        double v;
        std::memcpy(&v, &bits, 8);
        if (!std::isfinite(v))
            throw std::runtime_error("Nonfinite double");
        return v;
    }
    std::string str() {
        auto n = u32();
        if (n > 256)
            throw std::runtime_error("String too long");
        need(n);
        std::string s(reinterpret_cast<const char *>(p), n);
        p += n;
        left -= n;
        for (std::size_t i = 0; i < s.size();) {
            unsigned c = static_cast<unsigned char>(s[i++]);
            if (!c)
                throw std::runtime_error("NUL");
            if (c < 128)
                continue;
            unsigned k = 0, cp = 0, min = 0;
            if (c >= 0xc2 && c <= 0xdf) {
                k = 1;
                cp = c & 31;
                min = 128;
            } else if (c >= 0xe0 && c <= 0xef) {
                k = 2;
                cp = c & 15;
                min = 2048;
            } else if (c >= 0xf0 && c <= 0xf4) {
                k = 3;
                cp = c & 7;
                min = 65536;
            } else
                throw std::runtime_error("Invalid UTF-8");
            if (k > s.size() - i)
                throw std::runtime_error("Invalid UTF-8");
            while (k--) {
                unsigned x = static_cast<unsigned char>(s[i++]);
                if ((x & 0xc0) != 0x80)
                    throw std::runtime_error("Invalid UTF-8");
                cp = (cp << 6) | (x & 63);
            }
            if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff))
                throw std::runtime_error("Invalid UTF-8");
        }
        return s;
    }
};
} // namespace
MotionAsset readMotionAsset(const std::uint8_t *bytes, std::size_t size) {
    if (!bytes || size < 24 || size > 32u * 1024u * 1024u || std::memcmp(bytes, "WGM2", 4))
        throw std::runtime_error("Invalid WGM2 header");
    Reader r{bytes + 4, size - 4};
    if (r.u32() != size)
        throw std::runtime_error("Wrong WGM2 size");
    const auto n = r.u32(), j = r.u32(), c = r.u32();
    if (!n || n > 4096 || !j || j > 1024 || !c || c > 128)
        throw std::runtime_error("Invalid WGM2 counts");
    auto species = r.str();
    if (species.empty())
        throw std::runtime_error("Missing species");
    if (n > r.left / 140)
        throw std::runtime_error("Truncated nodes");
    std::vector<Node> nodes;
    std::vector<std::string> names;
    std::vector<std::string> nodeNames;
    std::vector<motion::Transform> rest;
    nodes.reserve(n);
    names.reserve(n);
    nodeNames.reserve(n);
    rest.reserve(n);
    std::unordered_set<std::string> unique;
    for (std::uint32_t i = 0; i < n; i++) {
        auto raw = r.u32();
        int parent;
        if (raw == 0xffffffffu)
            parent = -1;
        else {
            if (raw >= i)
                throw std::runtime_error("Invalid parent");
            parent = static_cast<int>(raw);
        }
        auto bone = r.u32();
        if (bone > 1)
            throw std::runtime_error("Invalid bone flag");
        auto name = r.str();
        nodeNames.push_back(name);
        if (bone && (name.empty() || !unique.insert(name).second))
            throw std::runtime_error("Duplicate bone");
        Node node{parent, bone != 0, {}};
        for (auto &x : node.local.v)
            x = r.f64();
        nodes.push_back(node);
        if (bone) {
            motion::Transform t;
            for (auto &x : t.v)
                x = r.f64();
            rest.push_back(t);
            names.push_back(std::move(name));
        }
    }
    if (j > r.left / 132)
        throw std::runtime_error("Truncated joints");
    std::vector<Joint> joints;
    std::vector<std::string> jointNames;
    joints.reserve(j);
    jointNames.reserve(j);
    for (std::uint32_t i = 0; i < j; i++) {
        auto id = r.u32();
        if (id >= nodes.size() || !nodes[id].bone)
            throw std::runtime_error("Invalid joint");
        jointNames.push_back(nodeNames[id]);
        Joint v{id, {}};
        for (auto &x : v.inverseBind.v)
            x = r.f64();
        joints.push_back(v);
    }
    if (c > r.left / 8)
        throw std::runtime_error("Truncated clips");
    std::vector<std::string> clipNames;
    std::vector<Clip> clips;
    clipNames.reserve(c);
    clips.reserve(c);
    unique.clear();
    for (std::uint32_t i = 0; i < c; i++) {
        auto name = r.str();
        if (name.empty() || !unique.insert(name).second)
            throw std::runtime_error("Duplicate clip");
        const auto count = r.u32();
        if (count > r.left / 32 || count > rest.size() * 3)
            throw std::runtime_error("Invalid track count");
        std::vector<Track> tracks;
        tracks.reserve(count);
        for (std::uint32_t k = 0; k < count; k++) {
            auto bone = r.u32(), channel = r.u32(), step = r.u32(), keys = r.u32();
            if (bone >= rest.size() || channel > 2 || step > 1 || !keys)
                throw std::runtime_error("Invalid track");
            const std::size_t width = channel == 1 ? 4 : 3;
            if (keys > r.left / (4 * (width + 1)))
                throw std::runtime_error("Truncated track");
            Track track{bone, static_cast<Channel>(channel), step != 0, {}, {}};
            track.times.reserve(keys);
            track.values.reserve(std::size_t(keys) * width);
            for (std::uint32_t q = 0; q < keys; q++)
                track.times.push_back(r.f32());
            for (std::size_t q = 0; q < std::size_t(keys) * width; q++)
                track.values.push_back(r.f32());
            tracks.push_back(std::move(track));
        }
        clipNames.push_back(std::move(name));
        clips.emplace_back(rest.size(), std::move(tracks));
    }
    if (r.left)
        throw std::runtime_error("Extra WGM2 bytes");
    return {std::move(species),   Rig(std::move(nodes), std::move(joints)),
            std::move(names),     std::move(clipNames),
            std::move(rest),      std::move(clips),
            std::move(jointNames)};
}
} // namespace wild::animation
