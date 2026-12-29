#pragma once
#include "campaign-loader.h"
#include "opening-player.h"
#include "loading-garden.h"
#include "loading-renderer.h"
#include "loading-sound.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>

class LoadingScreen {
    CampaignLoader loader;
    SDL_GPUDevice *device = nullptr;
    SDL_GPUTextureFormat targetFormat{};
    std::unique_ptr<OpeningPlayer> movie;
    bool fromMovie = false;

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
        device = gpu;
        targetFormat = format;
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
               const std::filesystem::path &path, bool playOpening = true) {
        source = kind;
        reduced = settings.reduced;
        biome = settings.biome;
        gain = settings.sfx;
        elapsed = lastPlant = night = readyTime = transition = 0;
        presented = ready = false;
        garden.reset(settings.english, reduced);
        sound.warm();
        loader.request(profile, kind, biome, settings.culture, slot, path);
        active = true;
        fromMovie = false;
        if (playOpening && (kind == Source::New || kind == Source::Village)) {
            try {
                auto player = std::make_unique<OpeningPlayer>();
                if (player->open(device, targetFormat, settings))
                    movie = std::move(player);
                else
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Opening unavailable, using garden: %s",
                                SDL_GetError());
            } catch (const std::exception &e) {
                SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Opening unavailable: %s", e.what());
            }
        }
    }
    const OpeningPlayer *opening() const { return movie.get(); }
    bool movieReveal() const { return fromMovie; }
    void suspend(bool paused) {
        sound.suspend(paused);
        if (movie)
            movie->suspend(paused);
    }
    void stopAmbient() { sound.stop(); }
    void cancel() {
        draft.reset();
        if (!active)
            return;
        active = false;
        movie.reset();
        loader.cancel();
        sound.stop();
    }
    void event(const SDL_Event &ev, int width, int height) {
        if (movie) {
            movie->event(ev, width, height);
            return;
        }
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
                if (!movie)
                    sound.start(night >= .5f, gain);
                return true;
            }
        }
        return false;
    }
    // Snapshot I/O and GPU admission gate growth. The progress animation shows
    // the garden coming to maturity, never a speculative world download.
    void prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, int width, int height, float dt, bool worldReady) {
        if (movie) {
            const auto result = movie->prepare(cmd, ui, width, height, draft && worldReady && presented);
            if (result == OpeningPlayer::Result::playing)
                return;
            if (result == OpeningPlayer::Result::finished) {
                fromMovie = true;
                transition = 1;
                return;
            }
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,
                        "Opening decode or upload failed. Using the interactive garden.");
            movie.reset();
            if (draft)
                sound.start(night >= .5f, gain);
        }
        sound.poll();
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
        if (movie)
            movie->draw(cmd, pass, w, h);
        else if (!fromMovie)
            renderer.draw(cmd, pass, w, h, opacity);
    }
    bool complete() const { return active && transition >= 1.f; }
    void acceptSession() {
        if (draft) {
            draft->publish();
            draft.reset();
        }
    }
    Campaign finish() {
        if (!complete() || !draft)
            throw std::logic_error("Incomplete loading");
        // A ready landscape does not imply a successful start. Publish a new
        // or imported slot only when the session has accepted its snapshot.
        auto state = draft->take();
        if (!draft->staged()) draft.reset();
        if (movie) {
            SDL_Log("Opening complete time=%.3f", movie->time());
            movie.reset();
        } else
            SDL_Log("garden complete plants=%zu", plantCount());
        active = false; // keep the ambient loop through the world transition
        return state;
    }
};
