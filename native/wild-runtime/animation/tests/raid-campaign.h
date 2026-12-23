#pragma once
#include "../../profile.h"
#include "motion-file.h"
#include <json.hpp>
#include <algorithm>
#include <charconv>
#include <cmath>
#include <filesystem>
#include <limits>
#include <stdexcept>
#include <string>
#include <unordered_set>

namespace raid_test {
inline Campaign loadRaid(const std::filesystem::path &snapshotPath) {
    const auto bytes = wild::animation::motion_file_detail::readBounded(snapshotPath, 32u * 1024u * 1024u);
    std::string raw(bytes.begin(), bytes.end());
    const auto j = nlohmann::json::parse(raw);
    if (!j.is_object() || j.at("saveVersion") != 1 || j.at("seed") != "712" || j.at("biome") != "sabana" ||
        j.at("culture") != "mapungubwe" || j.at("day") != 8 || !j.at("slotId").is_string() ||
        j.at("slotId").get_ref<const std::string &>().empty())
        throw std::runtime_error("Unexpected raid campaign identity");
    for (const char *key : {"structures", "plants", "workers", "villages", "pauses", "events"})
        if (!j.at(key).is_array())
            throw std::runtime_error("Invalid campaign collection");
    if (j.at("villages").empty() || !j.at("tutorial").is_object() || !j.at("time").is_number() ||
        !j.at("elapsed").is_number())
        throw std::runtime_error("Invalid campaign state");
    const double time = j.at("time").get<double>(), elapsed = j.at("elapsed").get<double>();
    if (!std::isfinite(time) || time < 0 || !std::isfinite(elapsed) || elapsed < 0 ||
        !j.at("completedNights").is_number_integer())
        throw std::runtime_error("Invalid campaign clock");
    const int nights = j.at("completedNights").get<int>();
    if (nights < 0 || nights > 8)
        throw std::runtime_error("Invalid completed nights");
    const auto &animals = j.at("raid").at("animals");
    if (!animals.is_array() || animals.size() != 6)
        throw std::runtime_error("Invalid raid size");
    std::unordered_set<std::string> ids;
    for (const auto &a : animals) {
        if (!a.is_object() || a.at("species") != "warthog" || !a.at("id").is_string() ||
            !ids.insert(a.at("id").get<std::string>()).second || !a.at("status").is_string() ||
            !a.at("x").is_number() || !a.at("z").is_number() || !std::isfinite(a.at("x").get<double>()) ||
            !std::isfinite(a.at("z").get<double>()))
            throw std::runtime_error("Invalid raid animal");
    }
    auto decimal = [](const nlohmann::json &value) {
        const auto &s = value.get_ref<const std::string &>();
        long long result = 0;
        const auto parsed = std::from_chars(s.data(), s.data() + s.size(), result);
        if (parsed.ec != std::errc{} || parsed.ptr != s.data() + s.size())
            throw std::runtime_error("Invalid campaign balance");
        return result;
    };
    const auto &balance = j.at("ledger").at("balance");
    const auto n = decimal(balance.at("n")), d = decimal(balance.at("d"));
    if (d <= 0 || n % d || n / d < std::numeric_limits<int>::min() || n / d > std::numeric_limits<int>::max())
        throw std::runtime_error("Invalid campaign balance");
    auto sizeInt = [&](const char *key) {
        const auto size = j.at(key).size();
        if (size > std::size_t(std::numeric_limits<int>::max()))
            throw std::runtime_error("Oversized campaign");
        return static_cast<int>(size);
    };
    Campaign result;
    result.id = j.at("slotId").get<std::string>();
    result.seed = "712";
    result.day = 8;
    result.biome = 0;
    result.culture = 0;
    result.time = time;
    result.nights = nights;
    result.money = static_cast<int>(n / d);
    result.unlocked = std::min(9, nights / 10);
    result.buildings = sizeInt("structures");
    result.workers = sizeInt("workers");
    result.plants = sizeInt("plants");
    result.snapshot = std::move(raw);
    return result;
}
} // namespace raid_test
