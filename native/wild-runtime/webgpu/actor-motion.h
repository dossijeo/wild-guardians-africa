#pragma once
#include <utility>
#include <cstring>
#include "actor-view.h"
#include "motion-bank.h"
#include "../beast-links.h"
#include "../motion/campaign-exit-queue.h"

namespace wild::webgpu {
// Surface-local history only. The worker never waits for a model, clock or renderer.
class ActorMotion {
    MotionBank bank_;
    std::unique_ptr<motion::AnimalDraw> draw_;
    std::unique_ptr<acting::BeastLinks> links_;
    // Borrowed until the next publication or prepare. Never used by the physics owner.
    const motion::PaletteBatch *display_ = nullptr;
    motion::CampaignExitQueue pending_;
    struct Stamp {
        std::string id;
        double at;
    };
    std::vector<Stamp> consumed_;
    std::string session_;
    double elapsed_ = 0;
    std::vector<uint8_t> staging_;
    size_t split_ = 0;
    WorldActor sampled_;

  public:
    uint8_t *reserve(unsigned motionSize, unsigned supportSize) {
        if (!motionSize || !supportSize || motionSize > 32u * 1024 * 1024 || supportSize > 8u * 1024 * 1024 ||
            split_)
            return nullptr;
        split_ = motionSize;
        staging_.resize(motionSize + supportSize);
        return staging_.data();
    }
    bool install(const char *species) {
        if (!species || !split_)
            return false;
        auto split = std::exchange(split_, 0);
        std::vector<uint8_t> bytes;
        bytes.swap(staging_);
        if (!bank_.install(species, bytes.data(), split, bytes.data() + split, bytes.size() - split))
            return false;
        if (!draw_) {
            draw_ = std::make_unique<motion::AnimalDraw>();
            links_ = std::make_unique<acting::BeastLinks>();
        }
        return true;
    }
    bool matches(const char *species, const std::vector<std::string> &joints) const {
        const auto asset = bank_.share(species);
        return asset && asset->asset.jointNames == joints;
    }
    bool accept(ActorView &view) {
        display_ = nullptr;
        if (view.session != session_ || view.elapsed < elapsed_) {
            if (draw_)
                draw_->clear();
            if (links_)
                links_->clear();
            pending_.clear();
            consumed_.clear();
            session_ = view.session;
        }
        elapsed_ = view.elapsed;
        consumed_.erase(std::remove_if(consumed_.begin(), consumed_.end(),
                                       [&](const auto &stamp) { return elapsed_ - stamp.at >= .30; }),
                        consumed_.end());
        for (auto &exit : view.exits) {
            if (elapsed_ - exit.at >= .30 ||
                std::any_of(consumed_.begin(), consumed_.end(),
                            [&](const auto &stamp) { return stamp.id == exit.id && stamp.at >= exit.at; }))
                continue;
            if (!pending_.offer(std::move(exit)))
                return false;
        }
        view.exits.clear();
        return true;
    }
    template <class Height> bool prepare(const ActorView &view, Height height, bool animate) {
        display_ = nullptr;
        if (!draw_)
            return true;
        const auto failed = pending_.process(
            view.actors, view.hits, elapsed_,
            [&](const std::string &species) { return bank_.share(species); },
            [&](uint64_t id, std::shared_ptr<const motion::AnimalMotion> asset, const motion::PoseView &pose,
                double at) {
                if (!draw_->exits.start(id, std::move(asset), pose, at))
                    return false;
                consumed_.push_back({"animal-" + std::to_string(id), at});
                return true;
            });
        if (failed)
            return false;
        struct Surface {
            Height read;
            float heightAt(float x, float z) const { return read(x, z); }
        };
        const Surface surface{height};
        const auto priorExits = draw_->exits.draws;
        if (!draw_->prepare(bank_, surface, view.actors, view.hits, elapsed_)) {
            links_->clear();
            return false;
        }
        display_ = links_->present(bank_, surface, view.actors, draw_->batch(), view.hits, nullptr, 0,
                                   elapsed_, animate && priorExits == draw_->exits.draws);
        return true;
    }
    // Borrow one row at a time. Never modify the actor publication, which may
    // be used again when another model becomes resident.
    const WorldActor *sample(size_t index, const WorldActor &actor) {
        if (!actor.sampleId)
            return &actor;
        if (!draw_ || !draw_->rows())
            return nullptr;
        sampled_ = actor;
        if (!draw_->rows()->apply(index, sampled_) || !sampled_.motionId)
            return nullptr;
        return &sampled_;
    }
    bool append(const WorldActor &actor, size_t joints, std::vector<float> &out) const {
        if (!actor.motionId || !display_)
            return false;
        const auto &batch = *display_;
        auto i = actor.motionIndex;
        if (i >= batch.size() || batch.id(i) != actor.motionId || batch.count(i) != joints)
            return false;
        const size_t start = out.size();
        out.resize(start + joints * 16);
        std::memcpy(out.data() + start, batch.data() + batch.offset(i), joints * sizeof(motion::JointMatrix));
        return true;
    }
#ifdef WILD_WEB_PROBE
    bool linked() const { return display_ && draw_ && display_ != draw_->batch(); }
    unsigned ends() const { return draw_ ? draw_->exits.ends : 0; }
    unsigned starts() const { return draw_ ? draw_->exits.starts : 0; }
    unsigned blends() const { return draw_ ? draw_->exits.draws : 0; }
    unsigned failures() const { return draw_ ? draw_->exits.failures : 0; }
#endif
};
} // namespace wild::webgpu
