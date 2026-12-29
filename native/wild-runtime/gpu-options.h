#pragma once
#include <SDL3/SDL.h>

namespace wild::gpu {
inline constexpr char clipDepth[] = "wild.gpu.clip_depth";
inline constexpr char localInstances[] = "wild.gpu.local_instances";

inline bool supportsSampler(SDL_GPUDevice *device, SDL_GPUTextureFormat format) {
#if defined(WILD_VULKAN_RUNTIME) && !defined(__ANDROID__)
    if (SDL_getenv("WILD_TEST_RGBA") &&
        (format == SDL_GPU_TEXTUREFORMAT_BC7_RGBA_UNORM || format == SDL_GPU_TEXTUREFORMAT_BC7_RGBA_UNORM_SRGB))
        return false;
#endif
    return SDL_GPUTextureSupportsFormat(device, format, SDL_GPU_TEXTURETYPE_2D, SDL_GPU_TEXTUREUSAGE_SAMPLER);
}

// The regular desktop descriptors retain their original depth clamp settings.
// Vulkan without depthClamp requires depth clipping on every graphics pipeline.
inline SDL_GPUGraphicsPipeline *createPipeline(SDL_GPUDevice *device,
                                               const SDL_GPUGraphicsPipelineCreateInfo *source) {
    if (!source->rasterizer_state.enable_depth_clip &&
        SDL_GetBooleanProperty(SDL_GetGPUDeviceProperties(device), clipDepth, false)) {
        auto adjusted = *source;
        adjusted.rasterizer_state.enable_depth_clip = true;
        return SDL_CreateGPUGraphicsPipeline(device, &adjusted);
    }
    return SDL_CreateGPUGraphicsPipeline(device, source);
}
} // namespace wild::gpu
