#pragma once
#include <SDL3/SDL.h>

namespace wild::shaders {
#ifdef WILD_VULKAN_RUNTIME
inline constexpr SDL_GPUShaderFormat format = SDL_GPU_SHADERFORMAT_SPIRV;
#else
inline constexpr SDL_GPUShaderFormat format = SDL_GPU_SHADERFORMAT_DXBC;
#endif

// Generated in the build tree. Each blob has static lifetime and requires no file I/O.
const unsigned char *find(const char *module, const char *entry, size_t &size) noexcept;

inline SDL_GPUShader *create(SDL_GPUDevice *device, const char *module,
                             const char *entry, SDL_GPUShaderStage stage,
                             Uint32 uniforms, Uint32 samplers, Uint32 buffers = 0) {
    SDL_GPUShaderCreateInfo info{};
    info.entrypoint = entry;
    info.format = format;
    info.stage = stage;
    info.num_uniform_buffers = uniforms;
    info.num_samplers = samplers;
    info.num_storage_buffers = buffers;
    info.code = find(module, entry, info.code_size);
    if (!info.code) {
        SDL_SetError("Missing packaged shader for %s/%s", module, entry);
        return nullptr;
    }
    return SDL_CreateGPUShader(device, &info);
}
} // namespace wild::shaders
