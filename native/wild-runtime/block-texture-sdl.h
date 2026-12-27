#pragma once
#include <SDL3/SDL.h>
#include "block-texture.h"

namespace wild::texture {
inline bool physicalBlockExtent(SDL_GPUDevice *device) {
    // SDL 3.4 D3D12 forwards region dimensions to the buffer footprint.
    // The final 2x2 and 1x1 mips still occupy a full BC block. Vulkan and
    // Metal use the actual image extent. See libsdl-org/SDL#15348.
    return SDL_strcasecmp(SDL_GetGPUDeviceDriver(device), "direct3d12") == 0;
}
inline uint32_t copyExtent(uint32_t pixels, bool physicalBlocks) {
    return physicalBlocks ? (pixels + 3u) & ~3u : pixels;
}
} // namespace wild::texture
