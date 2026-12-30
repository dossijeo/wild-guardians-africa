#pragma once
#include "../gpu-options.h"

namespace wild::gpu {
inline SDL_GPUDevice *tryVulkan(bool clamp, bool indirectBase) {
    const auto settings = SDL_CreateProperties();
    if (!settings) return nullptr;
    const bool configured =
        SDL_SetStringProperty(settings, SDL_PROP_GPU_DEVICE_CREATE_NAME_STRING, "vulkan") &&
        SDL_SetBooleanProperty(settings, SDL_PROP_GPU_DEVICE_CREATE_SHADERS_SPIRV_BOOLEAN, true) &&
        SDL_SetBooleanProperty(settings, SDL_PROP_GPU_DEVICE_CREATE_FEATURE_CLIP_DISTANCE_BOOLEAN, false) &&
        SDL_SetBooleanProperty(settings, SDL_PROP_GPU_DEVICE_CREATE_FEATURE_ANISOTROPY_BOOLEAN, false) &&
        SDL_SetBooleanProperty(settings, SDL_PROP_GPU_DEVICE_CREATE_FEATURE_DEPTH_CLAMPING_BOOLEAN, clamp) &&
        SDL_SetBooleanProperty(settings, SDL_PROP_GPU_DEVICE_CREATE_FEATURE_INDIRECT_DRAW_FIRST_INSTANCE_BOOLEAN,
                               indirectBase);
    auto *device = configured ? SDL_CreateGPUDeviceWithProperties(settings) : nullptr;
    SDL_DestroyProperties(settings);
    if (!device) return nullptr;
    const auto props = SDL_GetGPUDeviceProperties(device);
    if (!SDL_SetBooleanProperty(props, clipDepth, !clamp) ||
        !SDL_SetBooleanProperty(props, colorOnlyPresentation, true) ||
        !SDL_SetBooleanProperty(props, localInstances, !indirectBase)) {
        SDL_DestroyGPUDevice(device);
        return nullptr;
    }
    SDL_Log("Vulkan depthClamp=%d indirectFirstInstance=%d", int(clamp), int(indirectBase));
    return device;
}

inline SDL_GPUDevice *createVulkan() {
#ifndef __ANDROID__
    if (SDL_getenv("WILD_TEST_MINIMAL_VULKAN")) return tryVulkan(false, false);
#endif
    if (auto *device = tryVulkan(true, true)) return device;
    if (auto *device = tryVulkan(false, true)) return device;
    return tryVulkan(false, false);
}
} // namespace wild::gpu
