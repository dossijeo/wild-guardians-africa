#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <windows.h>
#include <d3dcompiler.h>
#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <vector>
#include "menu-renderer.h"

// Prueba del plate real: solo GPU offscreen. wild-menu.wgn debe estar junto al ejecutable.
namespace {
constexpr Uint32 W = 1672, H = 941;
// D3D12 exige filas alineadas a 256 bytes en ciertos dispositivos.
constexpr Uint32 PITCH_PIXELS = ((W * 4 + 255) / 256) * 64;
constexpr Uint32 BYTES = PITCH_PIXELS * H * 4;
static_assert(sizeof(MenuRenderer::Uniform) == 144, "uniforme plate incompatible");

struct Resources {
    SDL_GPUDevice* gpu = nullptr;
    SDL_GPUTexture* target = nullptr;
    SDL_GPUTransferBuffer* readback = nullptr;
    MenuRenderer renderer;
    bool initialized = false;
    ~Resources() {
        if (gpu) {
            SDL_WaitForGPUIdle(gpu);
            if (readback) SDL_ReleaseGPUTransferBuffer(gpu, readback);
            if (target) SDL_ReleaseGPUTexture(gpu, target);
            renderer.release();
            SDL_DestroyGPUDevice(gpu);
        }
        if (initialized) SDL_Quit();
    }
};
bool fail(const char* label) {
    std::fprintf(stderr, "ERROR %s: %s\n", label, SDL_GetError());
    return false;
}
bool capture(Resources& r, float time, std::vector<uint8_t>& out) {
    SDL_GPUCommandBuffer* cmd = SDL_AcquireGPUCommandBuffer(r.gpu);
    if (!cmd) return fail("adquirir command buffer");
    SDL_GPUColorTargetInfo color{};
    color.texture = r.target;
    color.load_op = SDL_GPU_LOADOP_CLEAR;
    color.store_op = SDL_GPU_STOREOP_STORE;
    color.clear_color = {0, 0, 0, 1};
    SDL_GPUDepthStencilTargetInfo z{};
    z.texture = r.renderer.depth;
    z.clear_depth = 1;
    z.load_op = SDL_GPU_LOADOP_CLEAR;
    z.store_op = SDL_GPU_STOREOP_DONT_CARE;
    z.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
    z.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
    SDL_GPURenderPass* pass = SDL_BeginGPURenderPass(cmd, &color, 1, &z);
    if (!pass) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail("iniciar render pass");
    }
    MenuRenderer::Uniform u{};
    u.viewport[0] = float(W);
    u.viewport[1] = float(H);
    u.viewport[2] = time;
    // Same plate path as draw(), without scaling or camera drift.
    r.renderer.plate(cmd, pass, u, 4, 1.f, 0.f, 0.f);
    SDL_EndGPURenderPass(pass);
    SDL_GPUCopyPass* copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy) {
        SDL_CancelGPUCommandBuffer(cmd);
        return fail("iniciar copy pass");
    }
    SDL_GPUTextureRegion source{};
    source.texture = r.target;
    source.w = W;
    source.h = H;
    source.d = 1;
    SDL_GPUTextureTransferInfo destination{};
    destination.transfer_buffer = r.readback;
    destination.pixels_per_row = PITCH_PIXELS;
    destination.rows_per_layer = H;
    SDL_DownloadFromGPUTexture(copy, &source, &destination);
    SDL_EndGPUCopyPass(copy);
    SDL_GPUFence* fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
    if (!fence) return fail("enviar y adquirir fence");
    const bool ready = SDL_WaitForGPUFences(r.gpu, true, &fence, 1);
    SDL_ReleaseGPUFence(r.gpu, fence);
    if (!ready) return fail("esperar readback");
    auto* data = static_cast<const uint8_t*>(SDL_MapGPUTransferBuffer(r.gpu, r.readback, false));
    if (!data) return fail("mapear readback");
    out.resize(size_t(W) * H * 4);
    for (Uint32 y = 0; y < H; ++y)
        std::memcpy(out.data() + size_t(y) * W * 4, data + size_t(y) * PITCH_PIXELS * 4, size_t(W) * 4);
    SDL_UnmapGPUTransferBuffer(r.gpu, r.readback);
    return true;
}
struct Region {
    const char* name;
    Uint32 x0, x1, y0, y1, minimum;
};
size_t changed(const std::vector<uint8_t>& a, const std::vector<uint8_t>& b, const Region& r) {
    size_t count = 0;
    for (Uint32 y = r.y0; y < r.y1; ++y)
        for (Uint32 x = r.x0; x < r.x1; ++x) {
            const size_t p = (size_t(y) * W + x) * 4;
            int diff = 0;
            for (int c = 0; c < 3; ++c)
                diff = std::max(diff, std::abs(int(a[p + c]) - int(b[p + c])));
            if (diff >= 2) ++count;
        }
    return count;
}
} // namespace
int main() {
    SDL_SetMainReady();
    Resources r;
    if (!SDL_Init(SDL_INIT_VIDEO)) {
        fail("SDL_Init");
        return 1;
    }
    r.initialized = true;
    r.gpu = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC, false, "direct3d12");
    if (!r.gpu) {
        fail("crear dispositivo D3D12");
        return 1;
    }
    const char* driver = SDL_GetGPUDeviceDriver(r.gpu);
    if (!driver || std::strcmp(driver, "direct3d12")) {
        std::fprintf(stderr, "ERROR se requiere D3D12; backend=%s\n", driver ? driver : "null");
        return 1;
    }
    WildAssets assets;
    if (!assets.load()) return 1;
    if (assets.textures[4].width != W || assets.textures[4].height != H) {
        std::fprintf(stderr, "ERROR valle esperado %ux%u, recibido %ux%u\n", W, H, assets.textures[4].width,
                     assets.textures[4].height);
        return 1;
    }
    if (!r.renderer.init(r.gpu, SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM, assets)) {
        fail("inicializar MenuRenderer");
        return 1;
    }
    if (!r.renderer.resizeDepth(W, H)) return 1;
    SDL_GPUTextureCreateInfo desc{};
    desc.type = SDL_GPU_TEXTURETYPE_2D;
    desc.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
    desc.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
    desc.width = W;
    desc.height = H;
    desc.layer_count_or_depth = 1;
    desc.num_levels = 1;
    desc.sample_count = SDL_GPU_SAMPLECOUNT_1;
    r.target = SDL_CreateGPUTexture(r.gpu, &desc);
    if (!r.target) {
        fail("crear destino RGBA");
        return 1;
    }
    SDL_GPUTransferBufferCreateInfo transfer{};
    transfer.usage = SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD;
    transfer.size = BYTES;
    r.readback = SDL_CreateGPUTransferBuffer(r.gpu, &transfer);
    if (!r.readback) {
        fail("crear readback");
        return 1;
    }
    std::vector<uint8_t> t0, t3, repeat;
    if (!capture(r, 0.f, t0) || !capture(r, 3.f, t3) || !capture(r, 0.f, repeat)) return 1;
    const Region all{"estabilidad", 0, W, 0, H, 0};
    const size_t unstable = changed(t0, repeat, all);
    std::printf("estabilidad cambios >=2 niveles=%zu\n", unstable);
    bool ok = unstable == 0; // 1 nivel de tolerancia por canal, sin golden de driver
    const std::array<Region, 3> regions{{{"aves", 1225, 1485, 290, 382, 16},
                                         {"cascadas", 1260, 1460, 472, 550, 64},
                                         {"bruma izquierda", 80, 510, 380, 460, 64}}};
    for (const auto& region : regions) {
        const size_t count = changed(t0, t3, region);
        std::printf("%s: %zu píxeles >=2 niveles (mínimo %u)\n", region.name, count, region.minimum);
        if (count < region.minimum) {
            std::fprintf(stderr, "ERROR animación insuficiente: %s\n", region.name);
            ok = false;
        }
    }
    if (unstable) std::fprintf(stderr, "ERROR repetición t=0 inestable\n");
    return ok ? 0 : 1;
}
