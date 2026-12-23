#pragma once
#include "animal-state.h"
#include <json.hpp>
#include <charconv>
#include <cmath>
#include <string>
#include <string_view>

namespace wild::motion {
struct CampaignAnimal {
    std::string_view species;
    AnimalState state;
};
enum class AnimalRead { ready, gone, physical, invalid };
// Views borrow the original JSON row and expire when it changes or is destroyed.
inline AnimalRead readCampaignAnimal(const nlohmann::json &row, CampaignAnimal &out) noexcept {
    try {
        if (!row.is_object())
            return AnimalRead::invalid;
        auto text = [&](const char *key, bool required, std::string_view &value) {
            auto it = row.find(key);
            if (it == row.end() || it->is_null())
                return !required;
            if (!it->is_string())
                return false;
            const auto &s = it->get_ref<const std::string &>();
            value = s;
            return !required || !s.empty();
        };
        auto number = [&](const nlohmann::json &object, const char *key, bool required, double &value) {
            auto it = object.find(key);
            if (it == object.end() || it->is_null())
                return !required;
            if (!it->is_number())
                return false;
            value = it->get<double>();
            return std::isfinite(value);
        };
        auto optionalNumber = [&](const char *key, std::optional<double> &value) {
            auto it = row.find(key);
            if (it == row.end() || it->is_null())
                return true;
            double n = 0;
            if (!number(row, key, true, n))
                return false;
            value = n;
            return true;
        };
        CampaignAnimal candidate{};
        std::string_view id;
        if (!text("id", true, id) || id.size() <= 7 || id.substr(0, 7) != "animal-" ||
            !text("species", true, candidate.species) || !text("status", true, candidate.state.status))
            return AnimalRead::invalid;
        const auto first = id.data() + 7, last = id.data() + id.size();
        const auto parsed = std::from_chars(first, last, candidate.state.id);
        if (parsed.ec != std::errc{} || parsed.ptr != last || !candidate.state.id ||
            (last - first > 1 && *first == '0'))
            return AnimalRead::invalid;
        const auto species = candidate.species, status = candidate.state.status;
        if (!(species == "warthog" || species == "lion" || species == "hyena" || species == "buffalo" ||
              species == "rhino") ||
            !(status == "gone" || status == "entering" || status == "walking" || status == "waiting" ||
              status == "attacking" || status == "retreating"))
            return AnimalRead::invalid;
        if (status == "gone")
            return AnimalRead::gone;
        auto down = row.find("magicDown");
        if (down != row.end() && !down->is_null()) {
            if (!down->is_object())
                return AnimalRead::invalid;
            return AnimalRead::physical;
        }
        auto &s = candidate.state;
        if (!number(row, "x", true, s.x) || !number(row, "z", true, s.z) ||
            !number(row, "heading", false, s.heading) ||
            !number(row, "attackRemaining", status == "attacking", s.attackRemaining) ||
            !optionalNumber("motionPhase", s.motionPhase) ||
            !optionalNumber("attackDuration", s.attackDuration) ||
            !optionalNumber("downHeading", s.downHeading) ||
            !text("animation", status == "attacking", s.animation) ||
            !text("attackId", status == "attacking", s.attackId) || (s.motionPhase && *s.motionPhase < 0) ||
            (s.attackDuration && *s.attackDuration <= 0))
            return AnimalRead::invalid;
        auto path = row.find("path");
        if (path != row.end() && !path->is_null()) {
            if (!path->is_array())
                return AnimalRead::invalid;
            s.hasPath = true;
            if (!path->empty()) {
                const auto &waypoint = path->at(0);
                if (!waypoint.is_object() || !number(waypoint, "x", true, s.nextX) ||
                    !number(waypoint, "z", true, s.nextZ))
                    return AnimalRead::invalid;
                s.hasWaypoint = true;
            }
        }
        out = candidate;
        return AnimalRead::ready;
    } catch (...) {
        return AnimalRead::invalid;
    }
}
} // namespace wild::motion
