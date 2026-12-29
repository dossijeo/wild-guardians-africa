#pragma once

namespace wild::guardian {
inline constexpr float gestureDuration=2.2f;
inline constexpr float ritualDuration=2.8f, ritualPulse=2.05f;
inline bool gestureVisible(double since, bool ritual=false) {
    // At the last timestamp a double difference can still be below 2.2
    // while the float animation cursor already points to the end.
    const float end=ritual?ritualDuration:gestureDuration;
    return since>=0 && since<end && float(since)<end;
}
} // namespace wild::guardian
