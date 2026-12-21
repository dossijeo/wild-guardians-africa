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
#include "wild-ui.h"
#include "wild-menu.h"
#include "journey.h"

namespace {

bool fail(const char* operation) {
    std::fprintf(stderr, "ERROR %s: %s\n", operation, SDL_GetError());
    return false;
}

struct App {
    SDL_Window* window = nullptr;
    SDL_GPUDevice* gpu = nullptr;
    MenuRenderer menu;
    UiRenderer uiRenderer;
    WildUI ui;
    WildMenu wildMenu;
    WildMenu displayedMenu;
    WildJourney journey;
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
            uiRenderer.release();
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
    if (!app.ui.load()) return fail("carga del atlas de interfaz");
    if (!app.uiRenderer.init(app.gpu, SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window),
                             app.ui.pixels.data(), app.ui.width, app.ui.height))
        return fail("creación del renderer de interfaz");
    std::vector<uint8_t>().swap(app.ui.pixels);
    int w = 0, h = 0;
    if (!SDL_GetWindowSizeInPixels(app.window, &w, &h)) return fail("tamaño de ventana");
    if (w > 0 && h > 0) app.wildMenu.resize(w, h);
    return true;
}

// Subpages of one section share a single camera journey.
std::string journeyDoor(const std::string& screen) {
    if (screen == "biome" || screen == "culture" || screen == "summary") return "new";
    if (screen == "library" || screen == "library-biome" || screen == "library-culture") return "library";
    if (screen == "continue" || screen == "options" || screen == "exit") return screen;
    return ""; // home and help
}
void drawOverlay(void* context, SDL_GPUCommandBuffer* cmd, SDL_GPURenderPass* pass, Uint32 w, Uint32 h) {
    static_cast<UiRenderer*>(context)->draw(cmd, pass, w, h);
}

} // namespace

