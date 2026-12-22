#pragma once
#include <SDL3/SDL.h>
#include <filesystem>
#include <functional>
#include <memory>
#include <string>
#include <vector>

class WaterSound {
  public:
    using Loader = std::function<bool(const std::filesystem::path &, SDL_AudioSpec &, std::vector<Uint8> &)>;
    struct Stats {
        size_t active = 0, canStarted = 0, soilStarted = 0, discarded = 0, cacheBytes = 0, voices = 0;
    };
    explicit WaterSound(Loader loader = {});
    ~WaterSound();
    WaterSound(const WaterSound &) = delete;
    WaterSound &operator=(const WaterSound &) = delete;
    void open(float gain);
    bool play(const std::string &kind, const std::string &workerId, const std::string &taskId,
              const std::string &targetId);
    void suspend(bool paused);
    void shutdown();
    Stats stats() const;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
