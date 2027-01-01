#pragma once
#include "android-campaign.h"
#include "../background-job.h"
#include "../garden-playback.h"
#include "../loading-renderer.h"
#include "../loading-sound.h"
#include "../ui-space.h"

namespace wild::engine {
// The movie and package delivery stay in Java. Only the interactive part
// borrows the campaign atlas and the SDL swapchain.
class AndroidGarden : private GardenPlayback {
    using Renderer = std::unique_ptr<LoadingRenderer>;
    BackgroundJob<Renderer> worker;
    Renderer renderer;
    LoadingSound sound;
    bool waiting = false;

    void cancelTouch() {
        SDL_Event lost{};
        lost.type = SDL_EVENT_WINDOW_FOCUS_LOST;
        garden.event(lost);
    }

  public:
    void begin(SDL_GPUDevice *device, SDL_GPUTextureFormat format, const Campaign &snapshot, const WildMenu &menu) {
        resetGarden(menu.english, menu.reduced, true, snapshot.day, snapshot.time);
        sound.warm();
        // The worker never owns the session, a JNI ref or a swapchain image.
        // Cancelling a selection discards even a late result without a join.
        worker.start(std::packaged_task<Renderer()>([device, format] {
            auto result = std::make_unique<LoadingRenderer>();
            if (!result->init(device, format)) throw std::runtime_error(result->error);
            return result;
        }));
        waiting = true;
    }
    bool loaded(bool worldReady) {
        ready = worldReady;
        if (waiting) {
            try {
                renderer = worker.poll();
                if (!renderer) return false;
            } catch (const std::exception &error) {
                // Keep the Android progress panel until the world can replace it.
                SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Wild garden unavailable: %s", error.what());
            }
            waiting = false;
        }
        return true;
    }
    bool visible() const { return renderer && transition < 1.f; }
    bool submitted(float gain) {
        if (presented || !visible()) return false;
        presented = true;
        sound.start(night >= .5f, gain);
        SDL_Log("Wild garden visible");
        return true;
    }
    bool event(const SDL_Event &e) {
        if (!presented || transition > 0) return false;
        if (e.type == SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED) cancelTouch();
        if (garden.event(space.input(e))) {
            lastPlant = elapsed;
            sound.plant();
            SDL_Log("Wild garden planted count=%zu", garden.frame().plants.size());
        }
        return garden.cancelled;
    }
    void suspend(bool paused) {
        if (paused) cancelTouch();
        sound.suspend(paused);
    }
    void prepare(SDL_GPUCommandBuffer *cmd, AndroidCampaign &world, const WildMenu &menu, int w, int h, float dt) {
        sound.poll();
        const auto frame = advance(w, h, dt, menu.reduced, menu.biome, true);
        if (!renderer->prepare(cmd, frame, w, h)) throw std::runtime_error(renderer->error);
        world.ui.begin();
        if (transition < .35f) {
            garden.draw(world.ui, night);
            if (transition > 0) world.ui.fade(1 - transition / .35f);
            space.apply(world.ui);
        }
        if (!world.overlay.prepare(cmd, world.ui.vertices)) throw std::runtime_error(SDL_GetError());
    }
    void draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int w, int h, float opacity = 1.f) {
        if (renderer && opacity > 0) renderer->draw(cmd, pass, w, h, opacity);
    }
    bool covered() const { return !presented; }
    void stopSound() { sound.stop(); }
    void endReveal() { renderer.reset(); }
    void clear() {
        if (waiting) worker.cancel();
        waiting = presented = false;
        sound.stop();
        renderer.reset();
    }
    void shutdown() {
        clear();
        worker.shutdown();
    }
};
} // namespace wild::engine