int main(int argc, char** argv) {
    bool smoke = false;
    bool smokeInput = false;
    for (int i = 1; i < argc; ++i) {
        if (std::strcmp(argv[i], "--smoke") == 0)
            smoke = true;
        else if (std::strcmp(argv[i], "--smoke-input") == 0)
            smokeInput = true;
        else {
            std::fprintf(stderr, "Uso: wild-native [--smoke | --smoke-input]\n");
            return 2;
        }
    }
    if (smoke && smokeInput) {
        std::fprintf(stderr, "ERROR: --smoke y --smoke-input son independientes\n");
        return 2;
    }

    App app;
    if (!initialize(app)) return 1;
    if (smokeInput) app.wildMenu.reduced = true;
    app.displayedMenu = app.wildMenu;
    bool running = true;
    bool resized = false;
    bool resizeObserved = false;
    unsigned submissions = 0;
    Uint32 initialWidth = 0, initialHeight = 0;
    const Uint64 start = SDL_GetTicks();
    Uint64 previous = start;
    float time = 0, yaw = 0, pitch = 0, zoom = 1;
    bool paused = false;
    bool showUI = true;
    bool drewUI = false;
    int inputPhase = 0;

    while (running) {
        SDL_Event event;
        while (SDL_PollEvent(&event)) {
            int logicalW = 0, logicalH = 0, pixelW = 0, pixelH = 0;
            if (!SDL_GetWindowSize(app.window, &logicalW, &logicalH) ||
                !SDL_GetWindowSizeInPixels(app.window, &pixelW, &pixelH)) {
                fail("tamaño de ventana");
                return 1;
            }
            if (pixelW > 0 && pixelH > 0) app.wildMenu.resize(pixelW, pixelH);
            if (event.type == SDL_EVENT_QUIT || event.type == SDL_EVENT_WINDOW_CLOSE_REQUESTED)
                running = false;
            if (event.type == SDL_EVENT_WINDOW_FOCUS_LOST) app.wildMenu.cancelPointer();
            if (event.type == SDL_EVENT_KEY_DOWN && event.key.key == SDLK_F2 && !event.key.repeat) {
                // Camera mode starts from the phase-2 pose. Complete any pending
                // transition so returning to UI restores the selected section.
                app.journey.finish();
                app.displayedMenu = app.wildMenu;
                showUI = !showUI;
                app.wildMenu.cancelPointer();
                if (showUI) {
                    yaw = 0;
                    pitch = 0;
                    zoom = 1;
                    paused = false;
                }
                continue;
            }
            if (showUI) {
                SDL_Event scaled = event;
                if (event.type == SDL_EVENT_MOUSE_MOTION) {
                    if (event.motion.which == SDL_TOUCH_MOUSEID) continue;
                    if (logicalW > 0 && logicalH > 0) {
                        scaled.motion.x *= float(pixelW) / logicalW;
                        scaled.motion.y *= float(pixelH) / logicalH;
                        scaled.motion.xrel *= float(pixelW) / logicalW;
                        scaled.motion.yrel *= float(pixelH) / logicalH;
                    }
                } else if (event.type == SDL_EVENT_MOUSE_BUTTON_DOWN ||
                           event.type == SDL_EVENT_MOUSE_BUTTON_UP) {
                    if (event.button.which == SDL_TOUCH_MOUSEID) continue;
                    if (logicalW > 0 && logicalH > 0) {
                        scaled.button.x *= float(pixelW) / logicalW;
                        scaled.button.y *= float(pixelH) / logicalH;
                    }
                } else if (event.type == SDL_EVENT_MOUSE_WHEEL) {
                    if (event.wheel.which == SDL_TOUCH_MOUSEID) continue;
                    if (logicalW > 0 && logicalH > 0) {
                        scaled.wheel.mouse_x *= float(pixelW) / logicalW;
                        scaled.wheel.mouse_y *= float(pixelH) / logicalH;
                    }
                }
                const double eventNow = double(SDL_GetTicks()) * .001;
                const WildTrip flight = app.journey.sample(eventNow);
                const bool escape = scaled.type == SDL_EVENT_KEY_DOWN && scaled.key.key == SDLK_ESCAPE;
                const bool pointerDown =
                    (scaled.type == SDL_EVENT_MOUSE_BUTTON_DOWN && scaled.button.button == SDL_BUTTON_LEFT) ||
                    scaled.type == SDL_EVENT_FINGER_DOWN;
                const bool activationKey = scaled.type == SDL_EVENT_KEY_DOWN && !scaled.key.repeat &&
                                           (scaled.key.key == SDLK_RETURN || scaled.key.key == SDLK_RETURN2 ||
                                            scaled.key.key == SDLK_SPACE);
                if (flight.moving && !escape) {
                    // Motion never skips a flight. A fresh press completes it,
                    // but neither that press nor its release activates a target.
                    if (pointerDown || activationKey) {
                        app.journey.finish();
                        app.wildMenu.cancelPointer();
                        app.displayedMenu = app.wildMenu;
                    }
                    continue;
                }
                const WildMenu beforeEvent = app.wildMenu;
                const std::string oldDoor = journeyDoor(app.wildMenu.screen);
                app.wildMenu.event(scaled);
                const std::string newDoor = journeyDoor(app.wildMenu.screen);
                if (newDoor != oldDoor) {
                    if (!flight.moving) app.displayedMenu = beforeEvent;
                    app.journey.go(newDoor, eventNow, app.wildMenu.reduced);
                }
                if (app.wildMenu.quit) running = false;
                continue;
            }
            if (event.type == SDL_EVENT_KEY_DOWN) {
                switch (event.key.key) {
                case SDLK_ESCAPE:
                    running = false;
                    break;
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
        if (smokeInput && inputPhase > 0) {
            const char* expected = inputPhase == 1 ? "biome" : inputPhase == 2 ? "home" : "help";
            if (!showUI || app.wildMenu.screen != expected) {
                std::fprintf(stderr, "ERROR smoke-input: fase %d esperaba %s, obtuvo %s\n", inputPhase,
                             expected, app.wildMenu.screen.c_str());
                return 1;
            }
        }
        const Uint64 now = SDL_GetTicks();
        const float dt = std::min(float(now - previous) * .001f, .1f);
        if (!showUI) {
            const bool* keys = SDL_GetKeyboardState(nullptr);
            yaw += (float(keys[SDL_SCANCODE_RIGHT]) - float(keys[SDL_SCANCODE_LEFT])) * .8f * dt;
            pitch = std::clamp(pitch + (float(keys[SDL_SCANCODE_UP]) - float(keys[SDL_SCANCODE_DOWN])) *
                                           .25f * dt,
                               -.2f, .4f);
        } else {
            yaw = 0;
            pitch = 0;
            zoom = 1;
        }
        if (!paused) time += dt;
        previous = now;
        if ((smoke || smokeInput) && SDL_GetTicks() - start > 20000) {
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

        const double journeyNow = double(now) * .001;
        WildTrip trip = app.journey.sample(journeyNow);
        if (!showUI) {
            // F2 camera controls operate from the unapproached phase-2 pose.
            trip = WildTrip{};
            trip.opacity = 1.f;
        }
        app.ui.begin();
        if (showUI) {
            app.wildMenu.resize(int(width), int(height));
            // The outgoing section remains visible until its dissolve ends.
            if (!trip.moving || !trip.departing) app.displayedMenu = app.wildMenu;
            app.displayedMenu.resize(int(width), int(height));
            app.displayedMenu.draw(app.ui, time);
            app.ui.fade(trip.opacity);
            if ((smoke || smokeInput) && app.ui.vertices.empty()) {
                SDL_SubmitGPUCommandBuffer(cmd);
                std::fprintf(stderr, "ERROR smoke: interfaz sin geometría\n");
                return 1;
            }
        }
        if (!app.uiRenderer.prepare(cmd, app.ui.vertices)) {
            const std::string original = SDL_GetError();
            SDL_SubmitGPUCommandBuffer(cmd);
            std::fprintf(stderr, "ERROR preparación de interfaz: %s\n", original.c_str());
            return 1;
        }
        const float sceneTime = app.wildMenu.reduced ? 0.f : time;
        if (!app.menu.draw(cmd, target, width, height, sceneTime, yaw, pitch, zoom, app.wildMenu.sun,
                           app.wildMenu.glow, app.wildMenu.fireflies, showUI ? drawOverlay : nullptr,
                           showUI ? &app.uiRenderer : nullptr, trip)) {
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
        drewUI |= showUI && !app.ui.vertices.empty();

        if (smokeInput) {
            if (inputPhase == 3) {
                if (!drewUI || app.ui.vertices.empty()) {
                    std::fprintf(stderr, "ERROR smoke-input: ayuda sin interfaz\n");
                    return 1;
                }
                if (!app.waitIdle()) return 1;
                std::printf("smoke-input=ok screen=help submissions=%u ui_vertices=%zu\n", submissions,
                            app.ui.vertices.size());
                return 0;
            }
            SDL_Event input{};
            const SDL_WindowID windowId = SDL_GetWindowID(app.window);
            if (inputPhase == 0) {
                int logicalW = 0, logicalH = 0;
                if (!SDL_GetWindowSize(app.window, &logicalW, &logicalH) || logicalW <= 0 || logicalH <= 0) {
                    fail("smoke-input tamaño lógico");
                    return 1;
                }
                const float logicalX = (.55f * width) * float(logicalW) / width;
                const float logicalY = (.418f * height) * float(logicalH) / height;
                input.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
                input.button.windowID = windowId;
                input.button.which = 0;
                input.button.button = SDL_BUTTON_LEFT;
                input.button.down = true;
                input.button.clicks = 1;
                input.button.x = logicalX;
                input.button.y = logicalY;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input ratón abajo");
                    return 1;
                }
                input.type = SDL_EVENT_MOUSE_BUTTON_UP;
                input.button.down = false;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input ratón arriba");
                    return 1;
                }
            } else if (inputPhase == 1) {
                input.type = SDL_EVENT_KEY_DOWN;
                input.key.windowID = windowId;
                input.key.key = SDLK_ESCAPE;
                input.key.scancode = SDL_SCANCODE_ESCAPE;
                input.key.down = true;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input Escape");
                    return 1;
                }
            } else {
                // Help's center is specified in physical pixels; SDL touch uses [0,1].
                const float side = std::min(44.f, std::min(float(width), float(height)) * .12f);
                const float helpX = float(width) - 12.f - side * .5f, helpY = 12.f + side * .5f;
                input.type = SDL_EVENT_FINGER_DOWN;
                input.tfinger.windowID = windowId;
                input.tfinger.touchID = 1;
                input.tfinger.fingerID = 1;
                input.tfinger.x = helpX / width;
                input.tfinger.y = helpY / height;
                input.tfinger.pressure = 1;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input toque abajo");
                    return 1;
                }
                input.type = SDL_EVENT_FINGER_UP;
                input.tfinger.pressure = 0;
                if (!SDL_PushEvent(&input)) {
                    fail("smoke-input toque arriba");
                    return 1;
                }
            }
            ++inputPhase;
        }

        if (smoke && submissions == 3) {
            if (!SDL_SetWindowSize(app.window, 1024, 640) || !SDL_SyncWindow(app.window)) {
                fail("smoke resize");
                return 1;
            }
            resized = true;
        }
        if (smoke && submissions >= 8 && resizeObserved && drewUI) {
            if (!app.waitIdle()) return 1;
            std::printf("submissions=%u ui_vertices=%zu smoke=ok\n", submissions, app.ui.vertices.size());
            return 0;
        }
    }
    if (smoke || smokeInput) {
        std::fprintf(stderr, "ERROR smoke: ventana cerrada antes de completar\n");
        return 1;
    }
    if (!app.waitIdle()) return 1;
    std::printf("submissions=%u\n", submissions);
    return 0;
}
