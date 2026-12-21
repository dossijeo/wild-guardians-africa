#pragma once

#include <SDL3/SDL.h>
#include <memory>
#include <filesystem>
#include <string>

struct WildUI;

struct WildLabs {
    WildLabs();
    ~WildLabs();
    WildLabs(const WildLabs &) = delete;
    WildLabs &operator=(const WildLabs &) = delete;

    bool init(SDL_GPUDevice *, SDL_GPUTextureFormat);
    void storage(const std::filesystem::path &dir);
    bool open(const std::string &id, bool english);
    void event(const SDL_Event &ev);
    bool prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, int w, int h, float dt);
    void draw(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, Uint32 w, Uint32 h);
    void close();
    void release();

    bool active = false;
    bool toggleFullscreen = false;
    std::string error;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
