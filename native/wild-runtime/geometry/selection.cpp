#include "selection.h"
#include "../gpu-options.h"
#include <algorithm>
#include <cmath>

namespace wild::geometry {
namespace {
static_assert(commandSize == sizeof(SDL_GPUIndexedIndirectDrawCommand));
} // namespace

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
    localIndices = SDL_GetBooleanProperty(SDL_GetGPUDeviceProperties(gpu), wild::gpu::localInstances, false);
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
    if (!pipeline || !meshlets || !instances || !validSelectionView(view))
        return SDL_SetError("Invalid geometry selection");
    DispatchPlan plan;
    if (const char *error = plan.prepare(batches, budget)) return SDL_SetError("%s", error);
    if (!plan.commandBytes) return true;
    const auto args = plan.commandBytes, data = plan.outputBytes;
    // Grow with slack to absorb small changes in visibility. A lower budget
    // also releases surplus capacity without waiting for in-flight frames.
    if (uint64_t(commandBytes) + outputBytes > budget) clear();
    auto reserve = [&](SDL_GPUBuffer *&buffer, uint32_t &capacity, uint32_t need,
                       SDL_GPUBufferUsageFlags usage, uint64_t limit) {
        if (capacity >= need && capacity <= limit) return true;
        SDL_GPUBufferCreateInfo info{};
        info.size = reserveSize(need, limit);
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

    SDL_GPUStorageBufferReadWriteBinding writes[2]{};
    writes[0].buffer = commands; writes[0].cycle = true;
    writes[1].buffer = output; writes[1].cycle = true;
    auto *pass = SDL_BeginGPUComputePass(cmd, nullptr, 0, writes, 2);
    if (!pass) return false;
    SDL_BindGPUComputePipeline(pass, pipeline);
    SDL_GPUBuffer *reads[] = {meshlets, instances};
    SDL_BindGPUComputeStorageBuffers(pass, 0, reads, 2);
    for (const auto &b : batches) {
        auto *source = b.resident ? b.resident : meshlets;
        if (source != reads[0]) {
            reads[0] = source;
            SDL_BindGPUComputeStorageBuffers(pass, 0, reads, 1);
        }
        const Uniforms u = uniforms(view, b, localIndices);
        SDL_PushGPUComputeUniformData(cmd, 0, &u, sizeof(u));
        const auto x = groupsX(b);
        SDL_DispatchGPUCompute(pass, x, u.tiles, 1);
    }
    SDL_EndGPUComputePass(pass);
    return true;
}

void Selection::draw(SDL_GPURenderPass *pass, const Batch &batch) const {
    if (localIndices && batch.instances.count) {
        // Same compact ranges as the WebGPU adapter. Each command reads
        // instance IDs relative to the vertex binding at slot 1.
        for (uint32_t i = 0; i < batch.draws.count; ++i) {
            SDL_GPUBufferBinding binding{output, compactRange(batch, i).first * 4u};
            SDL_BindGPUVertexBuffers(pass, 1, &binding, 1);
            SDL_DrawGPUIndexedPrimitivesIndirect(pass, commands, Uint32(commandOffset(batch, i)), 1);
        }
        return;
    }
    SDL_DrawGPUIndexedPrimitivesIndirect(pass, commands, Uint32(commandOffset(batch)), batch.draws.count);
}
} // namespace wild::geometry
