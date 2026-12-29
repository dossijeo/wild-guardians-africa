#pragma once
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <string_view>

namespace wild::render {
// One exposure for a chain of spells, timed in real seconds. Use the confirmed
// gesture timestamp only for deduplication, including at five times speed.
class SpellOverlay {
    using Mix = std::array<double, 3>;
    static constexpr std::array<const char *, 3> art{"juice-growth", "juice-multiply", "juice-shield"};
    static constexpr double duration = 5., rise = 1.1, fall = 1.75, blend = 1.1;
    int pending_ = -1, active_ = -1;
    Mix from_{};
    bool initialized_ = false, confirmed_ = false;
    double lastCast_ = -1, deadline_ = 0, start_ = 0, end_ = 0, transition_ = 0;
    double level_ = 0;
    static double clockSeconds() {
        return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
    }
    static double smooth(double u) {
        u = std::clamp(u, 0., 1.);
        return u*u*(3-2*u);
    }
    double opacity(double now) const {
        return (level_ + (1-level_)*smooth((now-start_)/rise)) * smooth((end_-now)/fall);
    }
    Mix weights(double now) const {
        const double t = smooth((now-transition_)/blend);
        Mix result = from_;
        for (auto &v : result) v *= 1-t;
        result[active_] += t;
        return result;
    }
  public:
    void observe(std::string_view kind, double at, double now = -1) {
        // A checkpoint can carry an activeGesture. Resume its world animation,
        // but never send a second notification for the first session snapshot.
        if (confirmed_) return;
        if (!initialized_) {
            initialized_ = true;
            lastCast_ = at;
            return;
        }
        if (at <= lastCast_) return;
        lastCast_ = at;
        queue(kind,now < 0 ? clockSeconds() : now);
    }
    // A native command may arrive at the same simulated instant as the previous
    // order, or its scene may be superseded before the next presentation. Once
    // these exact confirmations arrive, ignore sampled gestures for this world.
    void confirm(std::string_view kind, double now) {
        confirmed_ = true;
        queue(kind,now);
    }
    bool animating() const { return active_ >= 0; }
    void interrupt() { pending_ = active_ = -1; }
  private:
    void queue(std::string_view kind, double now) {
        const int sprite = kind == "growth" ? 0 : kind == "multiply" ? 1 : kind == "shield" ? 2 : -1;
        if (sprite < 0) return;
        pending_ = sprite; // Coalesce updates arriving before the same presentation.
        deadline_ = now + 5;
    }
  public:
    template<class UI>
    void draw(UI &ui, int width, int height, bool blocked, double now = clockSeconds()) {
        if (now > deadline_) pending_ = -1;
        if (blocked || now >= end_) active_ = -1;
        if (blocked) return;
        if (pending_ >= 0) {
            if (active_ < 0) {
                from_ = {};
                from_[pending_] = 1;
                transition_ = start_ = now;
                level_ = 0;
            } else {
                if (now > end_-fall) {
                    // Reverse a fade already in progress without jumping to full opacity.
                    level_ = opacity(now);
                    start_ = now;
                }
                if (active_ != pending_) {
                    from_ = weights(now);
                    transition_ = now;
                }
            }
            end_ = now + duration;
            active_ = pending_;
            pending_ = -1;
        }
        if (active_ < 0) return;
        const auto mix = weights(now);
        const double gain = 255*opacity(now);
        for (int i=0; i<3; ++i) {
            const auto alpha = static_cast<std::uint32_t>(std::lround(gain*mix[i]));
            if (alpha) ui.sprite(art[i], 0, 0, width, height, 0xffffff00u | alpha);
        }
    }
};
} // namespace wild::render
