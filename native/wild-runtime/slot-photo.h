#pragma once
#include "slot-preview.h"
#ifdef __ANDROID__
#include "platform/slot-files.h"
#endif
#include <SDL3/SDL.h>
#include <algorithm>
#include <cstdint>
#include <filesystem>
#include <future>
#include <chrono>
#include <memory>
#include <vector>

// The snapshot stays byte-for-byte unchanged. Only the frame visible at the
// time of the request is eligible, even if the save acknowledgement is late.
class SlotPhoto {
    SDL_GPUDevice *device = nullptr;
    SDL_GPUTransferBuffer *transfer = nullptr;
    SDL_GPUFence *fence = nullptr;
    std::vector<uint8_t> pixels;
    std::filesystem::path destination;

    std::future<void> writer;

    static void write(std::vector<uint8_t> pixels, std::filesystem::path destination) {
        std::unique_ptr<SDL_Surface, decltype(&SDL_DestroySurface)> surface(
            SDL_CreateSurfaceFrom(width, height, SDL_PIXELFORMAT_RGBA32, pixels.data(), width * 4), SDL_DestroySurface);
        auto temporary = destination;
        temporary += "." + std::to_string(SDL_GetTicksNS()) + ".tmp";
        std::error_code ec;
        if (surface && SDL_SavePNG(surface.get(), temporary.u8string().c_str())) {
#ifdef __ANDROID__
            try {
                wild::platform::publishSlot(temporary, destination, true);
            } catch (const std::exception &) {
                ec = std::make_error_code(std::errc::io_error);
            }
#else
            std::filesystem::rename(temporary, destination, ec);
#endif
            if (!ec) {
                // The user can delete the slot while this writer is encoding.
                // Check after rename so erase() or this writer always removes the sidecar.
                auto save = destination;
                save.replace_extension(".json");
                if (!std::filesystem::exists(save, ec) && !ec)
                    std::filesystem::remove(destination, ec);
                return;
            }
        }
        std::filesystem::remove(temporary, ec);
        SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Could not write campaign preview");
    }

    void release() {
        if (fence) SDL_ReleaseGPUFence(device, fence);
        if (transfer) SDL_ReleaseGPUTransferBuffer(device, transfer);
        fence = nullptr;
        transfer = nullptr;
    }
  public:
    static constexpr Uint32 width = wild::preview::width, height = wild::preview::height;
    SlotPhoto() = default;
    SlotPhoto(const SlotPhoto &) = delete;
    ~SlotPhoto() { release(); }

    bool record(SDL_GPUDevice *gpu, SDL_GPUTexture *world, Uint32 w, Uint32 h, bool srgb) {
        if (!gpu || !world || !w || !h || transfer) return false;
        device = gpu;
        SDL_GPUTextureCreateInfo texture{};
        texture.type = SDL_GPU_TEXTURETYPE_2D;
        texture.format = srgb ? SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM_SRGB : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        texture.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
        texture.width = width;
        texture.height = height;
        texture.layer_count_or_depth = texture.num_levels = 1;
        texture.sample_count = SDL_GPU_SAMPLECOUNT_1;
        auto drop = [gpu](SDL_GPUTexture *t) { SDL_ReleaseGPUTexture(gpu, t); };
        std::unique_ptr<SDL_GPUTexture, decltype(drop)> small(SDL_CreateGPUTexture(gpu, &texture), drop);
        if (!small) return false;
        SDL_GPUTransferBufferCreateInfo info{};
        info.usage = SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD;
        info.size = width * height * 4;
        transfer = SDL_CreateGPUTransferBuffer(gpu, &info);
        if (!transfer) return false;
        auto *cmd = SDL_AcquireGPUCommandBuffer(gpu);
        if (!cmd) return false;
        const auto crop = wild::preview::crop(w, h);
        SDL_GPUBlitInfo blit{};
        blit.source = {world, 0, 0, crop.x, crop.y, crop.w, crop.h};
        blit.destination = {small.get(), 0, 0, 0, 0, width, height};
        blit.load_op = SDL_GPU_LOADOP_DONT_CARE;
        blit.filter = SDL_GPU_FILTER_LINEAR;
        SDL_BlitGPUTexture(cmd, &blit);
        auto *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) {
            SDL_CancelGPUCommandBuffer(cmd);
            return false;
        }
        SDL_GPUTextureRegion source{};
        source.texture = small.get();
        source.w = width;
        source.h = height;
        source.d = 1;
        SDL_GPUTextureTransferInfo target{transfer, 0, width, height};
        SDL_DownloadFromGPUTexture(copy, &source, &target);
        SDL_EndGPUCopyPass(copy);
        fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
        return fence != nullptr;
    }

    void confirm(std::filesystem::path file) { destination = std::move(file); }

    // Only during final teardown of an acknowledged save, before the device
    // goes away. Never wait for unrelated submissions or an unconfirmed save.
    void finish() {
        if (fence && !SDL_WaitForGPUFences(device, true, &fence, 1)) return;
        poll();
    }

    // Only the presentation thread maps the transfer. No fence waits or
    // swapchain readback. A rejected request never produces a disk file.
    bool poll() {
        if (writer.valid())
            return writer.wait_for(std::chrono::seconds(0)) == std::future_status::ready;
        if (fence) {
            if (!SDL_QueryGPUFence(device, fence)) return false;
            const auto *p = static_cast<const uint8_t *>(SDL_MapGPUTransferBuffer(device, transfer, false));
            if (!p) return true;
            pixels.assign(p, p + width * height * 4);
            SDL_UnmapGPUTransferBuffer(device, transfer);
            release();
            for (size_t i = 3; i < pixels.size(); i += 4) pixels[i] = 255;
        }
        if (destination.empty()) return false;
        if (pixels.empty()) return true;
        // All GPU resources are gone. Keep compression and filesystem I/O off
        // the presentation thread. Shutdown joins a running writer via future.
        try {
            writer = std::async(std::launch::async, write, std::move(pixels), std::move(destination));
            return false;
        } catch (const std::exception &) {
            return true;
        }
    }
};

// One outstanding command per session. A second accepted save cannot cancel
// the previous copy while its transfer or PNG encoder is still running.
class SlotPhotos {
    std::vector<std::unique_ptr<SlotPhoto>> accepted;
  public:
    std::unique_ptr<SlotPhoto> requested;
    std::filesystem::path firstSite;
    unsigned attempts = 0;
    bool writing() const { return !accepted.empty(); }
    void confirm(std::unique_ptr<SlotPhoto> photo, const std::filesystem::path &path) {
        if (photo) {
            photo->confirm(path);
            accepted.push_back(std::move(photo));
        }
    }
    bool poll() {
        const auto before = accepted.size();
        if (requested && requested->poll()) requested.reset();
        accepted.erase(std::remove_if(accepted.begin(), accepted.end(),
                                      [](auto &photo) { return photo->poll(); }), accepted.end());
        return accepted.size() != before;
    }
    ~SlotPhotos() {
        for (auto &photo : accepted) photo->finish();
    }
};
