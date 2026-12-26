#pragma once
#include "animal-motion.h"
#include "live-hit.h"
#include "../campaign-physics/exit-view.h"
#include "../world-frame.h"
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace wild::motion {
// Single render-thread owner. Exits already passed FrameSession validation.
// Entries own TRS; never retain pointers into the frame or the WASM heap.
class CampaignExitQueue {
    static constexpr std::size_t capacity = 128;
    std::vector<wild::campaign::ExitView> pending_;

  public:
    CampaignExitQueue() { pending_.reserve(capacity); }
    std::size_t size() const noexcept { return pending_.size(); }
    void clear() noexcept { pending_.clear(); }
    bool offer(wild::campaign::ExitView exit) {
        if (exit.id.empty() || exit.species.empty() || !std::isfinite(exit.at) || exit.at < 0 ||
            exit.transforms.size() < 3 || exit.transforms.size() > 258)
            return false;
        auto old = std::find_if(pending_.begin(), pending_.end(),
                                [&](const auto &entry) { return entry.id == exit.id; });
        if (old != pending_.end()) {
            if (exit.at > old->at)
                *old = std::move(exit);
            else if (exit.at == old->at) {
                if (exit.species != old->species || exit.transforms.size() != old->transforms.size())
                    return false;
                for (std::size_t i = 0; i < exit.transforms.size(); ++i)
                    if (exit.transforms[i].v != old->transforms[i].v)
                        return false;
            }
            return true; // identical or older publications never restart an exit
        }
        if (pending_.size() == capacity)
            return false;
        pending_.push_back(std::move(exit));
        return true;
    }
    // share(species) returns the resident shared AnimalMotion or null without I/O.
    // start(id, asset, pose, at) owns/copies the pose before returning.
    // Returns rejected starts, allowing the caller to log without retrying corrupt data.
    template <class Share, class Start>
    unsigned process(const std::vector<WorldActor> &actors, const std::vector<LiveHit> &hits, double now,
                     Share share, Start start) {
        if (!std::isfinite(now) || now < 0) {
            clear();
            return 1;
        }
        unsigned rejected = 0;
        for (auto it = pending_.begin(); it != pending_.end();) {
            const auto actor = std::find_if(actors.begin(), actors.end(), [&](const auto &a) {
                return a.sampleId && a.id == it->id && a.model == it->species;
            });
            const bool hit =
                actor != actors.end() && std::any_of(hits.begin(), hits.end(), [&](const auto &h) {
                    return h.id == actor->sampleId && h.hit.at >= it->at;
                });
            if (actor == actors.end() || now - it->at >= .30 || hit) {
                it = pending_.erase(it);
                continue;
            }
            auto asset = share(it->species);
            if (!asset) {
                ++it;
                continue;
            }
            if (asset->asset.species != it->species) {
                ++rejected;
                it = pending_.erase(it);
                continue;
            }
            const auto &t = it->transforms;
            if (!start(actor->sampleId, std::move(asset), PoseView{t[0], t[1], t.data() + 2, t.size() - 2},
                       it->at))
                ++rejected;
            it = pending_.erase(it);
        }
        return rejected;
    }
};
} // namespace wild::motion
