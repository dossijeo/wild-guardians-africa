#pragma once

#include <algorithm>
#include <cmath>
#include <string>

// Subpages of one section share a single camera journey.
inline std::string journeyDoor(const std::string &screen) {
    if (screen == "biome" || screen == "culture" || screen == "preview")
        return "new";
    if (screen == "library" || screen == "library-biome" || screen == "library-culture" ||
        screen == "cinema" || screen == "credits")
        return "library";
    if (screen == "delete")
        return "continue";
    if (screen == "light")
        return "options";
    if (screen == "continue" || screen == "options" || screen == "exit")
        return screen;
    return ""; // home and help
}

struct WildTrip {
    float progress = 0, arc = 0, sway = 0, opacity = 1;
    bool moving = false, departing = false;
    std::string door;
};

// Reversible 1.7-second presentation clock. Navigation remains immediate.
class WildJourney {
  public:
    void go(const std::string& door, double now, bool reduced) {
        const double next = door.empty() ? 0.0 : 1.0;
        if (next != target_) {
            from_ = position(now);
            start_ = now;
            target_ = next;
            if (!door.empty()) door_ = door;
        }
        if (reduced) from_ = target_;
    }

    WildTrip sample(double now) const {
        const double t = position(now);
        const bool home = t < .5;
        WildTrip trip;
        trip.door = door_;
        trip.progress = float(smooth((t - .075) / .85));
        trip.arc = std::sin(trip.progress * 3.14159265358979323846f);
        const float side = door_ == "options" || door_ == "exit" ? -1.f : 1.f;
        trip.sway = side * trip.arc * (1 - 2 * trip.progress) * 2.1f;
        trip.moving = t != target_;
        trip.departing = home == (target_ != 0);
        trip.opacity = float(home ? 1 - smooth(t / .12) : smooth((t - .78) / .22));
        return trip;
    }

    void finish() { from_ = target_; }

  private:
    std::string door_;
    double target_ = 0, from_ = 0, start_ = 0;
    static double smooth(double value) {
        const double t = std::clamp(value, 0.0, 1.0);
        return t * t * (3 - 2 * t);
    }
    double position(double now) const {
        const double step = std::max(0.0, now - start_) / 1.7;
        return target_ ? std::min(1.0, from_ + step) : std::max(0.0, from_ - step);
    }
};
