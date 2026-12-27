#define SDL_MAIN_HANDLED
#include <SDL3/SDL_main.h>
#include "slot-photo.h"
#include <cstdio>
#include <fstream>

namespace fs = std::filesystem;
namespace {
bool paint(SDL_GPUDevice *gpu, SDL_GPUTexture *world, SDL_FColor color) {
    SDL_GPUColorTargetInfo target{};
    target.texture = world;
    target.load_op = SDL_GPU_LOADOP_CLEAR;
    target.store_op = SDL_GPU_STOREOP_STORE;
    target.clear_color = color;
    auto *cmd = SDL_AcquireGPUCommandBuffer(gpu);
    if (!cmd) return false;
    auto *pass = SDL_BeginGPURenderPass(cmd, &target, 1, nullptr);
    if (!pass) {
        SDL_CancelGPUCommandBuffer(cmd);
        return false;
    }
    SDL_EndGPURenderPass(pass);
    return SDL_SubmitGPUCommandBuffer(cmd);
}

bool check(SDL_GPUDevice *gpu, SDL_GPUTexture *world, const fs::path &path) {
    SlotPhoto shot;
    if (!paint(gpu, world, {1, 0, 0, 0}) || !shot.record(gpu, world, 672, 288, false)) return false;
    // The next frame is already blue when the engine acknowledges the red one.
    if (!paint(gpu, world, {0, 0, 1, 1})) return false;
    if (shot.poll() || fs::exists(path)) return false;
    shot.confirm(path);
    const auto start = SDL_GetTicks();
    while (!shot.poll()) {
        if (SDL_GetTicks() - start > 10000) return false;
        SDL_Delay(1);
    }
    std::unique_ptr<SDL_Surface, decltype(&SDL_DestroySurface)> image(
        SDL_LoadPNG(path.u8string().c_str()), SDL_DestroySurface);
    if (!image || image->w != 256 || image->h != 144) return false;
    for (const int x : {0, 128, 255}) {
        Uint8 r, g, b, a;
        if (!SDL_ReadSurfacePixel(image.get(), x, 72, &r, &g, &b, &a) || r != 255 || g || b || a != 255)
            return false;
    }
    return true;
}
} // namespace

int main() {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_VIDEO)) return 1;
    auto *gpu = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC | SDL_GPU_SHADERFORMAT_SPIRV |
                                    SDL_GPU_SHADERFORMAT_MSL, false, nullptr);
    if (!gpu) {
        std::fprintf(stderr, "%s\n", SDL_GetError());
        SDL_Quit();
        return 1;
    }
    SDL_GPUTextureCreateInfo t{};
    t.type = SDL_GPU_TEXTURETYPE_2D;
    t.format = SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM;
    t.width = 672;
    t.height = 288;
    t.layer_count_or_depth = t.num_levels = 1;
    t.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET | SDL_GPU_TEXTUREUSAGE_SAMPLER;
    auto *world = SDL_CreateGPUTexture(gpu, &t);
    const auto root = fs::temp_directory_path() / ("wild-photo-" + std::to_string(SDL_GetTicksNS()));
    bool ok = false;
    if (world && fs::create_directory(root)) {
        const auto path = root / "preview.png";
        const auto save = root / "preview.json";
        std::ofstream(save) << "{}";
        const auto crop = wild::preview::crop(672, 288);
        ok = crop.x == 80 && crop.w == 512 && check(gpu, world, path);
        fs::remove(save);
        SlotPhoto deleted;
        if (ok && deleted.record(gpu, world, 672, 288, false)) {
            deleted.confirm(root / "deleted.png");
            deleted.finish();
            while (!deleted.poll()) SDL_Delay(1);
            ok = !fs::exists(root / "deleted.png");
        } else ok = false;
        fs::remove(path);
        fs::remove(root);
    }
    std::printf("slot photo %s %s\n", SDL_GetGPUDeviceDriver(gpu), ok ? "ok" : SDL_GetError());
    if (world) SDL_ReleaseGPUTexture(gpu, world);
    SDL_DestroyGPUDevice(gpu);
    SDL_Quit();
    return ok ? 0 : 1;
}
