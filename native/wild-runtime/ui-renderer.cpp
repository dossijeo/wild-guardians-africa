#include "ui-renderer.h"
#include "ui-pipeline.h"
#include <cstdio>
#include "shader-library.h"
#include "gpu-options.h"
#include <string>

namespace {

SDL_GPUShader *createShader(SDL_GPUDevice *gpu, const char *entry, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers) {
    return wild::shaders::create(gpu, "ui", entry,
                                 stage, uniforms, samplers);
}
} // namespace

bool UiRenderer::createPipeline(SDL_GPUTextureFormat format, bool alsoMenu) {
    SDL_GPUShader *vs = createShader(gpu_, "vs_main", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0);
    if (!vs)
        return false;
    SDL_GPUShader *ps = createShader(gpu_, pencil_ ? "pencil_ps" : "ps_main",
                                SDL_GPU_SHADERSTAGE_FRAGMENT, pencil_ ? 2 : 1, 1);
    if (!ps) {
        SDL_ReleaseGPUShader(gpu_, vs);
        return false;
    }
    auto desc = wild::ui::description(format);
    desc.info.vertex_shader = vs;
    desc.info.fragment_shader = ps;
    if (alsoMenu)
        menuPipeline_ = wild::gpu::createPipeline(gpu_, &desc.info);
    wild::gpu::presentationTarget(gpu_, desc.info);
    pipeline_ = wild::gpu::createPipeline(gpu_, &desc.info);
    SDL_ReleaseGPUShader(gpu_, vs);
    SDL_ReleaseGPUShader(gpu_, ps);
    return pipeline_ && (!alsoMenu || menuPipeline_);
}
