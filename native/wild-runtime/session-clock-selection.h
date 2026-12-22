#pragma once
#include <string_view>

// Production requests are compiled separately from diagnostic witnesses.
struct SessionClockSelection {
    bool threaded = false;
    bool timed = false;
};
inline SessionClockSelection selectValidationClock(bool privateProfile, bool clockTest, const char *paused,
                                                   const char *clock, bool productionClock = false,
                                                   const char *request = nullptr) {
    const auto enabled = [](const char *v) { return v && std::string_view(v) == "1"; };
    if (privateProfile)
        return {true, true};
    if (productionClock && enabled(request))
        return {true, true};
    if (!enabled(paused))
        return {};
    return {true, clockTest && enabled(clock)};
}
