#pragma once
// Preserve the existing Windows transitive AnimalBank include; web supplies
// its own bank and does not instantiate the threaded filesystem loader.
#if !defined(__EMSCRIPTEN__)
#include "animal-bank.h"
#endif
#include "animal-sampler.h"
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
#include "campaign-exits.h"
#endif
#include "beast-acting.h"
#include "arrival-stop.h"
#include "live-animal.h"
#include "live-hit.h"
#if defined(WILD_CAMPAIGN_FRAMES) && (defined(WILD_CPP_HOST) || defined(__EMSCRIPTEN__))
#include "guardian-fall.h"
#endif
#include "palette-batch.h"
#include "sample-rows.h"
#include "../world-frame.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <limits>
#include <memory>
#include <vector>

namespace wild::motion {
// Single render-thread owner. Histories and palette rows belong to this draw instance.
class AnimalDraw {
    static constexpr std::size_t maxActors = 128, maxJoints = 80;
    struct Slot {
        std::uint64_t id = 0;
        unsigned species = 0;
        WorldActor::Stance stance=WorldActor::Stance::none;
        double since=0, stillSince=-1;
        ArrivalStop stop{};
#if defined(WILD_CAMPAIGN_FRAMES) && (defined(WILD_CPP_HOST) || defined(__EMSCRIPTEN__))
        std::unique_ptr<GuardianFall> fall;
#endif
        void retire() noexcept { *this = Slot{}; }
    };
    PaletteBatch batch_{maxActors, maxActors * maxJoints, 0};
    SampleRows rows_{};
    std::unique_ptr<ArrivalScratch> arrival_=std::make_unique<ArrivalScratch>();
    std::array<std::optional<acting::HeadChain>,5> heads_{};
    // Keep ownership tags compact. Only touch the rotations of actors sampled this frame.
    std::array<Slot, maxActors> slots_{};
    std::unique_ptr<ImpactHistory[]> histories_ = std::make_unique<ImpactHistory[]>(maxActors);
    static unsigned species(std::string_view s) noexcept {
        return s == "warthog"   ? 1
               : s == "lion"    ? 2
               : s == "rhino"   ? 3
               : s == "hyena"   ? 4
               : s == "buffalo" ? 5
                                : 0;
    }
    void resetFrame() noexcept {
        rows_.clear();
        batch_.reset();
    }
    // The logical footprint can still be interpolating. Anchor the batch
    // to the presented row while preserving each physical world joint.
    bool appendAnchored(std::size_t index, const WorldActor &actor, ActorPalette pose,
                        std::array<JointMatrix,maxJoints> &copy,
                        std::array<float, 2> contact = {}) noexcept {
        if (pose.id != actor.sampleId || !pose.data || !pose.count || pose.count > maxJoints)
            return false;
        if (pose.origin[0] != actor.x || pose.origin[2] != actor.z) {
            for (std::size_t j = 0; j < pose.count; ++j) {
                copy[j] = pose.data[j];
                copy[j].v[12] += float(pose.origin[0] - actor.x);
                copy[j].v[14] += float(pose.origin[2] - actor.z);
            }
            pose.origin[0] = actor.x;
            pose.origin[2] = actor.z;
            pose.data = copy.data();
        }
        return batch_.appendPalette(pose.id, pose.origin, pose.data, pose.count, contact) &&
               rows_.add(index, batch_);
    }

