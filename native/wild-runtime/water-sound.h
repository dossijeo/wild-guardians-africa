#pragma once
#include <SDL3/SDL.h>
#include <filesystem>
#include <cmath>
#include <functional>
#include <memory>
#include <string>
#include <vector>

class WaterSound {
  public:
    using Loader = std::function<bool(const std::filesystem::path &, SDL_AudioSpec &, std::vector<Uint8> &)>;
    struct Stats {
        size_t active = 0, canStarted = 0, soilStarted = 0, discarded = 0, cacheBytes = 0, voices = 0;
        float lastCanGain = -1, lastSoilGain = -1;
        size_t sowStarted = 0, seedsStarted = 0;
        float lastSowGain = -1, lastSeedsGain = -1;
        size_t harvestStarted = 0, pullStarted = 0, pickupStarted = 0;
        float lastHarvestGain = -1, lastPullGain = -1, lastPickupGain = -1;
    };
    explicit WaterSound(Loader loader = {});
    ~WaterSound();
    WaterSound(const WaterSound &) = delete;
    WaterSound &operator=(const WaterSound &) = delete;
    // Same XZ listener model as Web: controls.target, not camera eye.
    static float attenuation(double x, double z, double listenerX, double listenerZ) {
        if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(listenerX) || !std::isfinite(listenerZ))
            return 0.f;
        const double d = std::hypot(x - listenerX, z - listenerZ) / 24.;
        return float(1. / (1. + d * d));
    }
    void open(float gain);
    bool play(const std::string &kind, const std::string &workerId, const std::string &taskId,
              const std::string &targetId, float attenuation = 1.f);
    void suspend(bool paused);
    void shutdown();
    Stats stats() const;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
