#pragma once
#include "../../profile.h"
#include "../../world-frame.h"
#include "motion-file.h"
#include <json.hpp>
#include <cmath>
#include <filesystem>
#include <stdexcept>
#include <string>
#include <utility>

namespace wild::animation {
struct RaidScene {
    nlohmann::json snapshot;
    WorldFrame frame;
    double elapsed;
};
inline RaidScene loadRaidScene(const std::filesystem::path &snapshotPath) {
    const auto bytes = motion_file_detail::readBounded(snapshotPath, 32u * 1024u * 1024u);
    std::string raw(bytes.begin(), bytes.end());
    auto snapshot = nlohmann::json::parse(raw);
    if (!snapshot.is_object() || snapshot.at("seed") != "712" || snapshot.at("biome") != "sabana" ||
        snapshot.at("culture") != "mapungubwe" || snapshot.at("day") != 8 ||
        !snapshot.at("elapsed").is_number() || !snapshot.at("time").is_number())
        throw std::runtime_error("Unexpected raid scene identity");
    const double elapsed = snapshot.at("elapsed").get<double>(), time = snapshot.at("time").get<double>();
    if (!std::isfinite(elapsed) || elapsed < 0 || !std::isfinite(time) || time < 0)
        throw std::runtime_error("Invalid raid scene clock");
    Campaign campaign;
    campaign.seed = "712";
    campaign.biome = 0;
    campaign.culture = 0;
    campaign.day = 8;
    campaign.time = time;
    campaign.snapshot = std::move(raw);
    auto frame = generateWorld(campaign);
    populateWorld(frame, campaign);
    frame.night = time >= 300        ? float(1 - std::exp(-(time - 300) * 2.4))
                  : campaign.day > 1 ? float(std::exp(-time * 2.4))
                                     : 0;
    if (frame.night < .0001f)
        frame.night = 0;
    if (frame.night > .9999f)
        frame.night = 1;
    return {std::move(snapshot), std::move(frame), elapsed};
}
} // namespace wild::animation
