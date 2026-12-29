#pragma once
#include "../world-camera-obstacles.h"
#include "../world-placement.h"
#include "../world-prop-instances.h"
#include <array>
#include <vector>

namespace wild::webgpu {
// The web loader discards biome instances after upload. Retain only the
// solid slots, without borrowing pointers into the staging page.
struct CameraSolids {
    struct Prop {
        float x, y, z, scale, yaw;
        int slot;
    };
    struct Chunk { std::vector<Prop> props; };
    CameraObstacles catalog;
    std::array<Chunk, 1> rocks;

    template<class Mesh>
    void page(unsigned biome, unsigned first, const std::vector<Mesh> &meshes, const render::BiomeProps &rows) {
        for (size_t i = 0; i < meshes.size(); ++i) {
            const int slot = int(first + i);
            if (!CameraObstacles::solid(slot, biome)) continue;
            const auto &m = meshes[i];
            catalog.add("prop:" + std::to_string(slot), m.vertices, m.vertexCount, 32, biome);
            for (const auto &v : rows.slot(slot))
                rocks[0].props.push_back({v.x, v.y, v.z, v.scale, v.yaw, slot});
        }
    }

    template<class Camera>
    void present(Camera &camera, unsigned biome, const std::vector<WorldItem> &items,
                 int width, int height) const {
        struct View {
            const CameraObstacles &cameraObstacles;
            const std::array<Chunk, 1> &chunks;
            const std::vector<WorldItem> &items;
            unsigned biome;
        };
        clearCameraEye(camera, View{catalog, rocks, items, biome}, width, height);
    }
};
} // namespace wild::webgpu
