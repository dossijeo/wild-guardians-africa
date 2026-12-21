#pragma once
#include <array>
#include <filesystem>
#include <memory>

struct WorldAmbientState {
    double time = 0;
    bool paused = false, finished = false;
    // Distance to the shore in world units. Zero inside, negative if unavailable.
    float shore = -1;
};
class WorldAmbient {
  public:
    WorldAmbient();
    ~WorldAmbient();
    WorldAmbient(const WorldAmbient &) = delete;
    WorldAmbient &operator=(const WorldAmbient &) = delete;
    // Prepare on the reader lane. Playback starts suspended.
    void open(int biome, const std::filesystem::path &root);
    void update(const WorldAmbientState &state, float elapsedSeconds, float gain);
    void suspend(bool paused);
    void close();
    std::array<float, 6> levels() const;
    unsigned activeLayers() const;
    bool suppliedSignal() const;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
