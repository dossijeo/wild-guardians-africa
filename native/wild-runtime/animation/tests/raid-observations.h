#pragma once
#include "../../motion/campaign-animal.h"
#include <array>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>
#include <json.hpp>

namespace wild::animation {
struct RaidObservation {
    double elapsed = 0;
    std::uint64_t seq = 0;
    nlohmann::json actors;
};
struct RaidObservations {
    std::vector<RaidObservation> active;
    RaidObservation released;
    std::vector<RaidObservation> exit;
};
inline RaidObservation observeRaid(const nlohmann::json &traced) {
    if (!traced.is_object() || !traced.contains("elapsed") || !traced.at("elapsed").is_number() ||
        !traced.contains("impactOwners") || !traced.at("impactOwners").is_object() ||
        !traced.at("impactOwners").contains("seq") ||
        !traced.at("impactOwners").at("seq").is_number_integer() || !traced.contains("actors") ||
        !traced.at("actors").is_array())
        throw std::runtime_error("Invalid raid observation envelope");
    const auto &sequence = traced.at("impactOwners").at("seq");
    if (!sequence.is_number_unsigned() && sequence.get<std::int64_t>() <= 0)
        throw std::runtime_error("Invalid raid observation sequence");
    const auto seq = sequence.get<std::uint64_t>();
    const double elapsed = traced.at("elapsed").get<double>();
    if (!seq || !std::isfinite(elapsed) || elapsed < 0)
        throw std::runtime_error("Invalid raid observation clock");
    return {elapsed, seq, traced.at("actors")};
}
struct RaidAnimals {
    std::array<motion::CampaignAnimal, 32> rows{};
    std::size_t count = 0;
    bool targetTuple = false;
    bool targetOrdinary = false;
};
// Returned string_views borrow row. Keep the observation and its JSON unchanged.
inline RaidAnimals decodeRaid(const RaidObservation &row, std::uint64_t target) {
    if (!target || !row.seq || !std::isfinite(row.elapsed) || row.elapsed < 0 || !row.actors.is_array())
        throw std::runtime_error("Invalid raid observation");
    RaidAnimals result;
    std::array<std::uint64_t, 33> ids{};
    std::size_t used = 0;
    auto remember = [&](std::uint64_t id) {
        if (!id || used == ids.size())
            throw std::runtime_error("Invalid raid animal count or id");
        for (std::size_t i = 0; i < used; ++i)
            if (ids[i] == id)
                throw std::runtime_error("Duplicate raid animal id");
        ids[used++] = id;
    };
    for (const auto &actor : row.actors) {
        if (actor.is_object()) {
            if (result.count == result.rows.size())
                throw std::runtime_error("Too many raid animals");
            motion::CampaignAnimal value{};
            if (motion::readCampaignAnimal(actor, value) != motion::AnimalRead::ready)
                throw std::runtime_error("Invalid ordinary raid animal");
            remember(value.state.id);
            result.targetOrdinary |= value.state.id == target;
            result.rows[result.count++] = value;
            continue;
        }
        if (!actor.is_array() || actor.size() < 7 || !actor[0].is_string() || !actor[1].is_string() ||
            !actor[2].is_string())
            throw std::runtime_error("Invalid raid actor tuple");
        for (std::size_t i = 3; i <= 6; ++i)
            if (!actor[i].is_number() || !std::isfinite(actor[i].get<double>()))
                throw std::runtime_error("Invalid raid actor tuple values");
        const auto &idText = actor[0].get_ref<const std::string &>();
        if (idText.compare(0, 7, "animal-") != 0)
            continue; // worker tuple
        std::uint64_t id = 0;
        const auto parsed = std::from_chars(idText.data() + 7, idText.data() + idText.size(), id);
        if (idText.size() <= 7 || (idText.size() > 8 && idText[7] == '0') || parsed.ec != std::errc{} ||
            parsed.ptr != idText.data() + idText.size() || !id)
            throw std::runtime_error("Invalid raid animal tuple id");
        remember(id);
        if (id != target)
            throw std::runtime_error("Unexpected second physical animal");
        result.targetTuple = true;
    }
    return result;
}
} // namespace wild::animation
