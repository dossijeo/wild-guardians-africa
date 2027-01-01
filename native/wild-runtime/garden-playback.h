#pragma once
#include "loading-garden.h"
#include "ui-space.h"

namespace wild::engine {
inline float gardenNight(int day, double t) {
    return float(t >= 300 ? 1 - std::exp(-(t - 300) * 2.4) : day > 1 ? std::exp(-t * 2.4) : 0);
}

// Interaction, maturation and reveal for a world loaded in the background.
struct GardenPlayback {
    LoadingGarden garden;
    UiSpace space;
    float elapsed = 0, lastPlant = 0, transition = 0, night = 0, matureTime = 0;
    bool presented = false, ready = false, finishing = false;
    void resetGarden(bool english, bool reduced, bool touch, int day, double time) {
        elapsed = lastPlant = transition = matureTime = 0;
        presented = ready = finishing = false;
        night = gardenNight(day, time);
        garden.reset(english, reduced, touch);
    }
    bool interact(const SDL_Event &event) {
        if (!garden.event(event)) return false;
        lastPlant = elapsed;
        return true;
    }
    struct Timing {
        float minimum, afterPlant, hold, fade;
    };
    GardenFrame advance(int w, int h, float dt, bool reduced, int biome, bool touch, float completed = -1.f) {
        // Use the short side for touch sizing in both orientations. Finger
        // coordinates are normalized, mouse coordinates use the same canvas as the UI.
        space.resize(std::max(w, h), std::min(w, h), touch);
        if (h > w) std::swap(space.width, space.height);
        garden.resize(space.width, space.height);
        if (presented) elapsed += dt;
        // Android still reports only readiness. The browser also reports completed loading stages.
        const float target = ready ? .99f : completed < 0 ? std::min(.82f, .15f + elapsed * .25f)
                                                           : std::min(.98f, completed);
        if (!presented && completed >= 0) garden.initialProgress(target);
        return animate(dt, biome, target, {1.6f, 1.f, 0.f, reduced ? .12f : .45f});
    }
    // Windows loads a disk snapshot before it can stage the world. Its UI
    // events have already been mapped to logical pixels by the desktop host.
    GardenFrame desktop(int w, int h, float dt, bool reduced, int biome, bool snapshot, bool worldReady) {
        garden.resize(w, h);
        elapsed += dt;
        ready = snapshot && presented && worldReady;
        const float target = snapshot && presented ?
            std::min(worldReady ? .99f : .82f, elapsed / (reduced ? .35f : 4.f)) : 0.f;
        return animate(dt, biome, target, {reduced ? 2.5f : 7.f, 1.5f, .45f, reduced ? .24f : 1.1f});
    }

  private:
    GardenFrame animate(float dt, int biome, float target, Timing timing) {
        if (ready && !garden.interacting() &&
            (garden.proceed || (elapsed >= timing.minimum && elapsed - lastPlant >= timing.afterPlant)))
            finishing = true;
        garden.update(dt, target, finishing);
        if (garden.mature()) {
            matureTime += dt;
            if (matureTime >= timing.hold)
                transition = std::min(1.f, transition + dt / timing.fade);
        }
        auto frame = garden.frame();
        frame.biome = biome;
        frame.night = night;
        frame.transition = transition;
        return frame;
    }
};
} // namespace wild::engine
