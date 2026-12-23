#pragma once
#include "raid-scene.h"
#include "motion-file.h"
#include "motion-actor.h"
#include "../../motion/campaign-animal.h"
#include "../../motion/animal-group.h"
#include <algorithm>
#include <array>
#include <filesystem>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
struct RaidPoses {
  private:
    const RaidScene &scene_;
    const WorldFrame *frame_;
    MotionAsset asset_;
    SupportAsset support_;
    motion::AnimalSampler sampler_;
    std::array<motion::CampaignAnimal, 6> rows_{};
    static double terrain(void *ctx, double x, double z) {
        return (*static_cast<const WorldFrame **>(ctx))
            ->heightAt(static_cast<float>(x), static_cast<float>(z));
    }

  public:
    std::vector<WorldActor> actors, reference;
    motion::PaletteExchange exchange;
    RaidPoses(const RaidScene &scene, const std::filesystem::path &packs)
        : scene_(scene), frame_(&scene.frame), asset_(loadMotionFile(packs / "warthog.wgm2")),
          support_(loadSupportFile(packs / "warthog.wgs1")), sampler_(asset_, support_),
          exchange(6, asset_.rig.jointCount() * 6) {
        if (asset_.species != "warthog" || !scene_.snapshot.contains("raid"))
            throw std::runtime_error("Invalid raid scene");
        const auto &animals = scene_.snapshot.at("raid").at("animals");
        if (!animals.is_array() || animals.size() != rows_.size())
            throw std::runtime_error("Expected six raid animals");
        actors.reserve(rows_.size());
        reference.reserve(rows_.size());
        int attacking = 0, entering = 0;
        for (std::size_t i = 0; i < rows_.size(); i++) {
            const auto &row = animals.at(i);
            if (motion::readCampaignAnimal(row, rows_[i]) != motion::AnimalRead::ready ||
                rows_[i].species != "warthog")
                throw std::runtime_error("Invalid ordinary warthog");
            for (std::size_t j = 0; j < i; j++)
                if (rows_[j].state.id == rows_[i].state.id)
                    throw std::runtime_error("Duplicate raid animal");
            if (rows_[i].state.status == "attacking")
                attacking++;
            else if (rows_[i].state.status == "entering")
                entering++;
            else
                throw std::runtime_error("Unexpected raid status");
            if (!sampler_.sample(rows_[i].state, scene_.elapsed, terrain, &frame_))
                throw std::runtime_error("Cannot sample raid animal");
            const std::string clip(motion::animalClipName(rows_[i].state));
            auto original = fromMotionBatch(sampler_.batch(), "warthog", clip.c_str());
            original.id = row.at("id").get<std::string>();
            WorldActor external;
            external.id = original.id;
            external.model = "warthog";
            external.motionId = rows_[i].state.id;

            reference.push_back(std::move(original));
            actors.push_back(std::move(external));
        }
        if (attacking != 3 || entering != 3)
            throw std::runtime_error("Unexpected raid composition");
    }
    bool publish(std::uint64_t sequence, bool reverse) {
        auto ordered = rows_;
        if (reverse)
            std::reverse(ordered.begin(), ordered.end());
        const motion::AnimalSource source{"warthog", &sampler_};
        return motion::publishAnimals(exchange, sequence, ordered.data(), ordered.size(), &source, 1,
                                      scene_.elapsed, terrain, &frame_);
    }
};
} // namespace wild::animation
