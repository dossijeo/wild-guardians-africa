#include "selection.h"
#include <algorithm>
#include <cmath>

namespace wild::geometry {
namespace {
constexpr uint32_t commandSize = sizeof(SDL_GPUIndexedIndirectDrawCommand);
static_assert(commandSize == 20);
struct Uniforms {
    View view;
    Range clusters, instances;
    uint32_t draw, output, tiles;
    float displacement;
};
static_assert(sizeof(Uniforms) == 144);
uint32_t tiles(uint32_t count) { return count ? 1 + (count - 1) / 256 : 1; }
} // namespace

View View::perspective(const float *m, float x, float y, float z, float focal, float tolerance) {
    View out{{}, {x, y, z, focal / tolerance}};
    for (int i = 0; i < 6; ++i) {
        auto &p = out.planes[i];
        for (int j = 0; j < 4; ++j) {
            const float *column = m + j * 4;
            p[j] = i == 4 ? column[2] : column[3] + (i % 2 ? -column[i/2] : column[i/2]);
        }
        float length = std::sqrt(p[0]*p[0] + p[1]*p[1] + p[2]*p[2]);
        if (length > 0)
            for (float &v : p) v /= length;
    }
    return out;
}

bool Selection::init(SDL_GPUDevice *gpu, SDL_GPUShaderFormat format, const Uint8 *code, size_t size,
                     const char *entry) {
    release();
    if (!code || !size || !entry || !(SDL_GetGPUShaderFormats(gpu) & format))
        return SDL_SetError("Missing or unsupported geometry compute shader");
    SDL_GPUComputePipelineCreateInfo info{};
    info.code = code;
    info.code_size = size;
    info.entrypoint = entry;
    info.format = format;
    info.num_readonly_storage_buffers = info.num_readwrite_storage_buffers = 2;
    info.num_uniform_buffers = 1;
    info.threadcount_x = 32;
    info.threadcount_y = info.threadcount_z = 1;
    device = gpu;
    pipeline = SDL_CreateGPUComputePipeline(gpu, &info);
    return pipeline != nullptr;
}

void Selection::clear() {
    if (commands) SDL_ReleaseGPUBuffer(device, commands);
    if (output) SDL_ReleaseGPUBuffer(device, output);
    commands = output = nullptr;
    commandBytes = outputBytes = 0;
}
void Selection::release() {
    clear();
    if (pipeline) SDL_ReleaseGPUComputePipeline(device, pipeline);
    pipeline = nullptr;
    device = nullptr;
}

bool Selection::record(SDL_GPUCommandBuffer *cmd, const View &view, SDL_GPUBuffer *meshlets,
                       SDL_GPUBuffer *instances, std::vector<Batch> &batches, uint64_t budget) {
    if (!pipeline || !meshlets || !instances || !std::isfinite(view.eyeScale[3]) || view.eyeScale[3] <= 0)
        return SDL_SetError("Invalid geometry selection");
    uint64_t draws = 0, slots = 0;
    for (auto &b : batches) {
        const auto n = tiles(b.instances.count);
        if (!b.clusters.count || b.clusters.count > 65535 || n > 65535 ||
            uint64_t(b.clusters.first) + b.clusters.count > UINT32_MAX / sizeof(Meshlet) ||
            uint64_t(b.instances.first) + b.instances.count > UINT32_MAX / 32)
            return SDL_SetError("Geometry dispatch out of range");
        b.draws = {uint32_t(draws), b.clusters.count * n};
        b.firstOutput = b.instances.count ? uint32_t(slots) : 0;
        draws += b.draws.count;
        slots += uint64_t(b.clusters.count) * b.instances.count;
        if (draws > UINT32_MAX / commandSize || slots > UINT32_MAX / 32)
            return SDL_SetError("Geometry output overflow");
    }
    if (!draws) return true;
    const auto args = uint32_t(draws * commandSize), data = uint32_t(std::max<uint64_t>(1, slots) * 32);
    if (uint64_t(args) + data > budget)
        return SDL_SetError("Geometry scratch budget exceeded");
    // Grow with slack to absorb small changes in visibility. A lower budget
    // also releases surplus capacity without waiting for in-flight frames.
    if (uint64_t(commandBytes) + outputBytes > budget) clear();
    auto reserve = [&](SDL_GPUBuffer *&buffer, uint32_t &capacity, uint32_t need,
                       SDL_GPUBufferUsageFlags usage, uint64_t limit) {
        if (capacity >= need && capacity <= limit) return true;
        SDL_GPUBufferCreateInfo info{};
        info.size = uint32_t(std::min<uint64_t>({limit, UINT32_MAX, uint64_t(need) + (need/16)*4}));
        info.usage = usage | SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_WRITE;
        auto *next = SDL_CreateGPUBuffer(device, &info);
        if (!next) return false;
        if (buffer) SDL_ReleaseGPUBuffer(device, buffer);
        buffer = next;
        capacity = info.size;
        return true;
    };
    if (!reserve(commands, commandBytes, args, SDL_GPU_BUFFERUSAGE_INDIRECT, budget-data) ||
        !reserve(output, outputBytes, data, SDL_GPU_BUFFERUSAGE_VERTEX, budget-commandBytes))
        return false;

    SDL_GPUStorageBufferReadWriteBinding writes[] = {{commands, true}, {output, true}};
    auto *pass = SDL_BeginGPUComputePass(cmd, nullptr, 0, writes, 2);
    if (!pass) return false;
    SDL_BindGPUComputePipeline(pass, pipeline);
    SDL_GPUBuffer *reads[] = {meshlets, instances};
    SDL_BindGPUComputeStorageBuffers(pass, 0, reads, 2);
    for (const auto &b : batches) {
        const auto n = tiles(b.instances.count);
        const Uniforms u{view, b.clusters, b.instances, b.draws.first, b.firstOutput, n, b.displacement};
        SDL_PushGPUComputeUniformData(cmd, 0, &u, sizeof(u));
        const auto x = b.instances.count <= 8 ? (b.clusters.count + 31) / 32 : b.clusters.count;
        SDL_DispatchGPUCompute(pass, x, n, 1);
    }
    SDL_EndGPUComputePass(pass);
    return true;
}

void Selection::draw(SDL_GPURenderPass *pass, const Batch &batch) const {
    SDL_DrawGPUIndexedPrimitivesIndirect(pass, commands, batch.draws.first * commandSize, batch.draws.count);
}
} // namespace wild::geometry
