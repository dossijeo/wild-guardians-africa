#pragma once
#include <memory>
#include <string>

// Main-thread owner; audio subsystem is initialized by the host.
class DefenseSound {
  public:
    DefenseSound();
    ~DefenseSound();
    DefenseSound(const DefenseSound &) = delete;
    DefenseSound &operator=(const DefenseSound &) = delete;
    void open(float gain);
    // True once SDL has accepted this clip for playback.
    bool play(const std::string &cue);
    void suspend(bool paused);
    void close();

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
