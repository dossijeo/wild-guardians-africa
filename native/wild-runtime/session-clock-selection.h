#pragma once
#include <string_view>

// Current selection only. This does not certify an authority or enable a
// production clock. The diagnostic build retains its existing forced mode.
struct SessionClockSelection {
    bool threaded = false;
    bool timed = false;
};
inline SessionClockSelection selectValidationClock(bool privateProfile, bool clockTest, const char *paused,
                                                   const char *clock) {
    const auto enabled = [](const char *v) { return v && std::string_view(v) == "1"; };
    if (privateProfile)
        return {true, true};
    if (!enabled(paused))
        return {};
    return {true, clockTest && enabled(clock)};
}
