#pragma once
#include <SDL3/SDL.h>
#include <filesystem>
#include <functional>
#include <memory>
#include <string>
#include <vector>
class DefenseSound {
  public:
    using Loader = std::function<bool(const std::filesystem::path &, SDL_AudioSpec &, std::vector<Uint8> &)>;
    struct Stats {
        size_t queued = 0, cacheBytes = 0, played = 0, expired = 0;
        std::vector<std::string> recent;
    };
    explicit DefenseSound(Loader loader = {});
    ~DefenseSound();
    DefenseSound(const DefenseSound &) = delete;
    DefenseSound &operator=(const DefenseSound &) = delete;
    void open(float gain);
    // True means admitted to the bounded queue, not yet played. pump() completes playback.
    bool play(const std::string &cue);
    void pump();
    void suspend(bool paused);
    void close();
    // Final join; call before SDL_Quit after presentation is shutting down.
    void shutdown();
    Stats stats() const;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
