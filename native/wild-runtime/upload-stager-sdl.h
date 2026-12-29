#pragma once
#include "block-texture-sdl.h"
#include "upload-stager.h"
#include <SDL3/SDL.h>

// Invoke exclusively on the thread acquiring/submitting command buffers.
// The device, buffers and textures remain owned by the scene draft.
class SDLUploadDriver final : public UploadDriver {
    SDL_GPUDevice *device;

  public:
    explicit SDLUploadDriver(SDL_GPUDevice *d) : device(d) {
        if (!device)
            throw std::invalid_argument("null GPU device");
    }
    void *createTransfer(uint32_t bytes) override {
        SDL_GPUTransferBufferCreateInfo info{};
        info.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        info.size = bytes;
        return SDL_CreateGPUTransferBuffer(device, &info);
    }
    uint8_t *map(void *p) override {
        return static_cast<uint8_t *>(
            SDL_MapGPUTransferBuffer(device, static_cast<SDL_GPUTransferBuffer *>(p), false));
    }
    void unmap(void *p) override {
        SDL_UnmapGPUTransferBuffer(device, static_cast<SDL_GPUTransferBuffer *>(p));
    }
    void releaseTransfer(void *p) override {
        SDL_ReleaseGPUTransferBuffer(device, static_cast<SDL_GPUTransferBuffer *>(p));
    }
    void *acquire() override { return SDL_AcquireGPUCommandBuffer(device); }
    void *beginCopy(void *p) override { return SDL_BeginGPUCopyPass(static_cast<SDL_GPUCommandBuffer *>(p)); }
    void upload(void *p, void *t, void *target, const UploadSlice &slice, const UploadItem &item) override {
        auto *pass = static_cast<SDL_GPUCopyPass *>(p);
        auto *transfer = static_cast<SDL_GPUTransferBuffer *>(t);
        if (slice.kind == UploadItem::Kind::Buffer) {
            SDL_GPUTransferBufferLocation source{transfer, Uint32(slice.transferOffset)};
            SDL_GPUBufferRegion dest{static_cast<SDL_GPUBuffer *>(target), Uint32(slice.destinationOffset),
                                     slice.transferBytes};
            SDL_UploadToGPUBuffer(pass, &source, &dest, false);
        } else {
            SDL_GPUTextureTransferInfo source{};
            source.transfer_buffer = transfer;
            source.offset = Uint32(slice.transferOffset);
            const bool bc = item.kind == UploadItem::Kind::Blocks;
            const bool physical = bc && wild::texture::physicalBlockExtent(device);
            const uint32_t scale = bc ? item.block : 1;
            source.pixels_per_row = bc ? slice.rowPitch / 16 * scale : slice.rowPitch / 4;
            source.rows_per_layer = slice.rows * scale;
            SDL_GPUTextureRegion dest{};
            dest.texture = static_cast<SDL_GPUTexture *>(target);
            dest.mip_level = item.mip;
            dest.y = slice.firstRow * scale;
            dest.w = wild::texture::copyExtent(item.width, physical);
            dest.h = wild::texture::copyExtent(std::min(item.height - dest.y, slice.rows * scale), physical);
            dest.d = 1;
            SDL_UploadToGPUTexture(pass, &source, &dest, false);
        }
    }
    void endCopy(void *p) override { SDL_EndGPUCopyPass(static_cast<SDL_GPUCopyPass *>(p)); }
    void cancelCommand(void *p) override {
        SDL_CancelGPUCommandBuffer(static_cast<SDL_GPUCommandBuffer *>(p));
    }
    void *submit(void *p) override {
        return SDL_SubmitGPUCommandBufferAndAcquireFence(static_cast<SDL_GPUCommandBuffer *>(p));
    }
    bool signaled(void *p) override { return SDL_QueryGPUFence(device, static_cast<SDL_GPUFence *>(p)); }
    void releaseFence(void *p) override { SDL_ReleaseGPUFence(device, static_cast<SDL_GPUFence *>(p)); }
    std::string error() const override { return SDL_GetError(); }
};
