#pragma once
#include "motion-file.h"
#include "actions-data.h"
#include "../../motion/campaign-animal.h"
#include "../../motion/animal-sampler.h"
#include "../../motion/animal-group.h"
#include <algorithm>
#include <cstring>
#include <vector>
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
    std::size_t ready = 0, gone = 0, physical = 0, largestGroup = 0, groups = 0;
    struct ExpectedRow {
        motion::CampaignAnimal animal;
        std::array<double, 3> origin;
        std::vector<motion::JointMatrix> matrices;
    };
    auto flat = [](void *, double, double) -> double { return 0; };
    for (const auto &item : cases) {
        require(item.at("source").is_string() && item.at("rows").is_array(), "Invalid campaign case");
        const double elapsed = item.at("elapsed").get<double>();
        require(std::isfinite(elapsed) && elapsed >= 0, "Invalid campaign elapsed");
        std::vector<ExpectedRow> expectedRows;
        expectedRows.reserve(item.at("rows").size());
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
            ExpectedRow saved{decoded, batch.origin(0), {}};
            saved.matrices.assign(batch.data(), batch.data() + batch.used());
            // Mirror placeAnimal using the original doubles, before any render float conversion.
            const auto &s = decoded.state;
            const double heading = s.down && s.downHeading      ? *s.downHeading
                                   : s.hasPath && s.hasWaypoint ? std::atan2(s.nextX - s.x, s.nextZ - s.z)
                                                                : s.heading;
            const auto actionMark = allocations;
            require(bank.sampler.sampleAction(s.id, pose.name, pose.time, s.x, s.z, heading, flat, nullptr),
                    "Campaign direct action failed");
            const auto direct = bank.sampler.actorPalette();
            require(direct.data && direct.id == s.id && direct.count == saved.matrices.size() &&
                        direct.origin == saved.origin &&
                        std::memcmp(direct.data, saved.matrices.data(),
                                    direct.count * sizeof(motion::JointMatrix)) == 0,
                    "Campaign direct action differs");
            require(bank.sampler.sampleAction(s.id, pose.name, static_cast<float>(duration), s.x, s.z,
                                              heading, flat, nullptr),
                    "Float action endpoint rejected");
            require(!bank.sampler.sampleAction(s.id, pose.name, duration + .01, s.x, s.z, heading, flat,
                                               nullptr) &&
                        !bank.sampler.actorPalette().data,
                    "Beyond action endpoint");
            require(!bank.sampler.sampleAction(s.id, pose.name, -1, s.x, s.z, heading, flat, nullptr) &&
                        !bank.sampler.actorPalette().data,
                    "Negative action time retained palette");
            require(!bank.sampler.sampleAction(s.id, "invalid-action", pose.time, s.x, s.z, heading, flat,
                                               nullptr) &&
                        !bank.sampler.actorPalette().data,
                    "Invalid action retained palette");
            require(bank.sampler.sampleAction(s.id, pose.name, pose.time, s.x, s.z, heading, flat, nullptr),
                    "Campaign action retry failed");
            const auto retried = bank.sampler.actorPalette();
            require(retried.data && retried.id == s.id && retried.count == saved.matrices.size() &&
                        retried.origin == saved.origin &&
                        std::memcmp(retried.data, saved.matrices.data(),
                                    retried.count * sizeof(motion::JointMatrix)) == 0,
                    "Campaign action retry differs");
            require(actionMark == allocations, "Campaign action allocated");
            expectedRows.push_back(std::move(saved));
            ++statuses[status];
            ++ready;
        }
        if (!expectedRows.empty()) {
            largestGroup = std::max(largestGroup, expectedRows.size());
            ++groups;
            std::vector<motion::CampaignAnimal> rows;
            std::vector<motion::AnimalSource> sources;
            std::size_t jointCapacity = 0;
            rows.reserve(expectedRows.size());
            sources.reserve(banks.size());
            for (const auto &entry : expectedRows) {
                rows.push_back(entry.animal);
                jointCapacity += entry.matrices.size();
            }
            for (auto &entry : banks)
                sources.push_back({entry.first, &entry.second->sampler});
            motion::PaletteExchange exchange(rows.size(), jointCapacity);
            auto validate = [&](motion::PaletteFrame got, std::uint64_t sequence, bool reversed) {
                require(got.batch && got.sequence == sequence && got.batch->size() == expectedRows.size(),
                        "Campaign group frame mismatch");
                for (std::size_t i = 0; i < expectedRows.size(); ++i) {
                    const auto &want = expectedRows[reversed ? expectedRows.size() - 1 - i : i];
                    const auto &batch = *got.batch;
                    require(batch.id(i) == want.animal.state.id && batch.count(i) == want.matrices.size() &&
                                batch.origin(i) == want.origin,
                            "Campaign group metadata mismatch");
                    require(std::memcmp(batch.data() + batch.offset(i), want.matrices.data(),
                                        want.matrices.size() * sizeof(motion::JointMatrix)) == 0,
                            "Campaign group palette mismatch");
                }
            };
            const auto groupMark = allocations;
            for (std::uint64_t sequence = 1; sequence <= 5; ++sequence) {
                if (sequence > 1)
                    std::reverse(rows.begin(), rows.end());
                require(motion::publishAnimals(exchange, sequence, rows.data(), rows.size(), sources.data(),
                                               sources.size(), elapsed, flat, nullptr),
                        "Campaign group publish failed");
            }
            require(groupMark == allocations, "Campaign group allocated");
            // Sequence 5 is in original order after two reversal pairs.
            auto bad = rows;
            bad.back().species = "missing-species";
            const auto badMark = allocations;
            require(!motion::publishAnimals(exchange, 6, bad.data(), bad.size(), sources.data(),
                                            sources.size(), elapsed, flat, nullptr),
                    "Bad group unexpectedly published");
            require(badMark == allocations, "Failed group allocated");
            auto published = exchange.acquire();
            validate(published, 5, false);
            exchange.release();
            const auto retryMark = allocations;
            std::reverse(rows.begin(), rows.end());
            require(motion::publishAnimals(exchange, 6, rows.data(), rows.size(), sources.data(),
                                           sources.size(), elapsed, flat, nullptr),
                    "Campaign group retry failed");
            published = exchange.acquire();
            validate(published, 6, true);
            exchange.release();
            if (rows.size() > 1) {
                rows.back().state.id = rows.front().state.id;
                require(!motion::publishAnimals(exchange, 7, rows.data(), rows.size(), sources.data(),
                                                sources.size(), elapsed, flat, nullptr),
                        "Duplicate identity accepted");
            }
            const motion::AnimalSource wrong{"absent", sources[0].sampler};
            require(!motion::publishAnimals(exchange, 7, rows.data(), 1, &wrong, 1, elapsed, flat, nullptr),
                    "Bad species accepted");
            require(!exchange.acquire().batch, "Partial group published");
            require(motion::publishAnimals(exchange, 7, nullptr, 0, nullptr, 0, elapsed, nullptr, nullptr),
                    "Empty group rejected");
            const auto empty = exchange.acquire();
            require(empty.batch && empty.sequence == 7 && empty.batch->size() == 0,
                    "Empty group not published");
            exchange.release();
            require(retryMark == allocations, "Campaign group retry allocated");
        }
    }
    require(groups == 4 && largestGroup == 16 && cases.size() == 4 && ready == 27 && gone == 10 &&
                !physical && banks.size() == 3 && statuses["attacking"] == 3 && statuses["entering"] == 13 &&
                statuses["retreating"] == 2 && statuses["waiting"] == 7 && statuses["walking"] == 2,
            "Unexpected campaign coverage");
    std::cout << "campaign groups=" << groups << " largest=" << largestGroup << " ";
    std::cout << "campaign animals ready=" << ready << " gone=" << gone << " physical=" << physical
              << " species=" << banks.size();
    for (const auto &s : statuses)
        std::cout << " " << s.first << "=" << s.second;
    std::cout << '\n';
}
} // namespace wild::animation
