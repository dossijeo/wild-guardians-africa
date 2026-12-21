#pragma once
#include "campaign-loader.h"
#include "campaign-view.h"
#include "world-controls.h"
#include "world-renderer.h"
#include "live-world.h"
#include "tutorial-routing.h"
#include "tutorial-narrator.h"
#include <stdexcept>

class WorldView {
    struct Draft {
        std::unique_ptr<WorldFrame> frame;
        std::shared_ptr<WorldPreparedAssets> assets;
    };
    BackgroundJob<std::unique_ptr<Draft>> worker;
    std::shared_ptr<std::atomic_bool> loadCancelled;
    std::unique_ptr<WorldFrame> frame;
    WorldControls controls;
    LiveWorld live;
    CampaignView card;
    TutorialRouting tutorial{live.reading};
    std::unique_ptr<TutorialVoice> voice;
    std::unique_ptr<TutorialNarrator> narrator;
    bool suspended = false;
    bool showReading() const {
        return live.reading.view().has_value() && !card.active && !controls.bloqueaReloj();
    }
    float elapsed = 0;
    bool itemsChanged = false;

  public:
    WorldRenderer renderer;
    bool active = false;
    bool fresh() const { return card.fresh; }
    bool ready() const { return bool(frame); }
    void begin(const Campaign &snapshot, float night) {
        if (loadCancelled)
            loadCancelled->store(true, std::memory_order_relaxed);
        loadCancelled = std::make_shared<std::atomic_bool>(false);
        const auto cancelled = loadCancelled;
        const char *base = SDL_GetBasePath();
        if (!base)
            throw std::runtime_error(SDL_GetError());
        const auto dir = std::filesystem::u8path(base);
        worker.start(std::packaged_task<std::unique_ptr<Draft>()>([game = snapshot, night, dir, cancelled] {
            auto result = std::make_unique<Draft>();
            result->frame = std::make_unique<WorldFrame>(generateWorld(game));
            populateWorld(*result->frame, game);
            result->frame->night = night;
            result->assets = WorldRenderer::readAssets(*result->frame, dir, cancelled);
            return result;
        }));
    }
    // Called outside the swapchain pass. Admission precedes publication of a new slot.
    void poll() {
        auto result = worker.poll();
        if (!result)
            return;
        if (!renderer.load(*result->frame, std::move(result->assets)))
            throw std::runtime_error(renderer.error);
        auto &ready = *result->frame;
        SDL_Log("world biome=%d chunks=%zu items=%zu focus=(%.2f,%.2f,%.2f) night=%.2f", ready.biome,
                ready.chunks.size(), ready.items.size(), ready.x, ready.y, ready.z, ready.night);
        frame = std::move(result->frame);
    }
    void open(Campaign snapshot, Preferences settings, bool fresh, const Profile &profile) {
        card.open(std::move(snapshot), settings, fresh);
        card.active = false;
        controls.open(*frame, card.game, settings);
        live.open(card.game, *frame, profile, settings.english, settings.sfx, controls.live);
        active = true;
        itemsChanged = false;
        elapsed = 0;
    }
    void suspend(bool paused) {
        suspended = paused;
        live.suspend(paused);
        if (voice)
            voice->suspend(paused);
    }
    void close() {
        tutorial.cancel();
        narrator.reset();
        voice.reset();
        live.close();
        if (loadCancelled)
            loadCancelled->store(true, std::memory_order_relaxed);
        worker.cancel();
        loadCancelled.reset();
        controls = WorldControls{};
        renderer.close();
        frame.reset();
        card = CampaignView{};
        active = false;
    }
    void event(const SDL_Event &ev, int w, int h) {
        controls.resize(w, h);
        if (card.active) {
            tutorial.cancel();
            card.event(ev, w, h);
            return;
        }
        tutorial.panel().resize(w, h, controls.playbackLeft());
        const bool tutorialVisible = showReading();
        std::optional<TutorialDismiss> request;
        if (tutorial.event(ev, w, h, tutorialVisible, request)) {
            controls.cancelPointer();
            if (request) {
                if (narrator)
                    narrator->manualAdvance(live.reading);
                live.requestTutorial(*request);
            }
            return;
        }
        controls.event(ev);
        if (controls.action == "hire" && narrator && live.reading.view() &&
            live.reading.view()->id == "basic.hiring")
            narrator->manualAdvance(live.reading);
        live.command(controls, card.game);
        if (std::exchange(controls.info, false)) {
            controls.cancelPointer();
            card.active = true;
        }
        if (controls.back)
            close();
    }
    void advance(float dt) {
        // Keep the latest full publication across skipped presents.
        itemsChanged |= live.advance(card.game, *frame, controls, card.active, dt);
        const auto &reading = live.reading.view();
        if (!narrator && reading && card.graphics.sfx > 0) {
            if (const auto *base = SDL_GetBasePath()) {
                voice = std::make_unique<TutorialVoice>(std::filesystem::u8path(base) / "tutorial");
                narrator = std::make_unique<TutorialNarrator>(*voice);
            }
        }
        if (narrator) {
            const bool hiring =
                reading && reading->id == "basic.hiring" && controls.live.hiring && !card.active;
            auto done =
                narrator->sync(live.reading, showReading() || hiring, !suspended, true, card.graphics.sfx);
            // Never skip pages the user has not had a chance to read.
            if (done && showReading() && tutorial.panel().pageCount() == 1) {
                if (auto d = live.reading.dismiss(true))
                    live.requestTutorial(*d);
            }
        }
        if (!showReading())
            tutorial.cancel();
        card.inPlay = controls.live.active;
    }
    bool prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, const WildMenu &menu, int w, int h, float dt) {
        controls.resize(w, h);
        if (!card.active)
            controls.update(dt);
        elapsed += dt;
        auto camera = controls.camera;
        if (!card.graphics.reduced && elapsed < 1.6f) {
            float t = 1 - elapsed / 1.6f;
            camera.pitch = std::min(1.5f, camera.pitch + .36f * t * t);
            camera.distance = std::min(65.f, camera.distance + 13 * t * t);
        }
        auto overlay = card.active ? std::vector<WorldEffect>{} : controls.preview();
        overlay.insert(overlay.end(), live.worldEffects().begin(), live.worldEffects().end());
        renderer.effects(overlay);
        tutorial.panel().resize(w, h, controls.playbackLeft());
        auto guide = tutorial.panel().guardian();
        renderer.tutorialPortrait(guide.x, guide.y, showReading() ? guide.w : 0.f,
                                  card.graphics.reduced ? 0.f : elapsed);
        if (!renderer.update(live.actors(), frame->night, itemsChanged ? &frame->items : nullptr))
            return false;
        itemsChanged = false;
        if (!renderer.prepare(cmd, camera, w, h, card.graphics.reduced ? 0.f : elapsed))
            return false;
        if (card.active)
            card.draw(ui, menu, w, h);
        else {
            controls.draw(ui, renderer.assetWarning(), showReading());
            if (showReading()) {
                tutorial.panel().draw(ui);
            }
        }
        return true;
    }
};
