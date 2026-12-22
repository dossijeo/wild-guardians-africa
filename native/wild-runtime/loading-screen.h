#pragma once
#include "campaign-loader.h"
#include "loading-garden.h"
#include "loading-renderer.h"
#include "loading-sound.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>

class LoadingScreen {
    CampaignLoader loader;
    LoadingGarden garden;
    LoadingRenderer renderer;
    LoadingSound sound;
    std::unique_ptr<PendingCampaign> draft;
    float elapsed = 0, lastPlant = 0, night = 0, readyTime = 0, transition = 0;
    int biome = 0;
    float gain = 1;
    bool reduced = false, presented = false, ready = false;
    static float nightLevel(const Campaign &state) {
        const double t = state.time;
        const double value = t >= 300        ? 1 - std::exp(-(t - 300) * 2.4)
                             : state.day > 1 ? std::exp(-t * 2.4)
                                             : 0;
        return value < .0001 ? 0.f : value > .9999 ? 1.f : float(value);
    }

  public:
    using Source = CampaignLoader::Source;
    Source source = Source::New;
    bool active = false;
    bool init(SDL_GPUDevice *gpu, SDL_GPUTextureFormat format) {
        if (renderer.init(gpu, format))
            return true;
        SDL_Log("Loading renderer: %s", renderer.error.c_str());
        return false;
    }
    void release() {
        cancel();
        stopAmbient();
        renderer.release();
    }
    void begin(const Profile &profile, Source kind, const Preferences &settings, const std::string &slot,
               const std::filesystem::path &path) {
        source = kind;
        reduced = settings.reduced;
        biome = settings.biome;
        gain = settings.sfx;
        elapsed = lastPlant = night = readyTime = transition = 0;
        presented = ready = false;
        garden.reset(settings.english, reduced);
        loader.request(profile, kind, biome, settings.culture, slot, path);
        active = true;
    }
    void suspend(bool paused) { sound.suspend(paused); }
    void stopAmbient() { sound.stop(); }
    void cancel() {
        if (!active)
            return;
        active = false;
        loader.cancel();
        draft.reset();
        sound.stop();
    }
    void event(const SDL_Event &ev, int width, int height) {
        if (width > 0 && height > 0)
            garden.resize(width, height);
        if (transition > 0 && ev.type != SDL_EVENT_KEY_DOWN)
            return;
        if (garden.event(ev)) {
            lastPlant = elapsed;
            sound.plant();
            SDL_Log("garden planted count=%zu", plantCount());
        }
        if (garden.cancelled)
            cancel();
    }
    void submitted() { presented = true; }
    size_t plantCount() const { return garden.frame().plants.size(); }
    const Campaign &snapshot() const { return draft->preview(); }
    float nightFactor() const { return night; }
    bool poll() {
        if (!draft) {
            draft = loader.poll();
            if (draft) {
                const auto &state = draft->preview();
                biome = state.biome;
                night = nightLevel(state);
                sound.start(night >= .5f, gain);
                return true;
            }
        }
        return false;
    }
    // Snapshot I/O and GPU admission gate growth. The progress animation shows
    // the garden coming to maturity, never a speculative world download.
    void prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, int width, int height, float dt, bool worldReady) {
        garden.resize(width, height);
        elapsed += dt;
        const bool available = draft && presented && worldReady;
        const float growthTime = reduced ? .35f : 4.f;
        const float target =
            draft && presented ? std::min(worldReady ? .99f : .82f, elapsed / growthTime) : 0.f;
        if (available && !ready && !garden.interacting() &&
            (garden.proceed || (elapsed >= (reduced ? 2.5f : 7.f) && elapsed - lastPlant >= 1.5f)))
            ready = true;
        garden.update(dt, target, ready);
        if (garden.mature()) {
            readyTime += dt;
            if (readyTime >= .45f)
                transition = std::min(1.f, transition + dt / (reduced ? .24f : 1.1f));
        }
        GardenFrame frame = garden.frame();
        frame.biome = biome;
        frame.night = night;
        frame.transition = transition;
        if (!renderer.prepare(cmd, frame, width, height))
            throw std::runtime_error(renderer.error);
        if (transition < .35f) {
            garden.draw(ui, night);
            if (transition > 0)
                ui.fade(1 - transition / .35f);
        }
    }
    void draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int w, int h, float opacity = 1.f) {
        renderer.draw(cmd, pass, w, h, opacity);
    }
    bool complete() const { return active && transition >= 1.f; }
    Campaign finish() {
        if (!complete() || !draft)
            throw std::logic_error("Incomplete loading");
        auto state = draft->finish();
        SDL_Log("garden complete plants=%zu", plantCount());
        draft.reset();
        active = false; // keep the ambient loop through the world transition
        return state;
    }
};
