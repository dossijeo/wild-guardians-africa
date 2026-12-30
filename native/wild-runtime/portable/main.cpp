#include "../field-gamepad.h"
#include "launch.h"
#include "presentation.h"
#include "device.h"
#include <SDL3/SDL_main.h>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <memory>
#include <stdexcept>
#ifndef __ANDROID__
#include "capture.h"
#else
#include "android-session.h"
#include "frame-report.h"
#endif

#ifdef __ANDROID__
#include "touch-packet.h"
static std::atomic<Uint32> motionMarker{0};
extern "C" JNIEXPORT jboolean JNICALL
Java_game_wild_LauncherActivity_markTouchPacket(JNIEnv *, jclass, jboolean begin) {
    SDL_Event e{};
    e.type = motionMarker.load();
    if (!e.type) return JNI_FALSE;
    e.user.code = begin ? 1 : 0;
    return SDL_PushEvent(&e) ? JNI_TRUE : JNI_FALSE;
}
#endif

namespace {
using namespace wild::engine;
void check(bool valid) {
    if (!valid) throw std::runtime_error(SDL_GetError());
}

// Lifecycle events may originate off the SDL thread. Only publish intent here.
struct Lifecycle {
    std::atomic_bool background{false}, lowMemory{false}, terminating{false}, resetTime{false};
    static bool SDLCALL observe(void *data, SDL_Event *event) {
        auto &state = *static_cast<Lifecycle *>(data);
        switch (event->type) {
            case SDL_EVENT_WILL_ENTER_BACKGROUND:
                state.background.store(true);
                break;
            case SDL_EVENT_DID_ENTER_FOREGROUND:
                state.resetTime.store(true);
                state.background.store(false);
                break;
            case SDL_EVENT_LOW_MEMORY: state.lowMemory.store(true); break;
            case SDL_EVENT_TERMINATING: state.terminating.store(true); break;
        }
        return true;
    }
};

class Runtime {
    SDL_Window *window = nullptr;
    SDL_GPUDevice *device = nullptr;
    Lifecycle events;
    bool claimed = false, watching = false;
#ifdef __ANDROID__
    AndroidSession view;
#else
    Presentation view;
#endif

    void render(SDL_GPUCommandBuffer *cmd, SDL_GPUTexture *target, Uint32 width, Uint32 height) {
#ifdef __ANDROID__
        if (view.drawHome(cmd, target, width, height)) return;
#endif
        SDL_GPUColorTargetInfo color{};
        color.texture = target;
        color.load_op = SDL_GPU_LOADOP_CLEAR;
        color.store_op = SDL_GPU_STOREOP_STORE;
        color.clear_color = {0, 0, 0, 1};
        SDL_GPURenderPass *pass = SDL_BeginGPURenderPass(cmd, &color, 1, nullptr);
        check(pass != nullptr);
        view.draw(cmd, pass, int(width), int(height));
        SDL_EndGPURenderPass(pass);
    }

  public:
    ~Runtime() {
#ifdef __ANDROID__
        motionMarker.store(0);
#endif
        if (watching) SDL_RemoveEventWatch(Lifecycle::observe, &events);
        if (device) {
            SDL_WaitForGPUIdle(device);
            view.release();
            if (claimed) SDL_ReleaseWindowFromGPUDevice(device, window);
            SDL_DestroyGPUDevice(device);
        }
        if (window) SDL_DestroyWindow(window);
        wild::resource::publish({});
    }

