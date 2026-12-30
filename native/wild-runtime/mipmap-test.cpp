#include <SDL3/SDL.h>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <vector>
// Record SDL dispatch without creating a GPU device. Keep checks enabled in Release.
static void requireCheck(bool ok) {
    if (!ok) {
        std::fputs("Unexpected SDL mipmap dispatch or extent\n", stderr);
        std::abort();
    }
}
static const char* driver;
static std::vector<SDL_GPUBlitInfo> calls;
static unsigned automatic;
#define SDL_GetGPUDeviceDriver(gpu) ((void)(gpu), driver)
#define SDL_strcasecmp(a,b) std::strcmp(a,b)
#define SDL_BlitGPUTexture(c,info) ((void)(c), calls.push_back(*(info)))
#define SDL_GenerateMipmapsForGPUTexture(c,t) ((void)(c), (void)(t), ++automatic)
#include "block-texture-sdl.h"
static void check(unsigned w, unsigned h, const char* backend) {
    driver=backend; automatic=0; calls.clear();
    auto* texture=reinterpret_cast<SDL_GPUTexture*>(uintptr_t(1));
    wild::texture::generateMipmaps2D(nullptr,nullptr,texture,{w,h});
    if (w==h || std::strcmp(driver,"vulkan")) {
        requireCheck(calls.empty() && automatic==(w>1 || h>1)); return;
    }
    requireCheck(!automatic);
    unsigned mip=0;
    for (const auto& b:calls) {
        requireCheck(b.source.texture==texture && b.destination.texture==texture);
        requireCheck(b.source.mip_level==mip && b.destination.mip_level==mip+1);
        requireCheck(b.filter==SDL_GPU_FILTER_LINEAR && !b.cycle);
        requireCheck(b.load_op==SDL_GPU_LOADOP_DONT_CARE);
        requireCheck(b.source.w==w && b.source.h==h && (w>1 || h>1));
        w=w>1 ? w/2 : 1; h=h>1 ? h/2 : 1;
        requireCheck(b.destination.w==w && b.destination.h==h);
        ++mip;
    }
    requireCheck(w==1 && h==1 && mip>0);
}
int main() {
    check(512,256,"vulkan"); requireCheck(calls.size()==9);
    check(256,512,"vulkan"); requireCheck(calls.size()==9);
    check(512,256,"direct3d12"); check(3,5,"metal");
    for (unsigned w=1;w<=128;w++)
        for (unsigned h=1;h<=128;h++) check(w,h,"vulkan");
    puts("PASS 16388 cases including 512x256, 256x512, D3D12 and Metal dispatch");
}
