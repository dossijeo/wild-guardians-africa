#pragma once
#include "campaign-loader.h"
#include "campaign-view.h"
#include "world-controls.h"
#include "world-renderer.h"
#include "live-world.h"
#include <stdexcept>

class WorldView {
    BackgroundJob<std::unique_ptr<WorldFrame>> worker;
    std::unique_ptr<WorldFrame> frame;
    WorldControls controls;
    LiveWorld live;
    CampaignView card;
    float elapsed = 0;
    bool itemsChanged = false;

  public:
    WorldRenderer renderer;
    bool active = false;
    bool fresh() const { return card.fresh; }
    bool ready() const { return bool(frame); }
    void begin(const Campaign &snapshot, float night) {
        worker.start(std::packaged_task<std::unique_ptr<WorldFrame>()>([game = snapshot, night] {
            auto result = std::make_unique<WorldFrame>(generateWorld(game));
            populateWorld(*result, game);
            result->night = night;
            return result;
        }));
    }
    // Called outside the swapchain pass. Admission precedes publication of a new slot.
    void poll() {
        auto result = worker.poll();
        if (!result)
            return;
        if (!renderer.load(*result))
            throw std::runtime_error(renderer.error);
        SDL_Log("world biome=%d chunks=%zu items=%zu focus=(%.2f,%.2f,%.2f) night=%.2f", result->biome,
                result->chunks.size(), result->items.size(), result->x, result->y, result->z, result->night);
        frame = std::move(result);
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
    void suspend(bool paused) { live.suspend(paused); }
    void close() {
        live.close();
        worker.cancel();
        controls = WorldControls{};
        renderer.close();
        frame.reset();
        card = CampaignView{};
        active = false;
    }
    void event(const SDL_Event &ev, int w, int h) {
        controls.resize(w, h);
        if (card.active) {
            card.event(ev, w, h);
            return;
        }
        controls.event(ev);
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
        if (!renderer.update(live.actors(), frame->night, itemsChanged ? &frame->items : nullptr))
            return false;
        itemsChanged = false;
        if (!renderer.prepare(cmd, camera, w, h, card.graphics.reduced ? 0.f : elapsed))
            return false;
        if (card.active)
            card.draw(ui, menu, w, h);
        else
            controls.draw(ui, renderer.assetWarning());
        return true;
    }
};