    void run(Launch options) {
#ifndef __ANDROID__
        const auto started = SDL_GetTicksNS();
#endif
        wild::resource::publish(std::move(options.mount));
        watching = SDL_AddEventWatch(Lifecycle::observe, &events);
        check(watching);
        SDL_WindowFlags flags = SDL_WINDOW_VULKAN | SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY;
#ifdef __ANDROID__
        flags |= SDL_WINDOW_FULLSCREEN;
#endif
        window = SDL_CreateWindow("Wild Guardians Africa", 1280, 720, flags);
        check(window != nullptr);
        device = wild::gpu::createVulkan();
        check(device != nullptr);
#ifdef __ANDROID__
        // Android can finish entering full screen during swapchain creation.
        // Compare drawable pixels before and after the claim. Retry only here,
        // before any frame has been acquired, and bound retries during rotation.
        for (int attempt = 0; ; ++attempt) {
            int w = 0, h = 0, afterW = 0, afterH = 0;
            const bool known = SDL_GetWindowSizeInPixels(window, &w, &h);
            claimed = SDL_ClaimWindowForGPUDevice(device, window);
            check(claimed);
            if (attempt >= 2 || !known || !SDL_GetWindowSizeInPixels(window, &afterW, &afterH) ||
                afterW <= 0 || afterH <= 0 || (w == afterW && h == afterH))
                break;
            SDL_ReleaseWindowFromGPUDevice(device, window);
            claimed = false;
        }
#else
        claimed = SDL_ClaimWindowForGPUDevice(device, window);
        check(claimed);
#endif
        const auto format = SDL_GetGPUSwapchainTextureFormat(device, window);
        SDL_Log("Wild renderer %s, format %u", SDL_GetGPUDeviceDriver(device), unsigned(format));
        if (options.sessionTrace) SDL_SetLogPriority(SDL_LOG_CATEGORY_APPLICATION, SDL_LOG_PRIORITY_DEBUG);
#ifdef WILD_ASTC_TEXTURES
        if (options.sessionTrace) {
            SDL_SetBooleanProperty(SDL_GetGPUDeviceProperties(device), "wild.test.rgba", options.testRgba);
            for (unsigned k : {4u, 5u, 6u})
                SDL_LogDebug(SDL_LOG_CATEGORY_APPLICATION, "Wild ASTC %ux%u linear=%d srgb=%d", k, k,
                             wild::texture::canSampleAstc(device, k, false),
                             wild::texture::canSampleAstc(device, k, true));
        }
#endif
        view.open(device, format, options.biome, options.culture);
        auto previous = SDL_GetTicksNS();
        Uint64 first = 0;
#ifndef __ANDROID__
        int frames = 0;
        GestureCheck gestures;
#endif
        bool hidden = false;
#ifdef __ANDROID__
        bool paused = false;
        FrameReport report;
        TouchPacket touchPacket;
        const Uint32 marker = SDL_RegisterEvents(1);
        motionMarker.store(marker);
        const auto deliver = [&](SDL_Event &motion) { view.event(motion); };
        unsigned surfaceRetries = 0;
#endif
        FieldGamepad fieldPad;
        while (!events.terminating.load()) {
            SDL_Event e;
            while (SDL_PollEvent(&e)) {
#ifdef __ANDROID__
                if (touchPacket.handle(e, marker, deliver)) continue;
#endif
                fieldPad.device(e);
                if (e.type == SDL_EVENT_QUIT || e.type == SDL_EVENT_WINDOW_CLOSE_REQUESTED) return;
                if (e.type == SDL_EVENT_WINDOW_MINIMIZED || e.type == SDL_EVENT_WINDOW_HIDDEN) hidden = true;
                if (e.type == SDL_EVENT_WINDOW_RESTORED || e.type == SDL_EVENT_WINDOW_SHOWN) {
                    hidden = false;
                    events.resetTime.store(true);
                }
                if ((e.type == SDL_EVENT_KEY_DOWN || e.type == SDL_EVENT_KEY_UP) &&
                    e.key.scancode == SDL_SCANCODE_AC_BACK)
                    e.key.key = SDLK_ESCAPE;
                if (e.type != SDL_EVENT_LOW_MEMORY) view.event(e);
                if (view.exiting()) return;
            }
#ifdef __ANDROID__
            touchPacket.endPoll(deliver);
#endif
            if (events.lowMemory.exchange(false)) {
                SDL_Event pressure{};
                pressure.type = SDL_EVENT_LOW_MEMORY;
                view.event(pressure);
            }
#ifdef __ANDROID__
            if (paused != (hidden || events.background.load() || surfaceRetries > 0)) {
                report.reset();
                paused = !paused;
                view.suspend(paused);
            }
#endif
            if (hidden || events.background.load()) {
                SDL_WaitEventTimeout(nullptr, 100);
                continue;
            }

#ifdef __ANDROID__
            if (!view.drawable()) {
                report.reset();
                SDL_WaitEventTimeout(nullptr, 16);
                continue;
            }
            const bool trace = options.sessionTrace && view.exploring();
            if (options.sessionTrace && !trace) report.reset();
            const auto beforeAcquire = trace ? SDL_GetTicksNS() : 0;
            Uint64 beforeDraw = 0;
#endif
            SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(device);
            check(cmd != nullptr);
            SDL_GPUTexture *target = nullptr;
            Uint32 width = 0, height = 0;
            if (!SDL_WaitAndAcquireGPUSwapchainTexture(cmd, window, &target, &width, &height)) {
                std::string error = SDL_GetError();
                [[maybe_unused]] const bool cancelled = SDL_CancelGPUCommandBuffer(cmd);
#ifdef __ANDROID__
                // The previous Android surface can still own the native window
                // for the first acquire after resume. Let SDL recreate it on
                // a fresh command buffer without advancing the simulation.
                if (cancelled && !target && events.resetTime.load() && surfaceRetries < 3 &&
                    error.find("VK_ERROR_NATIVE_WINDOW_IN_USE_KHR") != std::string::npos) {
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Retrying window acquisition after resume (%u)",
                                ++surfaceRetries);
                    if (!paused) {
                        paused = true;
                        view.suspend(true);
                    }
                    report.reset();
                    SDL_WaitEventTimeout(nullptr, 16 * surfaceRetries);
                    continue;
                }
#endif
                throw std::runtime_error(error);
            }
            if (!target || !width || !height) {
                check(SDL_SubmitGPUCommandBuffer(cmd));
                SDL_Delay(8);
                continue;
            }
            const auto now = SDL_GetTicksNS();
#ifdef __ANDROID__
            surfaceRetries = 0;
#endif
            float dt = events.resetTime.exchange(false) ? 0.f : std::min(.1f, float(now - previous) * 1e-9f);
            previous = now;
            try {
#ifndef __ANDROID__
                if (options.automated) {
                    dt = 1.f / 30.f;
                    if (view.exploring()) gestures.step(view, frames);
                }
#endif
                view.prepare(cmd, int(width), int(height), dt);
#ifdef __ANDROID__
                if (trace) beforeDraw = SDL_GetTicksNS();
#endif
                render(cmd, target, width, height);
            } catch (...) {
                // SDL requires submission once the swapchain image is acquired.
                SDL_SubmitGPUCommandBuffer(cmd);
                throw;
            }
#ifdef __ANDROID__
            const auto beforeSubmit = trace ? SDL_GetTicksNS() : 0;
#endif
            check(SDL_SubmitGPUCommandBuffer(cmd));
#ifdef __ANDROID__
            if (trace && view.exploring()) {
                FrameSample sample;
                sample.endNs = SDL_GetTicksNS();
                sample.width = width;
                sample.height = height;
                sample.acquireNs = now - beforeAcquire;
                sample.prepareNs = beforeSubmit - now;
                sample.submitNs = sample.endNs - beforeSubmit;
                if (sample.prepareNs > 50000000)
                    SDL_LogDebug(SDL_LOG_CATEGORY_APPLICATION, "WG_SLOW_RECORD prepare_ms=%.3f draw_ms=%.3f",
                                 (beforeDraw - now) / 1e6, (beforeSubmit - beforeDraw) / 1e6);
                report.push(sample, [&] { return view.stats(); });
            }
            view.submitted();
#endif
            if (!view.exploring()) continue;
            if (!first) {
                first = now;
#ifdef __ANDROID__
                SDL_Log("Wild campaign frame %ux%u", width, height);
#else
                SDL_Log("Wild exploration %ux%u after %.1f ms", width, height, (first - started) / 1e6);
#endif
            }
#ifndef __ANDROID__
            if (options.automated && ++frames >= options.frames) {
                const auto stats = view.stats();
                std::printf("Vulkan %u x %u frames=%d span_ms=%.3f pages=%u+%u loads=%u errors=%u\n",
                        width, height, frames, (now - first) / 1e6, stats.basePages,
                        stats.detailPages, stats.loads, stats.errors);
                if (stats.errors) throw std::runtime_error("Geometry streaming failed");
                if (!options.capture.empty())
                    captureScene(device, format, width, height, options.capture, view);
                return;
            }
#endif
        }
    }
};
} // namespace

