#pragma once

namespace wild::guardian {
inline constexpr float gestureDuration=2.2f;
inline bool gestureVisible(double since) {
    // At the last timestamp a double difference can still be below 2.2
    // while the float animation cursor already points to the end.
    return since>=0 && since<gestureDuration && float(since)<gestureDuration;
}
} // namespace wild::guardian
