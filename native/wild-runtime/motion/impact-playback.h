#pragma once
#include "impact-player.h"
#include "animal-bank.h"
#include "palette-batch.h"
#include "../campaign-loader.h"
#include <cstdio>
#include <algorithm>
#include <array>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// The live reply owns the lifecycle. Drawing can skip entire publications without
// delaying the game, losing the launch pose or keeping a released palette alive.
class ImpactPlayback {
    static constexpr unsigned capacity = 3;
    struct Slot {
        ImpactTracker tracker, launch;
        std::unique_ptr<ImpactPlayer> player;
        std::string name, species;
        std::uint64_t id = 0, applied = 0;
        double entryTime = 0;
        bool active = false, returning = false, bridge = false, blending = false, unavailable = false;
    };
    using Loaded = std::unique_ptr<ImpactPlayer>;
    BackgroundJob<Loaded> reader;
    Slot *loading = nullptr;
    std::array<Slot, capacity> slots;
    std::filesystem::path directory;
    double elapsed = 0;
    std::vector<WorldActor> staged;
    std::array<ActorPalette, capacity> physical{};
    size_t count = 0;
    unsigned hold = 0;
    bool restoring = false, restoreOnReadError = true;
    const std::vector<WorldActor> &omitUnposed(const std::vector<WorldActor> &source) {
        count = 0;
        staged.clear();
        for (const auto &actor : source)
            if (actor.sampleId || !actor.bones.empty() || actor.id.rfind("animal-", 0) != 0)
                staged.push_back(actor);
        return staged;
    }
    void require(bool ok, const char *why) {
        if (!ok) {
            ++stats.failures;
            throw std::runtime_error(why);
        }
    }
    void cancel(Slot &s) {
        if (loading == &s) {
            reader.cancel();
            loading = nullptr;
        }
        s.player.reset();
        s.applied = 0;
        s.launch.reset();
        s.active = false;
    }
    void unavailable(Slot &s, const char *why) noexcept {
        s.unavailable = true;
        ++stats.readFailures;
        if (restoreOnReadError)
            requestPalettes(why);
        std::fprintf(stderr, "Impact asset %s (%s): %s\n", s.name.c_str(), s.species.c_str(), why);
    }
    void schedule(AnimalBank &bank) {
        if (loading)
            return;
        for (auto &s : slots) {
            if (s.species.empty() || s.returning || s.player || s.unavailable)
                continue;
            // Keep the resident ordinary data alive even if the request is
            // cancelled and the bank closes before the I/O thread finishes.
            auto motion = bank.share(s.species);
            if (!motion) {
                bank.request(s.species);
                bank.poll();
                if (bank.failed(s.species))
                    unavailable(s, "Motion unavailable");
                continue;
            }
            std::shared_ptr<const ImpactAssets> assets;
            for (const auto &other : slots)
                if (other.player && other.species == s.species) {
                    assets = other.player->sharedAssets();
                    break;
                }
            if (assets)
                ++stats.reused;
            else
                ++stats.loads;
            try {
                reader.start(std::packaged_task<Loaded()>(
                    [dir = directory, motion = std::move(motion), assets = std::move(assets)] {
                        return std::make_unique<ImpactPlayer>(
                            assets ? assets : std::make_shared<const ImpactAssets>(dir, motion));
                    }));
                loading = &s;
            } catch (const std::exception &error) {
                unavailable(s, error.what());
            }
            break;
        }
    }

