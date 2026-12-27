#pragma once
#include "hierarchy.h"
#include <SDL3/SDL_gpu.h>

namespace wild::geometry {
// Column-major world-to-clip, SDL depth range [0,1].
struct View {
    float planes[6][4], eyeScale[4];
    static View perspective(const float *matrix, float x, float y, float z, float focalPixels, float tolerance);
    // Conservative host-side rejection of entire sets before staging instances.
    bool intersects(const Sphere &s) const {
        for (const auto &p : planes)
            if (p[0]*s.x + p[1]*s.y + p[2]*s.z + p[3] < -s.radius)
                return false;
        return true;
    }
};

// Instance stream layout in bytes: xyz translation and uniform scale, then
// yaw in radians, application data, positive local X stretch, application data.
// Non-instanced meshes use an empty instance range and world-space positions.
struct Batch {
    Range clusters, instances;
    float displacement = 0;
    Range draws{};
    uint32_t firstOutput = 0;
};

class Selection {
    SDL_GPUDevice *device = nullptr;
    SDL_GPUComputePipeline *pipeline = nullptr;
    SDL_GPUBuffer *commands = nullptr, *output = nullptr;
    uint32_t commandBytes = 0, outputBytes = 0;

  public:
    Selection() = default;
    Selection(const Selection &) = delete;
    Selection &operator=(const Selection &) = delete;
    ~Selection() { release(); }
    // The host chooses a native artifact compiled from geometry.hlsl.
    bool init(SDL_GPUDevice *, SDL_GPUShaderFormat, const Uint8 *code, size_t size, const char *entry);
    void clear();
    void release();
    bool record(SDL_GPUCommandBuffer *, const View &, SDL_GPUBuffer *meshlets, SDL_GPUBuffer *instances,
                std::vector<Batch> &, uint64_t scratchBudget);
    // One uint32 per surviving instance, consumed as a per-instance vertex attribute.
    SDL_GPUBuffer *instanceIndices() const { return output; }
    SDL_GPUBuffer *indirectBuffer() const { return commands; }
    void draw(SDL_GPURenderPass *, const Batch &) const;
};
} // namespace wild::geometry
