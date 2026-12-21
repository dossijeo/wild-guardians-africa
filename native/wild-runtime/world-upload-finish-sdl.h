#pragma once
#include "world-upload-draft.h"
#include <SDL3/SDL.h>
#include <functional>

// Callback records the existing mipmap/shadow pass and leaves no pass open.
// Submission and polling are on the device's window/render thread.
class SDLWorldUploadFinish final : public WorldUploadFinish {
    SDL_GPUDevice *device;
    std::function<bool(SDL_GPUCommandBuffer *)> record;
    SDL_GPUFence *fence = nullptr;
    std::string failure;

  public:
    SDLWorldUploadFinish(SDL_GPUDevice *d, std::function<bool(SDL_GPUCommandBuffer *)> fn)
        : device(d), record(std::move(fn)) {
        if (!device || !record)
            throw std::invalid_argument("invalid finalizer");
    }
    ~SDLWorldUploadFinish() {
        if (fence)
            SDL_ReleaseGPUFence(device, fence);
    }
    Start submit() override {
        if (fence) {
            failure = "finalization already submitted";
            return Start::Failed;
        }
        auto *cmd = SDL_AcquireGPUCommandBuffer(device);
        if (!cmd) {
            failure = SDL_GetError();
            return Start::Failed;
        }
        try {
            if (!record(cmd)) {
                failure = SDL_GetError();
                SDL_CancelGPUCommandBuffer(cmd);
                return Start::Failed;
            }
        } catch (const std::exception &error) {
            failure = error.what();
            SDL_CancelGPUCommandBuffer(cmd);
            return Start::Failed;
        } catch (...) {
            failure = "finalization callback failed";
            SDL_CancelGPUCommandBuffer(cmd);
            return Start::Failed;
        }
        fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
        if (!fence) {
            failure = SDL_GetError();
            return Start::Uncertain;
        }
        return Start::Submitted;
    }
    bool signaled() override { return fence && SDL_QueryGPUFence(device, fence); }
    void releaseFence() override {
        if (fence) {
            SDL_ReleaseGPUFence(device, fence);
            fence = nullptr;
        }
    }
    std::string error() const override { return failure; }
};
