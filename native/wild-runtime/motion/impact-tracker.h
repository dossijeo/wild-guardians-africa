#pragma once
#include "impact-owner.h"
#include "live-hit.h"
#include "campaign-animal.h"
#include <json.hpp>
#include <cmath>
#include <cstdint>
#include <string>

namespace wild::motion {
enum class OwnerEvent { invalid, waiting, entered, active, released, unmatched };
// One tracked actor per instance. Source JSON is owned, not borrowed from a view.
class ImpactTracker {
    nlohmann::json source_;
    std::string session_, sourceSpecies_;
    ImpactOwner owner_{};
    LiveHit releasedHit_{};
    std::string releasedSpecies_;
    std::uint64_t lastSeq_ = 0, sourceSeq_ = 0, trackedId_ = 0;
    double sourceTime_ = 0, sourceKey_ = 0, sourceImpactAt_ = 0;
    double lastElapsed_ = 0;
    bool owns_ = false, matched_ = false;

  public:
    OwnerEvent observe(const nlohmann::json &view, std::uint64_t id) noexcept {
        try {
            if (!id || (trackedId_ && trackedId_ != id) || !view.is_object())
                return OwnerEvent::invalid;
            const auto &meta = view.at("impactOwners");
            if (!meta.is_object() || !meta.at("session").is_string() ||
                !meta.at("seq").is_number_unsigned() || !meta.at("rows").is_array() ||
                !view.at("elapsed").is_number())
                return OwnerEvent::invalid;
            const auto &session = meta.at("session").get_ref<const std::string &>();
            const auto seq = meta.at("seq").get<std::uint64_t>();
            const double elapsed = view.at("elapsed").get<double>();
            if (session.empty() || !seq || seq <= lastSeq_ || (!session_.empty() && session_ != session) ||
                !std::isfinite(elapsed) || elapsed < lastElapsed_)
                return OwnerEvent::invalid;
            ImpactOwner candidate{};
            const auto state = readImpactOwner(view, id, candidate);
            if (state == OwnerRead::invalid)
                return OwnerEvent::invalid;
            if (state == OwnerRead::present &&
                (candidate.id != id || candidate.seq != seq || candidate.session != session))
                return OwnerEvent::invalid;
            if (state == OwnerRead::absent && !owns_) {
                const auto &actors = view.at("actors");
                if (!actors.is_array())
                    return OwnerEvent::invalid;
                const nlohmann::json *found = nullptr;
                LiveHit foundHit{};
                bool seen = false;
                std::string foundSpecies;
                for (const auto &row : actors)
                    if (row.is_object() && row.contains("magicImpact")) {
                        LiveHit h{};
                        if (!readLiveHit(row, id, h))
                            continue;
                        CampaignAnimal a{};
                        if (readCampaignAnimal(row, a) != AnimalRead::ready || a.state.id != id)
                            return OwnerEvent::invalid;
                        if (seen || h.key > elapsed)
                            return OwnerEvent::invalid;
                        seen = true;
                        // The first ordinary row after recovery can still carry the
                        // resolved hit. It cannot seed a new physical launch.
                        if (h.hit.at < elapsed) {
                            if (releasedHit_.id != h.id || releasedSpecies_ != a.species ||
                                releasedHit_.key != h.key || releasedHit_.radius != h.radius ||
                                releasedHit_.hit.at != h.hit.at || releasedHit_.hit.point != h.hit.point ||
                                releasedHit_.hit.direction != h.hit.direction ||
                                releasedHit_.hit.ground != h.hit.ground ||
                                releasedHit_.hit.intensity != h.hit.intensity)
                                return OwnerEvent::invalid;
                            continue;
                        }
                        found = &row;
                        foundHit = h;
                        foundSpecies = std::string(a.species);
                    }
                if (found) {
                    nlohmann::json copy = *found;
                    source_ = std::move(copy);
                    sourceSpecies_ = std::move(foundSpecies);
                    sourceSeq_ = seq;
                    sourceTime_ = elapsed;
                    sourceKey_ = foundHit.key;
                    sourceImpactAt_ = foundHit.hit.at;
                } else {
                    source_ = nullptr;
                    sourceSeq_ = 0;
                    sourceTime_ = 0;
                    sourceSpecies_.clear();
                }
            }
            if (session_.empty())
                session_ = session;
            lastElapsed_ = elapsed;
            lastSeq_ = seq;
            trackedId_ = id;
            if (state == OwnerRead::absent) {
                if (owns_) {
                    releasedHit_ = {};
                    releasedSpecies_.clear();
                    if (matched_ && readLiveHit(source_, id, releasedHit_))
                        releasedSpecies_ = std::move(sourceSpecies_);
                    owns_ = false;
                    matched_ = false;
                    source_ = nullptr;
                    sourceSeq_ = 0;
                    sourceTime_ = 0;
                    sourceSpecies_.clear();
                    owner_ = {};
                    return OwnerEvent::released;
                }
                return OwnerEvent::waiting;
            }
            if (!owns_) {
                owns_ = true;
                matched_ = sourceSeq_ && sourceSeq_ < seq && sourceTime_ <= candidate.since &&
                           candidate.phase == "falling" && candidate.impactAt <= candidate.since + 1e-8 &&
                           candidate.hasHit && candidate.palette && candidate.species == sourceSpecies_ &&
                           candidate.at == sourceKey_ && candidate.impactAt == sourceImpactAt_;
                owner_ = std::move(candidate);
                return matched_ ? OwnerEvent::entered : OwnerEvent::unmatched;
            }
            if (!candidate.palette || candidate.since != owner_.since ||
                candidate.species != owner_.species ||
                (candidate.hasHit &&
                 (!owner_.hasHit || candidate.at != owner_.at || candidate.impactAt != owner_.impactAt)))
                matched_ = false;
            // A temporarily absent magicImpact is not a new ownership event.
            if (!candidate.hasHit && owner_.hasHit) {
                candidate.at = owner_.at;
                candidate.impactAt = owner_.impactAt;
                candidate.hasHit = true;
            }
            owner_ = std::move(candidate);
            return matched_ ? OwnerEvent::active : OwnerEvent::unmatched;
        } catch (...) {
            return OwnerEvent::invalid;
        }
    }
    bool follows(const std::string &session, std::uint64_t id, std::uint64_t seq, double elapsed) const noexcept {
        return trackedId_ == id && session_ == session && lastSeq_ > seq && lastElapsed_ == elapsed;
    }
    const nlohmann::json &source() const noexcept { return source_; }
    double sourceTime() const noexcept { return sourceTime_; }
    const ImpactOwner &owner() const noexcept { return owner_; }
    void reset() noexcept {
        source_ = nullptr;
        session_.clear();
        sourceSpecies_.clear();
        owner_ = ImpactOwner{};
        releasedHit_ = {};
        releasedSpecies_.clear();
        lastElapsed_ = 0;
        lastSeq_ = sourceSeq_ = trackedId_ = 0;
        sourceTime_ = sourceKey_ = sourceImpactAt_ = 0;
        owns_ = matched_ = false;
    }
};
} // namespace wild::motion
