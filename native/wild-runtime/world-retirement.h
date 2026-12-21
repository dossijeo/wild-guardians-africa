#pragma once
#include <chrono>
#include <future>

// Poll only: never waits for the actor job or consumes its result.
inline bool worldActorRetired(std::future<void> &job) {
    return !job.valid() || job.wait_for(std::chrono::seconds(0)) == std::future_status::ready;
}
