#include "scene.h"
#include <stdexcept>
#include <utility>

namespace wild::engine {
std::unique_ptr<Scene> Scene::open(Campaign campaign, const std::atomic_bool &cancelled) {
    auto result = std::make_unique<Scene>();
    result->game = std::move(campaign);
    if (cancelled.load()) return {};
    result->world = generateWorld(result->game);
    if (cancelled.load()) return {};
    if (result->world.chunks.empty()) throw std::runtime_error("Empty campaign world");
    populateWorld(result->world, result->game);
    return result;
}
} // namespace wild::engine