  public:
    struct Stats {
        unsigned exitStarts = 0, exitFrames = 0, exitEnds = 0, readFailures = 0, failedFrames = 0;
        unsigned entered = 0, released = 0, pending = 0, drawn = 0, recovering = 0, failures = 0,
                 ordinaryAfter = 0, assetWait = 0, catchUp = 0, handoff = 0, loads = 0, reused = 0;
    } stats;
    // Changing the presentation format is one-way for this session. Keep the
    // authoritative clock running and never display a stale or invented pose.
    void requestPalettes(const char *reason) noexcept {
        if (!enabled() || restoring)
            return;
        std::fprintf(stderr, "Restoring session impact palettes: %s\n", reason);
        restoring = true;
        count = 0;
    }
    bool needsPalettes() const noexcept { return restoring; }
    void open(std::filesystem::path dir, unsigned delayFrames = 0, bool restoreOnError = true) {
        restoreOnReadError = restoreOnError;
        close();
        directory = std::move(dir);
        hold = delayFrames;
        stats = {};
    }
    bool enabled() const noexcept { return !directory.empty(); }
    void close() {
        reader.cancel();
        loading = nullptr;
        slots = {};
        count = 0;
        staged.clear();
        directory.clear();
        restoring = false;
    }
    void shutdown() {
        close();
        reader.shutdown();
    }

    void accept(const nlohmann::json &view, const std::vector<LiveHit> &hits, const WorldFrame &frame) try {
        if (!enabled())
            return;
        if (restoring) {
            if (!view.contains("impactOwners"))
                close();
            return;
        }
        require(view.at("palettes").empty() && !view.contains("localPhysics"), "Unexpected live pose data");
        elapsed = view.at("elapsed");
        // Start tracking at the ordinary pre-contact sample. An old hit on
        // a resumed or recovered animal is not evidence for a new launch.
        for (const auto &hit : hits) {
            if (hit.hit.at < elapsed ||
                std::any_of(slots.begin(), slots.end(), [&](auto &s) { return s.id == hit.id; }))
                continue;
            auto slot = std::find_if(slots.begin(), slots.end(), [](auto &s) { return !s.id; });
            require(slot != slots.end(), "Impact tracking capacity exceeded");
            slot->id = hit.id;
            slot->name = "animal-" + std::to_string(hit.id);
        }
        size_t active = 0;
        for (auto &s : slots) {
            if (!s.id)
                continue;
            auto event = s.tracker.observe(view, s.id);
            require(event != OwnerEvent::invalid && event != OwnerEvent::unmatched,
                    "Impact owner or launch source invalid");
            if (event == OwnerEvent::entered) {
                s.launch = s.tracker;
                s.entryTime = elapsed;
                require(s.species == s.tracker.owner().species, "Impact species changed");
                s.active = true;
                s.returning = false;
                ++stats.entered;
            } else if (event == OwnerEvent::released) {
                s.blending = s.applied && s.player->beginExit(s.id, elapsed);
                if (s.applied)
                    require(s.player->observe(event, s.tracker, s.id, elapsed, 0, frame),
                            "Native impact release failed");
                if (s.blending) {
                    s.active = false;
                    s.applied = 0;
                    ++stats.exitStarts;
                } else {
                    cancel(s);
                }
                s.returning = true;
                ++stats.released;
            } else if (event == OwnerEvent::waiting && !s.returning) {
                if (s.tracker.source().is_null()) {
                    cancel(s);
                    s = {};
                } else if (s.species.empty()) {
                    // Start I/O on the confirmed cast while the animal still walks.
                    // Neither the outcome nor the clock depends on this reader.
                    s.species = s.tracker.source().at("species").get<std::string>();
                }
            }
            if (s.active)
                ++active;
        }
        require(active == view.at("impactOwners").at("rows").size(), "Missing launch before ownership");
    } catch (const std::exception &error) {
        requestPalettes(error.what());
    }

