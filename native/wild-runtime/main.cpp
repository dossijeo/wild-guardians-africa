#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <windows.h>
#include <d3dcompiler.h>

#include <cstdio>
#include <cstring>
#include <string>
#include <algorithm>

#include "menu-renderer.h"

namespace {

bool fail(const char* operation) {
    std::fprintf(stderr, "ERROR %s: %s\n", operation, SDL_GetError());
    return false;
}

struct App {
    SDL_Window* window = nullptr;
    SDL_GPUDevice* gpu = nullptr;
    MenuRenderer menu;
    bool initialized = false;
    bool claimed = false;
    bool idleWaited = false;

    bool waitIdle() {
        if (!gpu || idleWaited) return true;
        idleWaited = true;
        return SDL_WaitForGPUIdle(gpu) || fail("SDL_WaitForGPUIdle");
    }

    ~App() {
        if (gpu) {
            waitIdle();
            menu.release();
            if (claimed) SDL_ReleaseWindowFromGPUDevice(gpu, window);
            SDL_DestroyGPUDevice(gpu);
        }
        if (window) SDL_DestroyWindow(window);
        if (initialized) SDL_Quit();
    }
};

bool initialize(App& app) {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_VIDEO)) return fail("SDL_Init");
    app.initialized = true;
    app.window =
        SDL_CreateWindow("Wild Guardians", 1280, 720, SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY);
    if (!app.window) return fail("SDL_CreateWindow");

    app.gpu = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC, false, "direct3d12");
    if (!app.gpu) return fail("SDL_CreateGPUDevice direct3d12");
    const char* driver = SDL_GetGPUDeviceDriver(app.gpu);
    if (!driver || std::strcmp(driver, "direct3d12") != 0) {
        std::fprintf(stderr, "ERROR backend inesperado: %s\n", driver ? driver : "null");
        return false;
    }
    std::printf("backend=%s\n", driver);
    SDL_PropertiesID properties = SDL_GetGPUDeviceProperties(app.gpu);
    if (!properties) return fail("SDL_GetGPUDeviceProperties");
    const char* adapter = SDL_GetStringProperty(properties, SDL_PROP_GPU_DEVICE_NAME_STRING, nullptr);
    std::printf("adapter=%s\n", adapter ? adapter : "no comunicado por SDL");
    if (!(SDL_GetGPUShaderFormats(app.gpu) & SDL_GPU_SHADERFORMAT_DXBC)) {
        std::fprintf(stderr, "ERROR Direct3D12 no admite DXBC\n");
        return false;
    }
    SDL_ClearError();
    if (!SDL_ClaimWindowForGPUDevice(app.gpu, app.window)) {
        const char* error = SDL_GetError();
        if (!error || !*error) SDL_SetError("No se pudo asociar la ventana al dispositivo D3D12");
        return fail("SDL_ClaimWindowForGPUDevice");
    }
    app.claimed = true;

    WildAssets assets;
    if (!assets.load()) return false;
    if (!app.menu.init(app.gpu, SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window), assets))
        return fail("carga de recursos o creación del renderer");
    return true;
}

} // namespace

