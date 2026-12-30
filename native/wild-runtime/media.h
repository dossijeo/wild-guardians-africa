#pragma once
#include <SDL3/SDL.h>
#include <string>
struct WildUI;

// Owns all streams, layers and GPU resources. Call release before device teardown.
struct WildMedia {
    bool active = false;
    std::string error;
    bool init(SDL_GPUDevice *, SDL_GPUTextureFormat);
    void settings(bool musicOn, float music, float sfx, bool suspended);
    void reducedMotion(bool reduced);
    void click();
    bool open(int act, bool english, float touchDensity = 0);
    void event(const SDL_Event &ev);
    bool prepare(SDL_GPUCommandBuffer *, WildUI &ui, int w, int h, float dt);
    void draw(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, Uint32 w, Uint32 h);
    void close();
    void release();
    WildMedia() = default;
    ~WildMedia();
    WildMedia(const WildMedia &) = delete;
    WildMedia &operator=(const WildMedia &) = delete;

  private:
    struct Impl;
    Impl *impl = nullptr;
};
