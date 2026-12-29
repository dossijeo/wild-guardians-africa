#include "scene.h"
#include <cmath>
#include <cstdio>
#include <set>
#include <stdexcept>

int main() {
    try {
        using wild::engine::Scene;
        std::atomic_bool cancelled{true};
        if (Scene::open(Profile::previewSite(0, 0), cancelled)) return 1;
        cancelled.store(false);
        for (int biome = 0; biome < 6; ++biome) {
            for (int culture = 0; culture < 5; ++culture) {
                auto scene = Scene::open(Profile::previewSite(biome, culture), cancelled);
                const auto &world = scene->world;
                std::set<std::pair<int, int>> chunks;
                if (world.biome != biome || world.culture != culture || world.items.empty() ||
                    !std::isfinite(world.heightAt(world.x, world.z))) return 2;
                for (const auto &chunk : world.chunks) {
                    if (!chunks.emplace(chunk.cx, chunk.cz).second ||
                        chunk.heights.size() != 49 * 49 || chunk.colors.size() != 49 * 49 * 3 ||
                        chunk.mask.size() != 35 * 35 * 4 || chunk.water.size() % 9) return 3;
                }
                std::printf("site %d/%d chunks=%zu items=%zu\n", biome, culture, chunks.size(), world.items.size());
            }
        }
        try {
            Profile::previewSite(6, 0);
            return 4;
        } catch (const std::runtime_error &) {}
        return 0;
    } catch (const std::exception &error) {
        std::fprintf(stderr, "%s\n", error.what());
        return 5;
    }
}
