#include "recovery.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <unordered_set>
#include <utility>

namespace wild::animation {
namespace {
using Json = nlohmann::json;
std::string requiredString(const Json &v) {
    if (!v.is_string())
        throw std::runtime_error("Expected string");
    auto s = v.get<std::string>();
    if (s.empty())
        throw std::runtime_error("Empty string");
    return s;
}
std::size_t integer(const Json &v) {
    if (!v.is_number_unsigned() && !v.is_number_integer())
        throw std::runtime_error("Invalid integer");
    if (v.is_number_integer() && !v.is_number_unsigned() && v.get<std::int64_t>() < 0)
        throw std::runtime_error("Negative integer");
    const auto n = v.get<std::uint64_t>();
    if (n > static_cast<std::uint64_t>(SIZE_MAX))
        throw std::runtime_error("Integer overflow");
    return static_cast<std::size_t>(n);
}
std::vector<float> readSpan(const Json &span, const std::uint8_t *bytes, std::size_t size) {
    auto offset = integer(span.at("offset")), count = integer(span.at("length"));
    if (!count || offset % 4 || offset > size || count > (size - offset) / 4)
        throw std::runtime_error("Invalid recovery span");
    std::vector<float> out;
    out.reserve(count);
    for (std::size_t i = 0; i < count; ++i) {
        const auto *p = bytes + offset + i * 4;
        const std::uint32_t bits = std::uint32_t(p[0]) | (std::uint32_t(p[1]) << 8) |
                                   (std::uint32_t(p[2]) << 16) | (std::uint32_t(p[3]) << 24);
        float value;
        static_assert(sizeof(value) == sizeof(bits));
        std::memcpy(&value, &bits, sizeof(value));
        if (!std::isfinite(value))
            throw std::runtime_error("Nonfinite recovery value");
        out.push_back(value);
    }
    return out;
}
} // namespace
RecoveryClip readRecovery(const std::string &manifestJson, const std::uint8_t *bytes, std::size_t size,
                          const std::string &species, const std::vector<std::string> &boneNames) {
    if (!bytes || !size || species.empty() || boneNames.empty())
        throw std::runtime_error("Invalid recovery input");
    std::unordered_set<std::string> bones;
    for (const auto &name : boneNames)
        if (name.empty() || !bones.insert(name).second)
            throw std::runtime_error("Duplicate bone name");
    const auto manifest = Json::parse(manifestJson);
    if (manifest.at("schema") != "wg-recovery/1" || integer(manifest.at("byteLength")) != size ||
        !manifest.at("clips").is_array())
        throw std::runtime_error("Invalid recovery bank");
    std::unordered_set<std::string> speciesSeen;
    std::vector<Track> selected;
    std::vector<float> timeline;
    std::array<double, 3> endHip{};
    std::size_t hip = 0;
    double duration = 0;
    bool found = false;
    for (const auto &entry : manifest.at("clips")) {
        const auto entrySpecies = requiredString(entry.at("species"));
        if (!speciesSeen.insert(entrySpecies).second)
            throw std::runtime_error("Duplicate recovery species");
        // Resolve only the requested species. Other clips stay in the shared binary.
        if (entrySpecies != species)
            continue;
        requiredString(entry.at("name"));
        if (!entry.at("duration").is_number())
            throw std::runtime_error("Invalid duration");
        const double seconds = entry.at("duration").get<double>();
        if (!std::isfinite(seconds) || seconds <= 0 || !entry.at("tracks").is_array())
            throw std::runtime_error("Invalid recovery clip");
        auto times = readSpan(entry.at("times"), bytes, size);
        if (times.front() != 0 || std::abs(double(times.back()) - seconds) > .001)
            throw std::runtime_error("Invalid recovery duration");
        for (std::size_t i = 1; i < times.size(); ++i)
            if (times[i] <= times[i - 1])
                throw std::runtime_error("Invalid recovery times");
        std::unordered_set<std::string> tracksSeen;
        bool hasHip = false;
        for (const auto &item : entry.at("tracks")) {
            const auto name = requiredString(item.at("name")), type = requiredString(item.at("type"));
            if (!tracksSeen.insert(name).second)
                throw std::runtime_error("Duplicate recovery track");
            const bool rotation = type == "quaternion";
            const std::string suffix = rotation ? ".quaternion" : ".position";
            if ((!rotation && type != "vector") || name.size() <= suffix.size() ||
                name.compare(name.size() - suffix.size(), suffix.size(), suffix) != 0)
                throw std::runtime_error("Invalid recovery channel");
            auto values = readSpan(item.at("values"), bytes, size);
            const std::size_t width = rotation ? 4 : 3;
            if (values.size() % width || values.size() / width != times.size())
                throw std::runtime_error("Invalid recovery channel length");
            if (rotation)
                for (std::size_t i = 0; i < values.size(); i += 4) {
                    const double norm = std::hypot(std::hypot(double(values[i]), double(values[i + 1])),
                                                   std::hypot(double(values[i + 2]), double(values[i + 3])));
                    if (!std::isfinite(norm) || std::abs(norm - 1) > .001)
                        throw std::runtime_error("Invalid recovery rotation");
                }
            if (name == "Hips.position")
                hasHip = true;
            const auto boneName = name.substr(0, name.size() - suffix.size());
            const auto it = std::find(boneNames.begin(), boneNames.end(), boneName);
            if (it == boneNames.end())
                throw std::runtime_error("Recovery bone missing");
            const auto bone = std::size_t(it - boneNames.begin());
            if (name == "Hips.position") {
                hip = bone;
                for (std::size_t k = 0; k < 3; ++k)
                    endHip[k] = values[values.size() - 3 + k];
            }
            selected.push_back(
                {bone, rotation ? Channel::Rotation : Channel::Translation, false, {}, std::move(values)});
        }
        if (!hasHip)
            throw std::runtime_error("Missing Hips.position");
        found = true;
        duration = seconds;
        timeline = std::move(times);
    }
    if (!found)
        throw std::runtime_error("Recovery species missing");
    return {Clip(boneNames.size(), std::move(selected), std::move(timeline)),
            boneNames.size(),
            hip,
            endHip,
            duration,
            species};
}
} // namespace wild::animation
