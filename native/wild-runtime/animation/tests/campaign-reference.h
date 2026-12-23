#pragma once
#include "motion-file.h"
#include "actions-data.h"
#include "../../motion/campaign-animal.h"
#include "../../motion/animal-sampler.h"
#include <json.hpp>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>

namespace wild::animation {
inline void checkCampaignAnimals(const std::filesystem::path &jsonFile, const std::filesystem::path &packs,
                                 const std::size_t &allocations) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    std::ifstream in(jsonFile);
    require(bool(in), "Cannot open campaign reference");
    const auto cases = nlohmann::json::parse(in);
    require(cases.is_array() && !cases.empty(), "Empty campaign reference");
    struct Bank {
        MotionAsset asset;
        SupportAsset support;
        motion::AnimalSampler sampler;
        Bank(const std::filesystem::path &dir, const std::string &species)
            : asset(loadMotionFile(dir / (species + ".wgm2"))),
              support(loadSupportFile(dir / (species + ".wgs1"))), sampler(asset, support) {}
    };
    std::map<std::string, std::unique_ptr<Bank>> banks;
    std::map<std::string, std::size_t> statuses;
    std::size_t ready = 0, gone = 0, physical = 0;
    auto flat = [](void *, double, double) -> double { return 0; };
    for (const auto &item : cases) {
        require(item.at("source").is_string() && item.at("rows").is_array(), "Invalid campaign case");
        const double elapsed = item.at("elapsed").get<double>();
        require(std::isfinite(elapsed) && elapsed >= 0, "Invalid campaign elapsed");
        for (const auto &row : item.at("rows")) {
            const auto &animal = row.at("animal");
            const auto &reference = row.at("pose");
            motion::CampaignAnimal decoded{};
            const auto before = allocations;
            const auto state = motion::readCampaignAnimal(animal, decoded);
            require(before == allocations, "Allocation reading campaign animal");
            require(state != motion::AnimalRead::invalid, "Invalid campaign animal");
            if (state == motion::AnimalRead::gone) {
                require(reference.is_null(), "Gone animal has pose");
                gone++;
                continue;
            }
            if (state == motion::AnimalRead::physical) {
                require(reference.is_null(), "Physical animal has pose");
                physical++;
                continue;
            }
            require(state == motion::AnimalRead::ready && reference.is_object(), "Missing ready pose");
            require("animal-" + std::to_string(decoded.state.id) == animal.at("id"),
                    "Mismatched campaign animal id");
            const std::string species(decoded.species), status(decoded.state.status);
            auto it = banks.find(species);
            if (it == banks.end())
                it = banks.emplace(species, std::make_unique<Bank>(packs, species)).first;
            auto &bank = *it->second;
            require(bank.asset.species == species && bank.support.species == species,
                    "Campaign species mismatch");
            const auto name = motion::animalClipName(decoded.state);
            const double duration = actionDuration(species, std::string(name));
            motion::AnimalPose pose{};
            require(motion::selectAnimalPose(decoded.state, elapsed, duration, pose),
                    "Campaign pose selection failed");
            require(pose.name == reference.at("name").get<std::string>() &&
                        pose.key == reference.at("key").get<std::string>() &&
                        pose.loop == reference.at("loop").get<bool>(),
                    "Campaign pose identity mismatch");
            const double expected = reference.at("time").get<double>();
            require(std::isfinite(expected) && std::abs(pose.time - expected) <= 1e-8,
                    "Campaign pose time mismatch");
            require(bank.sampler.sample(decoded.state, elapsed, flat, nullptr), "Campaign sampler failed");
            const auto &batch = bank.sampler.batch();
            require(batch.size() == 1 && batch.id(0) == decoded.state.id &&
                        batch.count(0) == bank.asset.rig.jointCount() && batch.used() > 0,
                    "Campaign palette identity mismatch");
            for (std::size_t j = 0; j < batch.used(); j++)
                for (float v : batch.data()[j].v)
                    require(std::isfinite(v), "Nonfinite campaign palette");
            for (double v : batch.origin(0))
                require(std::isfinite(v), "Nonfinite campaign origin");
            ++statuses[status];
            ++ready;
        }
    }
    require(cases.size() == 4 && ready == 27 && gone == 10 && !physical && banks.size() == 3 &&
                statuses["attacking"] == 3 && statuses["entering"] == 13 && statuses["retreating"] == 2 &&
                statuses["waiting"] == 7 && statuses["walking"] == 2,
            "Unexpected campaign coverage");
    std::cout << "campaign animals ready=" << ready << " gone=" << gone << " physical=" << physical
              << " species=" << banks.size();
    for (const auto &s : statuses)
        std::cout << " " << s.first << "=" << s.second;
    std::cout << '\n';
}
} // namespace wild::animation