int main(int argc, char** argv) {
    bool smoke = false;
    for (int i = 1; i < argc; ++i) {
        if (std::strcmp(argv[i], "--smoke") == 0)
            smoke = true;
        else {
            std::fprintf(stderr, "Uso: wild-native [--smoke]\n");
            return 2;
        }
    }

    App app;
    if (!initialize(app)) return 1;
    bool running = true;
    bool resized = false;
    bool resizeObserved = false;
    unsigned submissions = 0;
    Uint32 initialWidth = 0, initialHeight = 0;
    const Uint64 start = SDL_GetTicks();
    Uint64 previous = start;
    float time = 0, yaw = 0, pitch = 0, zoom = 1;
    bool paused = false;

    while (running) {
        SDL_Event event;
        while (SDL_PollEvent(&event)) {
            if (event.type == SDL_EVENT_QUIT || event.type == SDL_EVENT_WINDOW_CLOSE_REQUESTED ||
                (event.type == SDL_EVENT_KEY_DOWN && event.key.key == SDLK_ESCAPE))
                running = false;
            if (event.type == SDL_EVENT_KEY_DOWN) {
                switch (event.key.key) {
                case SDLK_R:
                    if (!event.key.repeat) {
                        yaw = 0;
                        pitch = 0;
                        zoom = 1;
                    }
                    break;
                case SDLK_SPACE:
                    if (!event.key.repeat) paused = !paused;
                    break;
                default:
                    break;
                }
            }
            if (event.type == SDL_EVENT_MOUSE_WHEEL)
                zoom = std::clamp(zoom * std::exp(-event.wheel.y * .10f), .55f, 1.8f);
        }
        if (!running) break;
        const Uint64 now = SDL_GetTicks();
        const float dt = std::min(float(now - previous) * .001f, .1f);
        const bool* keys = SDL_GetKeyboardState(nullptr);
        yaw += (float(keys[SDL_SCANCODE_RIGHT]) - float(keys[SDL_SCANCODE_LEFT])) * .8f * dt;
        pitch = std::clamp(
            pitch + (float(keys[SDL_SCANCODE_UP]) - float(keys[SDL_SCANCODE_DOWN])) * .25f * dt, -.2f, .4f);
        if (!paused) time += dt;
        previous = now;
        if (smoke && SDL_GetTicks() - start > 20000) {
            std::fprintf(stderr, "ERROR smoke: tiempo agotado\n");
            return 1;
        }
        if (SDL_GetWindowFlags(app.window) & SDL_WINDOW_MINIMIZED) {
            SDL_Delay(50);
            continue;
        }

        SDL_GPUCommandBuffer* cmd = SDL_AcquireGPUCommandBuffer(app.gpu);
        if (!cmd) {
            fail("SDL_AcquireGPUCommandBuffer");
            return 1;
        }
        SDL_GPUTexture* target = nullptr;
        Uint32 width = 0, height = 0;
        if (!SDL_WaitAndAcquireGPUSwapchainTexture(cmd, app.window, &target, &width, &height)) {
            const std::string original = SDL_GetError();
            SDL_CancelGPUCommandBuffer(cmd);
            std::fprintf(stderr, "ERROR SDL_WaitAndAcquireGPUSwapchainTexture: %s\n", original.c_str());
            return 1;
        }
        if (!target) {
            if (!SDL_CancelGPUCommandBuffer(cmd)) {
                fail("SDL_CancelGPUCommandBuffer");
                return 1;
            }
            SDL_Delay(16);
            continue;
        }
        if (!initialWidth) {
            initialWidth = width;
            initialHeight = height;
            std::printf("size_initial=%ux%u\n", width, height);
        }
        if (resized && (width != initialWidth || height != initialHeight) && !resizeObserved) {
            resizeObserved = true;
            std::printf("size_resized=%ux%u\n", width, height);
        }

        if (!app.menu.draw(cmd, target, width, height, time, yaw, pitch, zoom)) {
            const std::string original = SDL_GetError();
            // The swapchain texture is already acquired: SDL requires submission.
            if (!SDL_SubmitGPUCommandBuffer(cmd))
                std::fprintf(stderr, "ERROR al enviar comando tras fallo: %s\n", SDL_GetError());
            std::fprintf(stderr, "ERROR dibujo del menú: %s\n", original.c_str());
            return 1;
        }
        if (!SDL_SubmitGPUCommandBuffer(cmd)) {
            fail("SDL_SubmitGPUCommandBuffer");
            return 1;
        }
        ++submissions;

        if (smoke && submissions == 3) {
            if (!SDL_SetWindowSize(app.window, 1024, 640) || !SDL_SyncWindow(app.window)) {
                fail("smoke resize");
                return 1;
            }
            resized = true;
        }
        if (smoke && submissions >= 8 && resizeObserved) {
            if (!app.waitIdle()) return 1;
            std::printf("submissions=%u smoke=ok\n", submissions);
            return 0;
        }
    }
    if (smoke) {
        std::fprintf(stderr, "ERROR smoke: ventana cerrada antes de completar\n");
        return 1;
    }
    if (!app.waitIdle()) return 1;
    std::printf("submissions=%u\n", submissions);
    return 0;
}