  public:
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    CampaignExits exits;
#endif
    AnimalDraw() = default;
    AnimalDraw(const AnimalDraw &) = delete;
    AnimalDraw &operator=(const AnimalDraw &) = delete;
    AnimalDraw(AnimalDraw &&) = delete;
    AnimalDraw &operator=(AnimalDraw &&) = delete;
    template<class Bank, class Frame>
    bool prepare(Bank &bank, const Frame &frame, const std::vector<WorldActor> &source,
                 const std::vector<LiveHit> &hits = {}, double elapsed = 0,
                 const ActorPalette *physical = nullptr, std::size_t count = 0) {
        resetFrame();
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        exits.beginFrame();
#endif
        auto fail = [&]() noexcept {
            clear();
            return false;
        };
        if (!std::isfinite(elapsed) || elapsed < 0)
            return fail();
        for (std::size_t i = 0; i < source.size(); i++) {
            const auto &a = source[i];
            if (!a.sampleId)
                continue;
            if (!species(a.model) || !std::isfinite(a.x) || !std::isfinite(a.z) || !std::isfinite(a.yaw) ||
                !std::isfinite(a.time) || a.time < 0 || a.clip.empty() || a.motionId || !a.bones.empty())
                return fail();
            for (std::size_t j = 0; j < i; j++)
                if (source[j].sampleId == a.sampleId)
                    return fail();
        }
        for (std::size_t i = 0; i < hits.size(); i++) {
            const auto &h = hits[i];
            if (!h.id || h.key < 0 || h.hit.at < 0 || h.hit.intensity < 0 || !std::isfinite(h.key) ||
                !std::isfinite(h.radius) || h.radius <= 0 || !std::isfinite(h.hit.at) ||
                !std::isfinite(h.hit.ground) || !std::isfinite(h.hit.intensity))
                return fail();
            for (double v : h.hit.point)
                if (!std::isfinite(v))
                    return fail();
            for (double v : h.hit.direction)
                if (!std::isfinite(v))
                    return fail();
            for (std::size_t j = 0; j < i; j++)
                if (hits[j].id == h.id)
                    return fail();
        }
        if ((count && !physical) || count > maxActors)
            return fail();
        for (std::size_t i = 0; i < count; ++i) {
            const auto &p = physical[i];
            if (!p.id || (p.data == nullptr) != (p.count == 0) || p.count > maxJoints)
                return fail();
            for (std::size_t j = 0; j < i; ++j)
                if (physical[j].id == p.id)
                    return fail();
            std::size_t eligible = 0;
            bool found = false;
            for (const auto &actor : source) {
                if (!actor.sampleId)
                    continue;
                if (actor.sampleId == p.id) {
                    if (eligible >= maxActors)
                        return fail();
                    found = true;
                    break;
                }
                ++eligible;
            }
            if (!found)
                return fail();
            if (p.data)
                for (double v : p.origin)
                    if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
                        return fail();
        }
        auto physicalFor = [&](std::uint64_t id) noexcept -> const ActorPalette * {
            for (std::size_t i = 0; i < count; ++i)
                if (physical[i].id == id)
                    return &physical[i];
            return nullptr;
        };
        bank.poll();
        // Retire missing owners, physical actors and species changes before reuse.
        for (auto &slot : slots_)
            if (slot.id) {
                bool present = false;
                std::size_t eligible = 0;
                for (const auto &actor : source)
                    if (actor.sampleId) {
                        if (eligible++ >= maxActors)
                            break;
                        if (actor.sampleId == slot.id && species(actor.model) == slot.species &&
                            !physicalFor(actor.sampleId)) {
                            present = true;
                            break;
                        }
                    }
                if (!present)
                    slot.retire();
            }
        const auto *context = &frame;
        auto surface = [](void *context, double x, double z) -> double {
            return (*static_cast<const Frame **>(context))
                ->heightAt(static_cast<float>(x), static_cast<float>(z));
        };
        std::size_t eligible = 0;
        for (std::size_t i = 0; i < source.size(); i++) {
            const auto &actor = source[i];
            if (!actor.sampleId)
                continue;
            if (eligible++ >= maxActors)
                continue;
            if (const auto *row = physicalFor(actor.sampleId)) {
                // A zero-size null row is an explicitly pending physical owner.
                if (!row->data)
                    continue;
                if (row->count > maxActors * maxJoints - batch_.used() ||
                    !batch_.appendPalette(row->id, row->origin, row->data, row->count) ||
                    !rows_.add(i, batch_))
                    return fail();
                continue;
            }
            Slot *slot = nullptr;
            for (auto &s : slots_)
                if (s.id == actor.sampleId) {
                    slot = &s;
                    break;
                }
            auto *sampler = bank.request(actor.model);
            if (!sampler) {
                if (slot)
                    slot->retire();
                continue;
            }
            if (!slot)
                for (auto &s : slots_)
                    if (!s.id) {
                        slot = &s;
                        histories_[slot - slots_.data()].reset();
                        slot->id = actor.sampleId;
                        slot->species = species(actor.model);
                        break;
                    }
            if (!slot)
                continue;
            const LiveHit *hit = nullptr;
            for (const auto &h : hits)
                if (h.id == actor.sampleId) {
                    hit = &h;
                    break;
                }
            std::array<JointMatrix,maxJoints> copy;
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
            if (hit) exits.onHit(actor.sampleId, hit->hit.at);
#endif
#if defined(WILD_CAMPAIGN_FRAMES) && (defined(WILD_CPP_HOST) || defined(__EMSCRIPTEN__))
            if (hit && hit->knockdown && elapsed >= hit->hit.at) {
                if (!slot->fall || slot->fall->key != hit->key) {
                    if (auto assets = bank.impact(actor.model))
                        slot->fall = std::make_unique<GuardianFall>(std::move(assets), *hit, *sampler,
                                                                   actor.yaw, surface, &context, frame);
                }
                if (slot->fall) {
                    const auto pose = slot->fall->sample(elapsed - hit->hit.at, surface, &context);
                    if (pose.data) {
                        auto shift = slot->fall->contactShift();
                        shift[0] += float(pose.origin[0] - actor.x);
                        shift[1] += float(pose.origin[2] - actor.z);
                        if (!appendAnchored(i, actor, pose, copy, shift)) return fail();
                        continue;
                    }
                }
            } else slot->fall.reset();
#endif
            if (!sampler->sampleAction(actor.sampleId, actionName(actor.clip), actor.time, actor.x, actor.z,
                                       actor.yaw, surface, &context, &histories_[slot - slots_.data()],
                                       hit ? &hit->hit : nullptr, elapsed, hit ? hit->radius : .7,
                                       hit ? std::optional<double>(hit->key) : std::nullopt))
                return fail();
            const auto row = sampler->actorPalette();
            if (!row.data || row.id != actor.sampleId || !row.count)
                return fail();
            if (row.count > maxJoints || row.count > maxActors * maxJoints - batch_.used()) {
                slot->retire();
                continue;
            }
            for (double v : row.origin)
                if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
                    return fail();
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
            if (const auto mixed = exits.sample(actor.sampleId, sampler->launchPose(), elapsed); mixed.data) {
                if (mixed.count != row.count || !appendAnchored(i, actor, mixed, copy))
                    return fail();
                continue;
            }
#endif
            const auto stance=hit || (actor.clip!="walk" && actor.clip!="run") ?
                              WorldActor::Stance::none : actor.stance;
            slot->stop.observe(stance,actor.clip,actor.time,elapsed,slot->since);
            if (stance!=slot->stance || elapsed<slot->since) {
                slot->stance=stance;
                slot->since=elapsed;
            }
            const bool still=stance==WorldActor::Stance::pause && actor.clip=="walk" && actor.time==0;
            if (!still) slot->stillSince=-1;
            else if (slot->stillSince<0 || elapsed<slot->stillSince) slot->stillSince=elapsed;
            auto data=row.data;
            if (stance!=WorldActor::Stance::none && (elapsed-slot->since<2.5 || still)) {
                auto a=elapsed-slot->since<2.5
                    ? acting::reaction(stance,actor.model,actor.sampleId,elapsed-slot->since)
                    : acting::watch(actor.model,actor.sampleId,elapsed-slot->stillSince);
                if (slot->stop.active(elapsed)) {
                    const auto motion=bank.share(actor.model);
                    if (motion && slot->stop.render(motion->asset,motion->support,sampler->launchPose(),
                                                   row,elapsed,surface,&context,*arrival_,copy.data(),a))
                        data=copy.data();
                    else
                        slot->stop={};
                }
                if (a.pitch || a.yaw || a.roll) {
                    auto &head=heads_[slot->species-1];
                    if (!head) head.emplace(sampler->asset());
                    if (data!=copy.data()) std::copy_n(data,row.count,copy.data());
                    if (head->apply(copy.data(),row.count,actor.yaw,a)) data=copy.data();
                }
            }
            if (!batch_.appendPalette(row.id, row.origin, data, row.count) || !rows_.add(i, batch_))
                return fail();
        }
        if (batch_.size() && !rows_.valid(source))
            return fail();
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        exits.endFrame();
#endif
        return !bank.failed();
    }
    const PaletteBatch *batch() const noexcept { return batch_.size() ? &batch_ : nullptr; }
    const SampleRows *rows() const noexcept { return batch_.size() ? &rows_ : nullptr; }
    void clear() noexcept {
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        exits.clear();
#endif
        resetFrame();
        for (auto &head:heads_) head.reset();
        for (auto &slot : slots_)
            slot.retire();
    }
};
} // namespace wild::motion
