#pragma once
#include <cstdint>
#include <filesystem>
#include <memory>
#include <string>

// Main-thread API; SDL audio is owned/initialized by the host.
class TutorialVoice {
  public:
    enum class Status { idle, loading, playing, ended, unavailable };
    struct Observation {
        Status status;
        std::uint64_t generation;
        std::string error;
        std::string voiceId, language;
        double playedSeconds = 0; // Active playback estimate, not hardware position.
    };
    explicit TutorialVoice(std::filesystem::path tutorialDirectory);
    ~TutorialVoice();
    TutorialVoice(const TutorialVoice &) = delete;
    TutorialVoice &operator=(const TutorialVoice &) = delete;
    void start(const std::string &id, const std::string &variant, const std::string &language,
               std::uint64_t generation);
    void interrupt();
    void volume(float gain);
    void suspend(bool paused);
    Observation poll();

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
