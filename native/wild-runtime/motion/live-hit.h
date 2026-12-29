#pragma once
#include "../physics/impact.h"
#include "knockdown-time.h"
#include <json.hpp>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <string>

namespace wild::motion {
struct LiveHit {
    std::uint64_t id;
    physics::Hit hit;
    double key, radius;
    bool knockdown = false;
};
inline bool readLiveHit(const nlohmann::json &row, std::uint64_t id, LiveHit &out) noexcept {
    try {
        if (!id || !row.is_object())
            return false;
        const auto &idText = row.at("id").get_ref<const std::string &>();
        if (idText.size() <= 7 || idText.compare(0, 7, "animal-") != 0)
            return false;
        std::uint64_t rowId = 0;
        const auto parsed = std::from_chars(idText.data() + 7, idText.data() + idText.size(), rowId);
        if (parsed.ec != std::errc{} || parsed.ptr != idText.data() + idText.size() || rowId != id ||
            (idText.size() > 8 && idText[7] == '0'))
            return false;
        const auto down = row.find("magicDown");
        if (down != row.end() && !down->is_null())
            return false;
        const auto &impact = row.at("magicImpact");
        if (!impact.is_object())
            return false;
        auto number = [](const nlohmann::json &obj, const char *name) {
            const auto &v = obj.at(name);
            if (!v.is_number())
                throw 1;
            const double n = v.get<double>();
            if (!std::isfinite(n))
                throw 1;
            return n;
        };
        auto point = [&](const nlohmann::json &v) {
            if (!v.is_object())
                throw 1;
            return std::array<double, 3>{number(v, "x"), number(v, "y"), number(v, "z")};
        };
        LiveHit value{};
        value.id = id;
        value.key = number(impact, "at");
        auto cue = impact.find("impactAt");
        value.hit.at = cue == impact.end() || cue->is_null() ? value.key : number(impact, "impactAt");
        // Earlier saves have only a brief stun. Never replay a new full fall
        // for an old impact or a body that already resumed its route.
        if (row.contains("magicStunUntil") && !row.at("magicStunUntil").is_null())
            value.knockdown = number(row, "magicStunUntil") - value.hit.at >= knockdown::seconds - 1e-6;
        value.hit.point = point(impact.at("point"));
        value.hit.direction = point(impact.at("direction"));
        value.hit.ground = number(impact, "ground");
        value.hit.intensity = number(impact, "intensity");
        value.radius = number(row, "radius");
        if (value.key < 0 || value.hit.at < 0 || value.radius <= 0 || value.hit.intensity < 0)
            return false;
        out = value;
        return true;
    } catch (...) {
        return false;
    }
}
} // namespace wild::motion
