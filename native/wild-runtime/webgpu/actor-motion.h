#pragma once
#include <utility>
#include "actor-view.h"
#include "motion-bank.h"
#include "../motion/render-palette.h"
#include "../animal-presentation.h"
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
    std::array<unsigned, 6> lengths_{};

  public:
    uint8_t *reserve(unsigned motionSize, unsigned supportSize, unsigned collider = 0, unsigned recovery = 0,
                     unsigned manifest = 0, unsigned clips = 0) {
        const unsigned mib = 1u << 20;
        const bool extra = collider || recovery || manifest || clips;
        if (!motionSize || !supportSize || motionSize > 32 * mib || supportSize > 8 * mib || !staging_.empty() ||
            (extra && (!collider || collider > 72 + 32 + 4096 * 36 || !recovery || recovery > 8 * mib ||
                       !manifest || manifest > mib || !clips || clips > 8 * mib))) return nullptr;
        lengths_ = {motionSize, supportSize, collider, recovery, manifest, clips};
        staging_.resize(motionSize + supportSize + collider + recovery + manifest + clips);
        return staging_.data();
    }
    bool install(const char *species) {
        if (!species || staging_.empty())
            return false;
        std::vector<uint8_t> bytes;
        bytes.swap(staging_);
        std::array<motion::ImpactAssets::Bytes, 4> extras{};
        size_t cursor = lengths_[0] + lengths_[1];
        for (size_t i = 0; i < extras.size(); ++i) {
            extras[i] = {bytes.data() + cursor, lengths_[i + 2]};
            cursor += lengths_[i + 2];
        }
        if (!bank_.install(species, bytes.data(), lengths_[0], bytes.data() + lengths_[0], lengths_[1],
                           lengths_[2] ? &extras : nullptr))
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
        const auto sampled = wild::render::sampleAnimals(*draw_, *links_, bank_, surface, view.actors,
                                                         view.hits, elapsed_, animate);
        if (!sampled.complete) {
            links_->clear();
            return false;
        }
        display_ = sampled.display;
        return true;
    }
    const motion::SampleRows *rows() const { return draw_ ? draw_->rows() : nullptr; }
    const motion::PaletteBatch *batch() const { return display_; }
#ifdef WILD_WEB_PROBE
    bool linked() const { return display_ && draw_ && display_ != draw_->batch(); }
    unsigned ends() const { return draw_ ? draw_->exits.ends : 0; }
    unsigned starts() const { return draw_ ? draw_->exits.starts : 0; }
    unsigned blends() const { return draw_ ? draw_->exits.draws : 0; }
    unsigned failures() const { return draw_ ? draw_->exits.failures : 0; }
#endif
};
} // namespace wild::webgpu
