#pragma once
#include <SDL3/SDL.h>
#include <memory>
#include <string>
#include "garden-frame.h"

class LoadingRenderer {
  public:
    LoadingRenderer();
    ~LoadingRenderer();
    LoadingRenderer(const LoadingRenderer &) = delete;
    LoadingRenderer &operator=(const LoadingRenderer &) = delete;
    bool init(SDL_GPUDevice *, SDL_GPUTextureFormat);
    bool prepare(SDL_GPUCommandBuffer *, const GardenFrame &, int w, int h);
    void draw(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, int w, int h, float opacity = 1.f);
    void release();
    std::string error;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
