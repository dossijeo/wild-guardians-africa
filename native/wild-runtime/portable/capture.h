#pragma once
#include "presentation.h"
#include <filesystem>
#include <stdexcept>

namespace wild::engine {
// Replay SDL normalized touch events through the production camera controls.
struct GestureCheck {
    WorldCamera origin{};
    void step(Presentation &view, int frame) {
        auto finger = [&](Uint32 type, SDL_FingerID id, float x, float y) {
            SDL_Event e{};
            e.type = type;
            e.tfinger.fingerID = id;
            e.tfinger.x = x;
            e.tfinger.y = y;
            view.event(e);
        };
        if (frame == 1) {
            origin = view.camera();
            finger(SDL_EVENT_FINGER_DOWN, 1, .34f, .52f);
        } else if (frame >= 2 && frame <= 21) {
            finger(SDL_EVENT_FINGER_MOTION, 1, .34f + (frame-1)*.003f, .52f);
        } else if (frame == 22) {
            finger(SDL_EVENT_FINGER_DOWN, 2, .60f, .52f);
        } else if (frame >= 23 && frame <= 52) {
            finger(SDL_EVENT_FINGER_MOTION, 2, .60f + .002f*(frame-22), .52f - .004f*(frame-22));
        } else if (frame == 53) {
            finger(SDL_EVENT_FINGER_UP, 2, .66f, .40f);
            finger(SDL_EVENT_FINGER_UP, 1, .40f, .52f);
            const auto &end = view.camera();
            if (std::hypot(origin.x-end.x, origin.z-end.z) < .1f ||
                std::abs(origin.yaw-end.yaw) < .01f || std::abs(origin.distance-end.distance) < .5f)
                throw std::runtime_error("Gesture did not pan, rotate and zoom");
            SDL_Log("Touch pan %.2f m, rotation %.3f rad, distance %.2f -> %.2f m",
                    std::hypot(origin.x-end.x, origin.z-end.z), end.yaw-origin.yaw, origin.distance, end.distance);
        }
    }
};

// Desktop verification only. The optional readback is outside the timing
// interval and uses a separate texture, never a swapchain as a copy source.
inline void captureScene(SDL_GPUDevice *device, SDL_GPUTextureFormat format, Uint32 width, Uint32 height,
                         const std::filesystem::path &path, Presentation &view) {
    SDL_PixelFormat pixels;
    if (format == SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM) pixels = SDL_PIXELFORMAT_BGRA32;
    else if (format == SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM) pixels = SDL_PIXELFORMAT_RGBA32;
    else throw std::runtime_error("Unsupported capture format");
    struct Capture {
        SDL_GPUDevice *device;
        SDL_GPUTexture *texture = nullptr;
        SDL_GPUTransferBuffer *buffer = nullptr;
        SDL_GPUFence *done = nullptr;
        ~Capture() {
            if (done) SDL_ReleaseGPUFence(device, done);
            if (buffer) SDL_ReleaseGPUTransferBuffer(device, buffer);
            if (texture) SDL_ReleaseGPUTexture(device, texture);
        }
    } shot{device};
    if (uint64_t(width) * height > UINT32_MAX / 4) throw std::runtime_error("Capture too large");
    SDL_GPUTextureCreateInfo info{};
    info.type = SDL_GPU_TEXTURETYPE_2D;
    info.format = format;
    info.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
    info.width = width;
    info.height = height;
    info.layer_count_or_depth = info.num_levels = 1;
    shot.texture = SDL_CreateGPUTexture(device, &info);
    SDL_GPUTransferBufferCreateInfo cpu{};
    cpu.usage = SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD;
    cpu.size = width * height * 4;
    shot.buffer = SDL_CreateGPUTransferBuffer(device, &cpu);
    if (!shot.texture || !shot.buffer) throw std::runtime_error(SDL_GetError());
    auto *cmd = SDL_AcquireGPUCommandBuffer(device);
    if (!cmd) throw std::runtime_error(SDL_GetError());
    try {
        view.prepare(cmd, int(width), int(height), 0);
        SDL_GPUColorTargetInfo target{};
        target.texture = shot.texture;
        target.load_op = SDL_GPU_LOADOP_CLEAR;
        target.store_op = SDL_GPU_STOREOP_STORE;
        auto *pass = SDL_BeginGPURenderPass(cmd, &target, 1, nullptr);
        if (!pass) throw std::runtime_error(SDL_GetError());
        view.draw(cmd, pass, int(width), int(height));
        SDL_EndGPURenderPass(pass);
        auto *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) throw std::runtime_error(SDL_GetError());
        SDL_GPUTextureRegion region{};
        region.texture = shot.texture;
        region.w = width;
        region.h = height;
        region.d = 1;
        SDL_GPUTextureTransferInfo destination{};
        destination.transfer_buffer = shot.buffer;
        SDL_DownloadFromGPUTexture(copy, &region, &destination);
        SDL_EndGPUCopyPass(copy);
    } catch (...) {
        SDL_CancelGPUCommandBuffer(cmd);
        throw;
    }
    shot.done = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
    if (!shot.done || !SDL_WaitForGPUFences(device, true, &shot.done, 1)) throw std::runtime_error(SDL_GetError());
    auto *data = SDL_MapGPUTransferBuffer(device, shot.buffer, false);
    if (!data) throw std::runtime_error(SDL_GetError());
    auto *image = SDL_CreateSurfaceFrom(int(width), int(height), pixels, data, int(width * 4));
    const bool saved = image && SDL_SaveBMP(image, path.u8string().c_str());
    if (image) SDL_DestroySurface(image);
    SDL_UnmapGPUTransferBuffer(device, shot.buffer);
    if (!saved) throw std::runtime_error(SDL_GetError());
}
} // namespace wild::engine
