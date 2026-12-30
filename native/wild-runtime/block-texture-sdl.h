#pragma once
#include <SDL3/SDL.h>
#include "block-texture.h"

namespace wild::texture {
inline SDL_GPUTextureFormat blockFormat(uint32_t astc, bool srgb = false) {
    if (astc == 4) return srgb ? SDL_GPU_TEXTUREFORMAT_ASTC_4x4_UNORM_SRGB : SDL_GPU_TEXTUREFORMAT_ASTC_4x4_UNORM;
    if (astc == 5) return srgb ? SDL_GPU_TEXTUREFORMAT_ASTC_5x5_UNORM_SRGB : SDL_GPU_TEXTUREFORMAT_ASTC_5x5_UNORM;
    if (astc == 6) return srgb ? SDL_GPU_TEXTUREFORMAT_ASTC_6x6_UNORM_SRGB : SDL_GPU_TEXTUREFORMAT_ASTC_6x6_UNORM;
    return srgb ? SDL_GPU_TEXTUREFORMAT_BC7_RGBA_UNORM_SRGB : SDL_GPU_TEXTUREFORMAT_BC7_RGBA_UNORM;
}
inline bool canSampleAstc(SDL_GPUDevice *device, uint32_t block, bool srgb) {
#ifdef WILD_ASTC_TEXTURES
    if (SDL_GetBooleanProperty(SDL_GetGPUDeviceProperties(device), "wild.test.rgba", false)) return false;
#endif
    return SDL_GPUTextureSupportsFormat(device, blockFormat(block, srgb), SDL_GPU_TEXTURETYPE_2D,
                                        SDL_GPU_TEXTUREUSAGE_SAMPLER);
}
inline void uploadAstc4(SDL_GPUCopyPass *pass, SDL_GPUTransferBuffer *transfer, uint32_t offset,
                        SDL_GPUTexture *texture, Level level) {
    for (uint32_t mip = 0;; ++mip, level = level.next()) {
        SDL_GPUTextureTransferInfo src{transfer, offset, uint32_t(level.row() / 4), level.rows() * 4};
        SDL_GPUTextureRegion dst{};
        dst.texture = texture;
        dst.mip_level = mip;
        dst.w = level.width;
        dst.h = level.height;
        dst.d = 1;
        SDL_UploadToGPUTexture(pass, &src, &dst, false);
        if (level.last()) break;
        offset += uint32_t(level.bytes());
    }
}
// SDL 3.4 Vulkan shifts both dimensions down to the last level without
// clamping the shorter edge. Keep distinct subresources and a full 1x1 tail.
inline void generateMipmaps2D(SDL_GPUDevice *device, SDL_GPUCommandBuffer *cmd,
                              SDL_GPUTexture *texture, Level size) {
    if (size.last()) return;
    if (size.width == size.height || SDL_strcasecmp(SDL_GetGPUDeviceDriver(device), "vulkan") != 0) {
        SDL_GenerateMipmapsForGPUTexture(cmd, texture);
        return;
    }
    SDL_GPUBlitInfo blit{};
    blit.load_op = SDL_GPU_LOADOP_DONT_CARE;
    blit.filter = SDL_GPU_FILTER_LINEAR;
    for (Uint32 mip = 1; !size.last(); ++mip) {
        blit.source = {texture, mip - 1, 0, 0, 0, size.width, size.height};
        size = size.next();
        blit.destination = {texture, mip, 0, 0, 0, size.width, size.height};
        SDL_BlitGPUTexture(cmd, &blit);
    }
}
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
