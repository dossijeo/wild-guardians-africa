#pragma once
#include <cmath>
#include <optional>
#include <stdexcept>

// Presentation-only intent. No asset I/O, audio thread, or simulation changes.
struct GameplayMusicIntent {
    enum class Scene { day, night, attack };
    char pack = 'a';
    Scene scene = Scene::day;
    bool paused = false;
    float gain = 0;
    bool operator==(const GameplayMusicIntent &o) const noexcept {
        return pack == o.pack && scene == o.scene && paused == o.paused && gain == o.gain;
    }
};
class GameplayMusicProjection {
  public:
    struct Change {
        bool playing;
        GameplayMusicIntent intent;
    };
    // The caller handles fade, synchronized stems and the music on/off setting.
    // Repeat publications yield no command. A new instance belongs to one session.
    std::optional<Change> update(bool active, bool enabled, bool suspended, int day, double time, bool raid,
                                 float gain) {
        if (!active || !enabled) {
            if (!last_)
                return std::nullopt;
            last_.reset();
            return Change{false, {}};
        }
        if (day < 1 || !std::isfinite(time) || !std::isfinite(gain) || gain < 0 || gain > 1)
            throw std::invalid_argument("invalid music state");
        GameplayMusicIntent next{day % 2 ? 'a' : 'b',
                                 raid          ? GameplayMusicIntent::Scene::attack
                                 : time >= 300 ? GameplayMusicIntent::Scene::night
                                               : GameplayMusicIntent::Scene::day,
                                 suspended, gain};
        if (last_ && *last_ == next)
            return std::nullopt;
        last_ = next;
        return Change{true, next};
    }

  private:
    std::optional<GameplayMusicIntent> last_;
};