int main(int argc, char **argv) {
#ifdef __ANDROID__
    SDL_SetHint(SDL_HINT_ORIENTATIONS, "LandscapeLeft LandscapeRight");
    SDL_SetHint(SDL_HINT_ANDROID_ALLOW_RECREATE_ACTIVITY, "1");
    SDL_SetHint(SDL_HINT_ANDROID_TRAP_BACK_BUTTON, "1");
#endif
    SDL_SetHint(SDL_HINT_TOUCH_MOUSE_EVENTS, "0");
    SDL_SetHint(SDL_HINT_MOUSE_TOUCH_EVENTS, "0");
    if (!SDL_Init(SDL_INIT_VIDEO)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "SDL initialization failed: %s", SDL_GetError());
        return 1;
    }
#ifdef __ANDROID__
    if (!SDL_InitSubSystem(SDL_INIT_AUDIO)) SDL_Log("Audio unavailable: %s", SDL_GetError());
#endif
    int result = 0;
    try {
        Runtime runtime;
        runtime.run(Launch(argc, argv));
    } catch (const std::exception &error) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Wild Vulkan: %s", error.what());
#ifdef __ANDROID__
        SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Wild Guardians Africa", error.what(), nullptr);
#endif
        result = 1;
    }
    SDL_Quit();
    return result;
}
