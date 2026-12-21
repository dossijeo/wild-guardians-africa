#pragma once
#include <SDL3/SDL.h>
#include <memory>
#include <string>
#include "world-frame.h"

class WorldRenderer {
  public:
    WorldRenderer();
    ~WorldRenderer();
    WorldRenderer(const WorldRenderer &) = delete;
    WorldRenderer &operator=(const WorldRenderer &) = delete;
    bool init(SDL_GPUDevice *, SDL_GPUTextureFormat);
    bool load(const WorldFrame &);
    bool update(const std::vector<WorldActor> &, float night, const std::vector<WorldItem> *items = nullptr);
    void effects(const std::vector<WorldEffect> &);
    bool prepare(SDL_GPUCommandBuffer *, const WorldCamera &, int w, int h, float elapsed);
    void draw(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, int w, int h);
    void close();
    void release();
    std::string error;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
