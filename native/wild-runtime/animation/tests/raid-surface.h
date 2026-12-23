#pragma once
#include "../../world-renderer.h"
#include <SDL3/SDL.h>
#include <cstring>
#include <stdexcept>
#include <string>
#include <vector>

namespace raid_test {
class RaidSurface {
    static constexpr Uint32 width = 640, height = 360, bytes = width * height * 4;
    SDL_GPUDevice *device_;
    SDL_GPUTexture *target_ = nullptr;
    SDL_GPUTransferBuffer *readback_ = nullptr;
    bool submitted_ = false;
    [[noreturn]] static void fail(const char *context) {
        throw std::runtime_error(std::string(context) + ": " + SDL_GetError());
    }

  public:
    explicit RaidSurface(SDL_GPUDevice *device) : device_(device) {
        if (!device_)
            throw std::invalid_argument("Missing GPU device");
        SDL_GPUTextureCreateInfo texture{};
        texture.type = SDL_GPU_TEXTURETYPE_2D;
        texture.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        texture.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
        texture.width = width;
        texture.height = height;
        texture.layer_count_or_depth = 1;
        texture.num_levels = 1;
        texture.sample_count = SDL_GPU_SAMPLECOUNT_1;
        target_ = SDL_CreateGPUTexture(device_, &texture);
        if (!target_)
            fail("Create raid target");
        SDL_GPUTransferBufferCreateInfo transfer{};
        transfer.usage = SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD;
        transfer.size = bytes;
        readback_ = SDL_CreateGPUTransferBuffer(device_, &transfer);
        if (!readback_) {
            SDL_ReleaseGPUTexture(device_, target_);
            target_ = nullptr;
            fail("Create raid readback");
        }
    }
    RaidSurface(const RaidSurface &) = delete;
    RaidSurface &operator=(const RaidSurface &) = delete;
    ~RaidSurface() {
        if (device_ && (target_ || readback_))
            SDL_WaitForGPUIdle(device_);
        if (readback_)
            SDL_ReleaseGPUTransferBuffer(device_, readback_);
        if (target_)
            SDL_ReleaseGPUTexture(device_, target_);
    }
    // Takes ownership of cmd, which must already contain WorldView::prepare.
    void submit(SDL_GPUCommandBuffer *cmd, WorldRenderer &renderer) {
        if (!cmd)
            throw std::invalid_argument("Missing raid command buffer");
        SDL_GPUColorTargetInfo color{};
        color.texture = target_;
        color.load_op = SDL_GPU_LOADOP_CLEAR;
        color.store_op = SDL_GPU_STOREOP_STORE;
        color.clear_color = {0, 0, 0, 1};
        auto *pass = SDL_BeginGPURenderPass(cmd, &color, 1, nullptr);
        if (!pass) {
            SDL_CancelGPUCommandBuffer(cmd);
            fail("Begin raid pass");
        }
        renderer.draw(cmd, pass, int(width), int(height));
        SDL_EndGPURenderPass(pass);
        if (!SDL_SubmitGPUCommandBuffer(cmd))
            fail("Submit raid frame");
        submitted_ = true;
    }
    std::vector<unsigned char> pixels() {
        if (!submitted_)
            throw std::logic_error("No raid frame submitted");
        auto *cmd = SDL_AcquireGPUCommandBuffer(device_);
        if (!cmd)
            fail("Acquire readback command");
        auto *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) {
            SDL_CancelGPUCommandBuffer(cmd);
            fail("Begin raid readback");
        }
        SDL_GPUTextureRegion source{};
        source.texture = target_;
        source.w = width;
        source.h = height;
        source.d = 1;
        SDL_GPUTextureTransferInfo destination{};
        destination.transfer_buffer = readback_;
        destination.pixels_per_row = width;
        destination.rows_per_layer = height;
        SDL_DownloadFromGPUTexture(copy, &source, &destination);
        SDL_EndGPUCopyPass(copy);
        auto *fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
        if (!fence)
            fail("Submit raid readback");
        const bool ready = SDL_WaitForGPUFences(device_, true, &fence, 1);
        SDL_ReleaseGPUFence(device_, fence);
        if (!ready)
            fail("Wait raid readback");
        // Allocate before mapping so allocation failure cannot leave the buffer mapped.
        std::vector<unsigned char> result(bytes);
        const auto *data =
            static_cast<const unsigned char *>(SDL_MapGPUTransferBuffer(device_, readback_, false));
        if (!data)
            fail("Map raid readback");
        std::memcpy(result.data(), data, bytes);
        SDL_UnmapGPUTransferBuffer(device_, readback_);
        return result;
    }
};
} // namespace raid_test
