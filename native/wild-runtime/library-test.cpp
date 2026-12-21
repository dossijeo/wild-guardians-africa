#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <windows.h>
#include <d3dcompiler.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <set>
#include <string>
#include "wild-ui.h"
#include "ui-renderer.h"
#include "labs.h"
#include "media.h"

// CTest must place the same wild-ui.wgu, labs package and media directory
// alongside this executable and set SDL_AUDIO_DRIVER=dummy. No swapchain.
namespace {
constexpr Uint32 W = 640, H = 360;
constexpr auto FORMAT = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
struct Resources {
    SDL_GPUDevice *gpu = nullptr;
    SDL_GPUTexture *color = nullptr;
    SDL_GPUTexture *depth = nullptr;
    WildUI ui;
    UiRenderer uiRenderer;
    WildLabs labs;
    WildMedia media;
    bool sdl = false;
    ~Resources() {
        if (gpu) {
            SDL_WaitForGPUIdle(gpu);
            labs.release();
            media.release();
            uiRenderer.release();
            if (depth)
                SDL_ReleaseGPUTexture(gpu, depth);
            if (color)
                SDL_ReleaseGPUTexture(gpu, color);
            SDL_DestroyGPUDevice(gpu);
        }
        if (sdl)
            SDL_Quit();
    }
};
bool fail(const char *operation, const std::string &detail = {}) {
    std::fprintf(stderr, "ERROR %s: %s%s%s\n", operation, SDL_GetError(), detail.empty() ? "" : " · ",
                 detail.c_str());
    return false;
}
void key(WildLabs &viewer, SDL_Keycode code) {
    SDL_Event e{};
    e.type = SDL_EVENT_KEY_DOWN;
    e.key.key = code;
    viewer.event(e);
}
void key(WildMedia &viewer, SDL_Keycode code) {
    SDL_Event e{};
    e.type = SDL_EVENT_KEY_DOWN;
    e.key.key = code;
    viewer.event(e);
}
// Hash actual UI vertex data, so a change of scene/choice must change the
// rendered caption rather than merely returning success from prepare().
uint64_t uiHash(const WildUI &ui) {
    uint64_t hash = 1469598103934665603ull;
    for (const auto &v : ui.vertices) {
        const float fields[] = {v.x, v.y, v.u, v.v};
        for (float field : fields) {
            uint32_t bits;
            std::memcpy(&bits, &field, sizeof(bits));
            hash ^= bits;
            hash *= 1099511628211ull;
        }
    }
    return hash;
}
bool frame(Resources &r, bool lab, bool requireUI, uint64_t *signature = nullptr) {
    r.ui.begin();
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(r.gpu);
    if (!cmd)
        return fail("adquirir command buffer");
    const bool prepared =
        lab ? r.labs.prepare(cmd, r.ui, W, H, .20f) : r.media.prepare(cmd, r.ui, W, H, .20f);
    if (!prepared) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail(lab ? "preparar laboratorio" : "preparar cinemática", lab ? r.labs.error : r.media.error);
    }
    if (requireUI && r.ui.vertices.empty()) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail(lab ? "interfaz vacía del laboratorio" : "interfaz vacía de escena");
    }
    if (signature)
        *signature = uiHash(r.ui);
    if (!r.uiRenderer.prepare(cmd, r.ui.vertices)) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail("preparar interfaz");
    }
    SDL_GPUColorTargetInfo color{};
    color.texture = r.color;
    color.load_op = SDL_GPU_LOADOP_CLEAR;
    color.store_op = SDL_GPU_STOREOP_STORE;
    color.clear_color = {0, 0, 0, 1};
    SDL_GPUDepthStencilTargetInfo depth{};
    depth.texture = r.depth;
    depth.clear_depth = 1;
    depth.load_op = SDL_GPU_LOADOP_CLEAR;
    depth.store_op = SDL_GPU_STOREOP_DONT_CARE;
    depth.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
    depth.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
    SDL_GPURenderPass *pass = SDL_BeginGPURenderPass(cmd, &color, 1, &depth);
    if (!pass) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail("iniciar render pass");
    }
    if (lab)
        r.labs.draw(cmd, pass, W, H);
    else
        r.media.draw(cmd, pass, W, H);
    r.uiRenderer.draw(cmd, pass, W, H);
    SDL_EndGPURenderPass(pass);
    if (!SDL_SubmitGPUCommandBuffer(cmd))
        return fail("enviar frame");
    // Each viewer may retire resources on the next prepare/open.
    if (!SDL_WaitForGPUIdle(r.gpu))
        return fail("esperar GPU idle");
    return true;
}
bool labCycle(Resources &r, const char *id, int count, bool english) {
    if (!r.labs.open(id, english) || !r.labs.active)
        return fail("abrir laboratorio", r.labs.error);
    // Freeze crop growth so UI signatures measure selection, not elapsed time.
    key(r.labs, SDLK_SPACE);
    std::set<uint64_t> seen;
    uint64_t first = 0;
    for (int i = 0; i < count; ++i) {
        uint64_t signature = 0;
        if (!frame(r, true, true, &signature) || !r.labs.active || !r.labs.error.empty())
            return fail("dibujar selección del laboratorio", r.labs.error);
        if (!i)
            first = signature;
        seen.insert(signature);
        key(r.labs, SDLK_RIGHT);
    }
    uint64_t wrapped = 0;
    if (!frame(r, true, true, &wrapped) || !r.labs.active)
        return fail("volver al primer elemento");
    if (seen.size() != size_t(count) || wrapped != first) {
        std::fprintf(stderr, "ERROR ciclo %s %s: %zu/%d firmas, vuelta %s\n", id, english ? "EN" : "ES",
                     seen.size(), count, wrapped == first ? "sí" : "no");
        return false;
    }
    key(r.labs, SDLK_ESCAPE);
    if (r.labs.active || !r.labs.error.empty())
        return fail("cerrar laboratorio", r.labs.error);
    if (!SDL_WaitForGPUIdle(r.gpu))
        return fail("GPU idle tras laboratorio");
    std::printf("laboratorio %s %s: %d selecciones y retorno OK\n", id, english ? "EN" : "ES", count);
    return true;
}
// The subtitle panel is the first sprite. Its glyphs precede the navigation buttons.
bool centeredCaption(const WildUI &ui) {
    const auto &panel = ui.vertices.front();
    float top = H, bottom = 0, textTop = H, textBottom = 0;
    for (const auto &v : ui.vertices) {
        if (v.u0 == panel.u0 && v.v0 == panel.v0) {
            if (textBottom > 0)
                break;
            top = std::min(top, v.y);
            bottom = std::max(bottom, v.y);
        } else {
            textTop = std::min(textTop, v.y);
            textBottom = std::max(textBottom, v.y);
        }
    }
    // Accents, descenders and fitting a long line can change the visible ink bounds.
    const float above = textTop - top, below = bottom - textBottom;
    if (above >= 8 && below >= 8 && std::abs(above - below) <= 4)
        return true;
    std::fprintf(stderr, "ERROR subtitle padding: top %.2f px, bottom %.2f px\n", above, below);
    return false;
}
bool actCycle(Resources &r, int act, bool english) {
    if (!r.media.open(act, english) || !r.media.active)
        return fail("abrir acto", r.media.error);
    std::set<uint64_t> seen;
    // 0.40 synthetic seconds reaches the normal input fade, not voice duration.
    if (!frame(r, false, true) || !frame(r, false, true))
        return false;
    for (int scene = 0; scene < 5; ++scene) {
        uint64_t signature = 0;
        if (!frame(r, false, true, &signature) || !r.media.active || !r.media.error.empty())
            return fail("dibujar escena", r.media.error);
        if (!centeredCaption(r.ui))
            return false;
        if (!seen.insert(signature).second) {
            std::fprintf(stderr, "ERROR acto %d %s: escena %d repite interfaz\n", act, english ? "EN" : "ES",
                         scene + 1);
            return false;
        }
        key(r.media, SDLK_RIGHT);
        // Two frames finish outgoing; the second may set loadPending or close.
        if (!frame(r, false, false) || !frame(r, false, false))
            return false;
        if (scene < 4) {
            if (!r.media.active || !r.media.error.empty())
                return fail("transición de escena", r.media.error);
            // Next frame resolves loadPending, then complete the entrance fade.
            if (!frame(r, false, true) || !frame(r, false, true))
                return false;
        } else if (r.media.active || !r.media.error.empty()) {
            return fail("el acto no cerró tras la quinta escena", r.media.error);
        }
    }
    if (!SDL_WaitForGPUIdle(r.gpu))
        return fail("GPU idle tras acto");
    std::printf("acto %d %s: 5 escenas y cierre OK\n", act, english ? "EN" : "ES");
    return true;
}
} // namespace
int main() {
    SDL_SetMainReady();
    Resources r;
    if (!SDL_Init(SDL_INIT_VIDEO)) {
        fail("SDL_Init");
        return 1;
    }
    r.sdl = true;
    r.gpu = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC, false, "direct3d12");
    if (!r.gpu) {
        fail("crear dispositivo D3D12");
        return 1;
    }
    const char *driver = SDL_GetGPUDeviceDriver(r.gpu);
    if (!driver || std::strcmp(driver, "direct3d12")) {
        fail("backend distinto de D3D12");
        return 1;
    }
    if (!r.ui.load()) {
        fail("cargar atlas de UI");
        return 1;
    }
    if (!r.uiRenderer.init(r.gpu, FORMAT, r.ui.pixels.data(), r.ui.width, r.ui.height)) {
        fail("crear renderer de UI");
        return 1;
    }
    SDL_GPUTextureCreateInfo color{};
    color.type = SDL_GPU_TEXTURETYPE_2D;
    color.format = FORMAT;
    color.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
    color.width = W;
    color.height = H;
    color.layer_count_or_depth = 1;
    color.num_levels = 1;
    color.sample_count = SDL_GPU_SAMPLECOUNT_1;
    r.color = SDL_CreateGPUTexture(r.gpu, &color);
    SDL_GPUTextureCreateInfo depth = color;
    depth.format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    depth.usage = SDL_GPU_TEXTUREUSAGE_DEPTH_STENCIL_TARGET;
    r.depth = SDL_CreateGPUTexture(r.gpu, &depth);
    if (!r.color || !r.depth) {
        fail("crear destino offscreen");
        return 1;
    }
    if (!r.labs.init(r.gpu, FORMAT)) {
        fail("inicializar laboratorios", r.labs.error);
        return 1;
    }
    if (!r.media.init(r.gpu, FORMAT)) {
        fail("inicializar media", r.media.error);
        return 1;
    }
    r.media.settings(false, 0.f, 0.f, false); // silent, but the timeline remains live
    for (bool english : {false, true}) {
        if (!labCycle(r, "crops", 8, english) || !labCycle(r, "destruction", 5, english) ||
            !labCycle(r, "walls", 5, english))
            return 1;
        for (int act = 1; act <= 10; ++act)
            if (!actCycle(r, act, english))
                return 1;
    }
    if (!SDL_WaitForGPUIdle(r.gpu)) {
        fail("GPU idle final");
        return 1;
    }
    std::puts("library offscreen OK: ES/EN, 3 labs, 10 acts");
    return 0;
}
