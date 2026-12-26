#include "../wild-ui.h"
#include "../hud-header.h"
#include "ui-pass.h"
#include "sky-pass.h"
#include "../world-camera.h"
#include "../ground-grid.h"
#include "terrain-pass.h"
#include <array>
#include "shaders.h"
#include <emscripten/emscripten.h>
#include <emscripten/html5_webgpu.h>
#include <cstdio>
#include <memory>

namespace {
constexpr unsigned panoramaSize = 2048 * 1024 * 4;
constexpr unsigned groundBytes = 1024 * 1024 * 4, grid = 49 * 49, tileBytes = (2 + 4 * grid) * sizeof(float);
struct Screen {
    WildUI ui;
    wild::webgpu::UiPass pass;
    wild::webgpu::SkyPass sky;
    wild::webgpu::TerrainPass terrain;
    bool skyReady = false, terrainReady = false;
    float focus[3]{}, bounds[4]{};
    unsigned biome = 0;
    bool loadGround(unsigned index, float x, float z, uint8_t *src, size_t size) {
        if (index >= 6 || !skyReady || terrainReady || !std::isfinite(x) || !std::isfinite(z) ||
            size <= groundBytes || (size - groundBytes) % tileBytes || size > groundBytes + 25 * tileBytes)
            return false;
        const unsigned count = (size - groundBytes) / tileBytes;
        std::vector<wild::GroundVertex> vertices;
        std::vector<uint32_t> indices;
        vertices.reserve(count * grid);
        indices.reserve(count * 48 * 48 * 6);
        float nearest = std::numeric_limits<float>::max();
        bounds[0] = bounds[1] = nearest;
        bounds[2] = bounds[3] = -nearest;
        std::array<float, tileBytes / sizeof(float)> tile;
        for (unsigned j = 0; j < count; ++j) {
            std::memcpy(tile.data(), src + groundBytes + j * tileBytes, tileBytes);
            for (float v : tile)
                if (!std::isfinite(v))
                    return false;
            for (int k = 0; k < 2; k++)
                if (std::abs(tile[k]) > 1000000 || tile[k] != std::trunc(tile[k]))
                    return false;
            const int cx = int(tile[0]), cz = int(tile[1]);
            const float *heights = tile.data() + 2;
            wild::groundIndices(indices, vertices.size());
            for (int row = 0; row < 49; ++row)
                for (int col = 0; col < 49; ++col) {
                    auto v = wild::groundVertex(cx, cz, col, row, heights, heights + grid);
                    wild::groundUV(v, index);
                    vertices.push_back(v);
                    const float d = (v.x - x) * (v.x - x) + (v.z - z) * (v.z - z);
                    if (d < nearest) {
                        nearest = d;
                        focus[0] = x;
                        focus[1] = v.y;
                        focus[2] = z;
                    }
                }
            bounds[0] = std::min(bounds[0], float(cx * 48 - 24));
            bounds[1] = std::min(bounds[1], float(cz * 48 - 24));
            bounds[2] = std::max(bounds[2], float(cx * 48 + 24));
            bounds[3] = std::max(bounds[3], float(cz * 48 + 24));
        }
        if (nearest > 1)
            return false;
        biome = index;
        terrainReady = terrain.init(device, format, terrainVertex, terrainFragment, sky.dayView(),
                                    sky.nightView(), sky.skySampler(), src, 1024, 1024, vertices.data(),
                                    vertices.size(), indices.data(), indices.size());
        return terrainReady;
    }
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
    bool submit(unsigned w, unsigned h, const UiVertex *v, size_t n, const wild::WorldScene *scene = nullptr,
                const float *vp = nullptr) {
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
            return !scene || !skyReady ||
                   (sky.encode(encoder, *scene) && (!vp || terrain.encode(encoder, *scene, vp)));
        });
        if (target)
            wgpuTextureViewRelease(target);
        wgpuTextureRelease(next.texture);
        return drawn;
    }
    ~Screen() {
        terrain.release();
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
    if (screen && (screen->terrainReady || (!screen->skyReady && n != 2 * panoramaSize) ||
                   (screen->skyReady &&
                    (n <= groundBytes || n > groundBytes + 25 * tileBytes || (n - groundBytes) % tileBytes))))
        return nullptr;
    if (n < 20 || n > 100u * 1024 * 1024)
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
EMSCRIPTEN_KEEPALIVE int wildTerrain(unsigned index, float x, float z) {
    if (!screen || !upload)
        return 0;
    auto data = std::move(upload);
    return screen->loadGround(index, x, z, data.get(), bytes);
}
EMSCRIPTEN_KEEPALIVE int wildDraw(unsigned width, unsigned height, int day, double time, int money,
                                  int english, float x, float y, float z) {
    if (!screen || width < 128 || width > 8192 || height < 64 || height > 8192 || day < 1 ||
        !std::isfinite(time))
        return 0;
    wild::WorldScene scene{};
    scene.eyeNight[3] = wild::worldNight(time, day);
    float vp[16];
    if (screen->terrainReady) {
        const auto *focus = screen->focus;
        if (!wild::worldView(focus[0], focus[1], focus[2], std::atan2(-x, -z),
                             std::atan2(-y, std::hypot(x, z)), 38, width, height, scene, vp))
            return 0;
        scene.visual[1] = float(screen->biome);
        scene.visual[2] = float(width);
        scene.visual[3] = float(height);
        wild::setGroundFog(scene, screen->biome);
        std::copy_n(screen->bounds, 4, scene.bounds);
    } else if (!wild::setWorldView(scene, x, y, z, width, height))
        return 0;
    auto &ui = screen->ui;
    ui.begin();
    drawHudHeader(ui, width, height, day, time, money, english != 0);
    return screen->submit(width, height, ui.vertices.data(), ui.vertices.size(), &scene,
                          screen->terrainReady ? vp : nullptr);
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
