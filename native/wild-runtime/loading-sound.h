#pragma once
#include <memory>

// Standalone loading-audio owner. media.init() initializes SDL audio first.
// Calls are made from the main thread; its ambience callback runs on SDL audio.
class LoadingSound {
  public:
    LoadingSound();
    ~LoadingSound();
    LoadingSound(const LoadingSound &) = delete;
    LoadingSound &operator=(const LoadingSound &) = delete;
    void warm();
    void poll();
    void start(bool night, float gain);
    void plant();
    void suspend(bool paused);
    void stop();

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
