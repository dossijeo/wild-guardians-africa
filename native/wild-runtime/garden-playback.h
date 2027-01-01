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
    float elapsed = 0, lastPlant = 0, transition = 0, night = 0;
    bool presented = false, ready = false, finishing = false;
    void resetGarden(bool english, bool reduced, bool touch, int day, double time) {
        elapsed = lastPlant = transition = 0;
        presented = ready = finishing = false;
        night = gardenNight(day, time);
        garden.reset(english, reduced, touch);
    }
    GardenFrame advance(int w, int h, float dt, bool reduced, int biome, bool touch) {
        // Use the short side for touch sizing in both orientations. Finger
        // coordinates are normalized, mouse coordinates use the same canvas as the UI.
        space.resize(std::max(w, h), std::min(w, h), touch);
        if (h > w) std::swap(space.width, space.height);
        garden.resize(space.width, space.height);
        if (presented) elapsed += dt;
        // Count only visible time. A slow load already gives the player time
        // to sow, so it needs no further delay when the world becomes ready.
        if (ready && !garden.interacting() &&
            (garden.proceed || (elapsed >= 1.6f && elapsed - lastPlant >= 1.f)))
            finishing = true;
        garden.update(dt, ready ? .99f : std::min(.82f, .15f + elapsed * .25f), finishing);
        if (garden.mature())
            transition = std::min(1.f, transition + dt / (reduced ? .12f : .45f));
        auto frame = garden.frame();
        frame.biome = biome;
        frame.night = night;
        frame.transition = transition;
        return frame;
    }
};
} // namespace wild::engine
