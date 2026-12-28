#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <stdexcept>

namespace wild::simulation {
// Relative time is sufficient to move an action to a new simulation clock.
// A timer that has expired never delivers another completion.
struct Remaining {
    using Tick=std::int64_t;
    Tick micros;
    explicit Remaining(Tick value=0):micros(value) {
        if (value<0) throw std::invalid_argument("Negative action lifetime");
    }
    bool pending() const { return micros>0; }
    Tick limit(Tick budget) const { return pending()?std::min(budget,micros):budget; }
    bool advance(Tick elapsed) {
        if (elapsed<0) throw std::invalid_argument("Negative simulation interval");
        if (!pending()) return false;
        micros-=std::min(elapsed,micros);
        return !pending();
    }
};

// The simulation decides when an entity stops accepting damage and when
// its footprint is released. Collision, presentation and rewards observe
// these transitions, but none owns a second countdown.
struct Durability {
    using Tick=Remaining::Tick;
    enum class Phase { active, failing, destroyed };
    double health,maximum;
    Phase phase;
    Remaining transition;

    void validate(Tick duration) const {
        if (!std::isfinite(maximum) || !(maximum>0 && health>=0 && health<=maximum) ||
            duration<0 || transition.micros>duration ||
            (phase==Phase::failing)!=transition.pending() ||
            (phase==Phase::active && health<=0) || (phase==Phase::destroyed && health!=0))
            throw std::invalid_argument("Invalid entity lifetime");
    }
    bool damage(double amount,double threshold,Tick duration) {
        if (phase!=Phase::active) return false;
        if (!std::isfinite(amount) || amount<0 || !(threshold>=0 && threshold<maximum) || duration<0)
            throw std::invalid_argument("Invalid damage");
        health=std::max(0.,health-amount);
        if (health>threshold) return false;
        transition=Remaining(duration);
        phase=duration?Phase::failing:Phase::destroyed;
        if (!duration) health=0;
        return true;
    }
    bool advance(Tick elapsed) {
        if (!transition.advance(elapsed)) return false;
        phase=Phase::destroyed;
        health=0;
        return true;
    }
    void restore() {
        if (phase==Phase::failing) throw std::logic_error("Entity transition in progress");
        health=maximum;
        phase=Phase::active;
    }
};
} // namespace wild::simulation
