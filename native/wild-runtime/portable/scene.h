#pragma once
#include "../world-frame.h"
#include <atomic>
#include <memory>

namespace wild::engine {
// Built on a worker and held at a stable address while camera controls refer
// to the frame. The engine is independent of windowing and presentation.
struct Scene {
    Campaign game;
    WorldFrame world;
    static std::unique_ptr<Scene> open(Campaign campaign, const std::atomic_bool &cancelled);
};
} // namespace wild::engine
