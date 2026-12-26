#include "../wild-ui.h"
#include "../hud-header.h"
#include "ui-pass.h"
#include "sky-pass.h"
#include "../world-scene.h"
#include "shaders.h"
#include <emscripten/emscripten.h>
#include <emscripten/html5_webgpu.h>
#include <cstdio>
#include <memory>

namespace {
constexpr unsigned panoramaSize = 2048 * 1024 * 4;
struct Screen {
    WildUI ui;
    wild::webgpu::UiPass pass;
    wild::webgpu::SkyPass sky;
    bool skyReady = false;
    WGPUDevice device = nullptr;
    WGPUSurface surface = nullptr;
    WGPUTextureFormat format{};
    unsigned width = 0, height = 0;
    bool open(bool bgra, const uint8_t *pixels, unsigned w, unsigned h) {
        device = emscripten_webgpu_get_device();
        if (!device)
            return false;
        format = bgra ? WGPUTextureFormat_BGRA8Unorm : WGPUTextureFormat_RGBA8Unorm;
        if (!pass.init(device, format, vertexSource, fragmentSource, pixels, w, h))
            return false;
        const auto instance = wgpuCreateInstance(nullptr);
        if (!instance)
            return false;
        WGPUSurfaceDescriptorFromCanvasHTMLSelector html{};
        html.chain.sType = WGPUSType_SurfaceDescriptorFromCanvasHTMLSelector;
        html.selector = "#wild";
        WGPUSurfaceDescriptor sd{};
        sd.nextInChain = &html.chain;
        surface = wgpuInstanceCreateSurface(instance, &sd);
        wgpuInstanceRelease(instance);
        return surface != nullptr;
    }
    bool submit(unsigned w, unsigned h, const UiVertex *v, size_t n,
                const wild::WorldScene *scene = nullptr) {
        if (!w || !h || w > 8192 || h > 8192)
            return false;
        if (w != width || h != height) {
            WGPUSurfaceConfiguration cfg{};
            cfg.device = device;
            cfg.width = w;
            cfg.height = h;
            cfg.presentMode = WGPUPresentMode_Fifo;
            cfg.usage = WGPUTextureUsage_RenderAttachment;
            cfg.format = format;
            wgpuSurfaceConfigure(surface, &cfg);
            width = w;
            height = h;
        }
        WGPUSurfaceTexture next{};
        wgpuSurfaceGetCurrentTexture(surface, &next);
        if (!next.texture)
            return false;
        auto target = wgpuTextureCreateView(next.texture, nullptr);
        bool drawn = target && pass.draw(target, w, h, v, n, [&](WGPURenderPassEncoder encoder) {
            return !scene || !skyReady || sky.encode(encoder, *scene);
        });
        if (target)
            wgpuTextureViewRelease(target);
        wgpuTextureRelease(next.texture);
        return drawn;
    }
    ~Screen() {
        sky.release();
        pass.release();
        if (surface)
            wgpuSurfaceRelease(surface);
        if (device)
            wgpuDeviceRelease(device);
    }
};
std::unique_ptr<Screen> screen;
std::unique_ptr<uint8_t[]> upload;
size_t bytes = 0;
} // namespace

extern "C" {
EMSCRIPTEN_KEEPALIVE uint8_t *wildReserve(unsigned n) {
    upload.reset();
    bytes = 0;
    if ((screen && (screen->skyReady || n != 2 * panoramaSize)) || n < 20 || n > 100u * 1024 * 1024)
        return nullptr;
    upload.reset(new (std::nothrow) uint8_t[n]);
    if (upload)
        bytes = n;
    return upload.get();
}
EMSCRIPTEN_KEEPALIVE int wildOpen(int bgra) {
    if (screen || !upload)
        return 0;
    auto data = std::move(upload);
    auto s = std::make_unique<Screen>();
    auto &ui = s->ui;
    const char *names[] = {"white", "hud-clock", "hud-money", "hud-days"};
    auto report = [](const char *format, auto... args) {
        if constexpr (sizeof...(args) == 0)
            std::fputs(format, stderr);
        else
            std::fprintf(stderr, format, args...);
    };
    const auto *rgba = ui.parseAtlas(data.get(), bytes, names, report);
    if (!rgba || !s->open(bgra, rgba, ui.width, ui.height))
        return 0;
    screen = std::move(s);
    return 1;
}
EMSCRIPTEN_KEEPALIVE int wildSky() {
    if (!screen || screen->skyReady || !upload || bytes != 2 * panoramaSize)
        return 0;
    auto data = std::move(upload);
    screen->skyReady = screen->sky.init(screen->device, screen->format, skyVertex, skyFragment, data.get(),
                                        data.get() + panoramaSize);
    return screen->skyReady;
}
EMSCRIPTEN_KEEPALIVE int wildDraw(unsigned width, unsigned height, int day, double time, int money,
                                  int english, float x, float y, float z) {
    if (!screen || width < 128 || width > 8192 || height < 64 || height > 8192 || day < 1 ||
        !std::isfinite(time))
        return 0;
    wild::WorldScene scene{};
    if (!wild::setWorldView(scene, x, y, z, width, height))
        return 0;
    scene.eyeNight[3] = wild::worldNight(time, day);
    auto &ui = screen->ui;
    ui.begin();
    drawHudHeader(ui, width, height, day, time, money, english != 0);
    return screen->submit(width, height, ui.vertices.data(), ui.vertices.size(), &scene);
}
EMSCRIPTEN_KEEPALIVE void wildClose() {
    upload.reset();
    screen.reset();
}
#ifdef WILD_WEB_PROBE
// Pixel contract for the shared HLSL shaders, independent of atlas artwork.
EMSCRIPTEN_KEEPALIVE int wildProbe(int bgra) {
    if (screen)
        return 0;
    Screen probe;
    constexpr unsigned char pixels[] = {238, 174, 79, 255, 46,  174, 130, 128,
                                        134, 80,  60, 255, 150, 108, 32,  255};
    if (!probe.open(bgra, pixels, 2, 2))
        return 0;
    auto v = [](float x, float y) {
        return UiVertex{16 + 288 * x, 16 + 148 * y, x, y, 1, 1, 1, 1, 0, 0, 1, 1};
    };
    const UiVertex quad[] = {v(0, 0), v(0, 1), v(1, 1), v(1, 1), v(1, 0), v(0, 0)};
    return probe.submit(320, 180, quad, 6);
}
#endif
}