    // One bounded step allowance per owner and update, independent of the number
    // of draw passes. A late resource catches up from its original confirmed time.
    void advance(const WorldFrame &frame, AnimalBank &bank) try {
        if (!enabled() || restoring)
            return;
        if (loading && hold) {
            if (loading->active)
                --hold;
        } else if (loading) {
            try {
                if (auto result = reader.poll()) {
                    loading->player = std::move(result);
                    loading = nullptr;
                }
            } catch (const std::exception &error) {
                // A failed reader owns no palette. Omit only this animal until
                // release. Do not retry every frame or stop the campaign clock.
                unavailable(*loading, error.what());
                loading = nullptr;
            }
        }
        schedule(bank);
        constexpr unsigned budget = 12;
        for (auto &s : slots) {
            if (!s.active || !s.player)
                continue;
            auto &p = *s.player;
            if (!s.applied) {
                require(p.observe(OwnerEvent::entered, s.launch, s.id, s.entryTime, 0, frame),
                        "Native launch failed");
                s.applied = s.launch.owner().seq;
                s.launch.reset();
            }
            if (s.applied != s.tracker.owner().seq) {
                require(p.observe(OwnerEvent::active, s.tracker, s.id, elapsed, budget, frame),
                        "Native impact step failed");
                s.applied = s.tracker.owner().seq;
            } else if (!p.ready())
                require(p.drain(elapsed, budget, frame), "Native impact catch-up failed");
        }
    } catch (const std::exception &error) {
        requestPalettes(error.what());
    }
    const ActorPalette *poses() const noexcept { return count ? physical.data() : nullptr; }
    size_t size() const noexcept { return count; }
    const std::vector<WorldActor> &project(const std::vector<WorldActor> &source,
                                           const WorldFrame &frame) try {
        if (restoring)
            return omitUnposed(source);
        count = 0;
        if (!enabled() ||
            std::none_of(slots.begin(), slots.end(), [](auto &s) { return s.active || s.returning; }))
            return source;
        staged = source;
        for (auto &s : slots) {
            if (!s.active && !s.returning)
                continue;
            auto row = std::find_if(staged.begin(), staged.end(), [&](auto &a) { return a.id == s.name; });
            if (row == staged.end()) {
                if (s.returning)
                    s = {};
                continue;
            }
            ActorPalette pose{};
            if (s.returning) {
                // The ordinary target may be a compact clip row for a few
                // replies. Blend from the last native recovery before switching
                // the sampler back to the ordinary bank.
                require((!row->sampleId || row->sampleId == s.id) && row->bones.empty() &&
                            row->model == s.species,
                        "Invalid impact exit");
                s.bridge = !row->sampleId;
                row->sampleId = s.id;
                if (!s.blending)
                    continue;
                pose = s.player->exitSample(*row, elapsed, frame);
            } else {
                require(!row->sampleId && row->bones.empty() && row->model == s.species,
                        "Conflicting impact sources");
                if (!s.player || !s.player->ready()) {
                    // A missing SampleRow alone would select the old baked animation.
                    staged.erase(row);
                    ++stats.pending;
                    if (s.unavailable)
                        ++stats.failedFrames;
                    else if (s.player)
                        ++stats.catchUp;
                    else
                        ++stats.assetWait;
                    continue;
                }
                pose = s.player->palette(frame);
            }
            require(pose.id == s.id && pose.data && pose.count, "Missing projected impact");
            physical[count++] = pose;
            row->sampleId = pose.id;
            row->x = float(pose.origin[0]);
            row->y = float(pose.origin[1]);
            row->z = float(pose.origin[2]);
            row->yaw = 0;
        }
        return staged;
    } catch (const std::exception &error) {
        requestPalettes(error.what());
        return omitUnposed(source);
    }
    void accepted(const PaletteBatch *batch) try {
        if (!enabled() || restoring)
            return;
        for (auto &s : slots) {
            if (!s.active && !s.returning)
                continue;
            bool found = false;
            if (batch)
                for (size_t i = 0; i < batch->size(); ++i)
                    if (batch->id(i) == s.id)
                        found = true;
            if (s.returning && found) {
                if (s.blending) {
                    ++stats.exitFrames;
                    if (s.player->exitComplete()) {
                        s.blending = false;
                        ++stats.exitEnds;
                    }
                    ++stats.handoff;
                } else if (s.bridge)
                    ++stats.handoff;
                else {
                    ++stats.ordinaryAfter;
                    s = {};
                }
            } else if (s.active && found) {
                require(s.player && s.player->ready(), "Published pending impact");
                ++stats.drawn;
                if (s.player->recovering())
                    ++stats.recovering;
            }
        }
    } catch (const std::exception &error) {
        requestPalettes(error.what());
    }
};
} // namespace wild::motion
