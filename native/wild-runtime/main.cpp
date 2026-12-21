#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <windows.h>
#include <d3dcompiler.h>

#include <cstdio>
#include <cstring>
#include <string>

#include "landscape.h"

namespace {

bool fail(const char* operation) {
    std::fprintf(stderr, "ERROR %s: %s\n", operation, SDL_GetError());
    return false;
}

struct App {
    SDL_Window* window = nullptr;
    SDL_GPUDevice* gpu = nullptr;
    SDL_GPUGraphicsPipeline* pipeline = nullptr;
    SDL_GPUShader* vertex = nullptr;
    SDL_GPUShader* fragment = nullptr;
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
            if (pipeline) SDL_ReleaseGPUGraphicsPipeline(gpu, pipeline);
            if (vertex) SDL_ReleaseGPUShader(gpu, vertex);
            if (fragment) SDL_ReleaseGPUShader(gpu, fragment);
            if (claimed) SDL_ReleaseWindowFromGPUDevice(gpu, window);
            SDL_DestroyGPUDevice(gpu);
        }
        if (window) SDL_DestroyWindow(window);
        if (initialized) SDL_Quit();
    }
};

SDL_GPUShader* compileShader(SDL_GPUDevice* gpu, const char* entry,
                             const char* profile, SDL_GPUShaderStage stage,
                             Uint32 uniformCount) {
    ID3DBlob* code = nullptr;
    ID3DBlob* diagnostics = nullptr;
    HRESULT result = D3DCompile(landscapeShader, std::strlen(landscapeShader),
        "landscape.hlsl", nullptr, nullptr, entry, profile,
        D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &code, &diagnostics);
    if (FAILED(result)) {
        std::fprintf(stderr, "ERROR D3DCompile %s (0x%08lx): %s\n", entry,
            static_cast<unsigned long>(result), diagnostics
                ? static_cast<const char*>(diagnostics->GetBufferPointer())
                : "no compiler diagnostic");
        if (diagnostics) diagnostics->Release();
        if (code) code->Release();
        return nullptr;
    }
    if (diagnostics) diagnostics->Release();

    SDL_GPUShaderCreateInfo info{};
    info.code = static_cast<const Uint8*>(code->GetBufferPointer());
    info.code_size = code->GetBufferSize();
    info.entrypoint = entry;
    info.format = SDL_GPU_SHADERFORMAT_DXBC;
    info.stage = stage;
    info.num_uniform_buffers = uniformCount;
    SDL_GPUShader* output = SDL_CreateGPUShader(gpu, &info);
    code->Release();
    if (!output) fail("SDL_CreateGPUShader");
    return output;
}

bool initialize(App& app) {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_VIDEO)) return fail("SDL_Init");
    app.initialized = true;
    app.window = SDL_CreateWindow("Wild Guardians", 1280, 720,
        SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY);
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
        if (!error || !*error)
            SDL_SetError("No se pudo asociar la ventana al dispositivo D3D12");
        return fail("SDL_ClaimWindowForGPUDevice");
    }
    app.claimed = true;

    app.vertex = compileShader(app.gpu, "vs_main", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 0);
    if (!app.vertex) return false;
    app.fragment = compileShader(app.gpu, "ps_main", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1);
    if (!app.fragment) return false;

    SDL_GPUColorTargetDescription color{};
    color.format = SDL_GetGPUSwapchainTextureFormat(app.gpu, app.window);
    SDL_GPUGraphicsPipelineCreateInfo pipeline{};
    pipeline.vertex_shader = app.vertex;
    pipeline.fragment_shader = app.fragment;
    pipeline.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
    pipeline.target_info.color_target_descriptions = &color;
    pipeline.target_info.num_color_targets = 1;
    pipeline.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
    pipeline.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
    pipeline.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
    app.pipeline = SDL_CreateGPUGraphicsPipeline(app.gpu, &pipeline);
    return app.pipeline != nullptr || fail("SDL_CreateGPUGraphicsPipeline");
}

} // namespace

int main(int argc, char** argv) {
    bool smoke = false;
    for (int i = 1; i < argc; ++i) {
        if (std::strcmp(argv[i], "--smoke") == 0) smoke = true;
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

    while (running) {
        SDL_Event event;
        while (SDL_PollEvent(&event)) {
            if (event.type == SDL_EVENT_QUIT || event.type == SDL_EVENT_WINDOW_CLOSE_REQUESTED ||
                (event.type == SDL_EVENT_KEY_DOWN && event.key.key == SDLK_ESCAPE)) running = false;
        }
        if (!running) break;
        if (smoke && SDL_GetTicks() - start > 20000) {
            std::fprintf(stderr, "ERROR smoke: tiempo agotado\n");
            return 1;
        }
        if (SDL_GetWindowFlags(app.window) & SDL_WINDOW_MINIMIZED) {
            SDL_Delay(50);
            continue;
        }

        SDL_GPUCommandBuffer* cmd = SDL_AcquireGPUCommandBuffer(app.gpu);
        if (!cmd) { fail("SDL_AcquireGPUCommandBuffer"); return 1; }
        SDL_GPUTexture* target = nullptr;
        Uint32 width = 0, height = 0;
        if (!SDL_WaitAndAcquireGPUSwapchainTexture(cmd, app.window, &target, &width, &height)) {
            const std::string original = SDL_GetError();
            SDL_CancelGPUCommandBuffer(cmd);
            std::fprintf(stderr, "ERROR SDL_WaitAndAcquireGPUSwapchainTexture: %s\n", original.c_str());
            return 1;
        }
        if (!target) {
            if (!SDL_CancelGPUCommandBuffer(cmd)) { fail("SDL_CancelGPUCommandBuffer"); return 1; }
            SDL_Delay(16);
            continue;
        }
        if (!initialWidth) {
            initialWidth = width; initialHeight = height;
            std::printf("size_initial=%ux%u\n", width, height);
        }
        if (resized && (width != initialWidth || height != initialHeight) && !resizeObserved) {
            resizeObserved = true;
            std::printf("size_resized=%ux%u\n", width, height);
        }

        SDL_GPUColorTargetInfo color{};
        color.texture = target;
        color.load_op = SDL_GPU_LOADOP_CLEAR;
        color.store_op = SDL_GPU_STOREOP_STORE;
        color.clear_color = {0, 0, 0, 1};
        SDL_GPURenderPass* pass = SDL_BeginGPURenderPass(cmd, &color, 1, nullptr);
        if (!pass) {
            const std::string original = SDL_GetError();
            SDL_SubmitGPUCommandBuffer(cmd);
            std::fprintf(stderr, "ERROR SDL_BeginGPURenderPass: %s\n", original.c_str());
            return 1;
        }
        struct Uniform { float width, height, time, padding; };
        const Uniform uniforms{static_cast<float>(width), static_cast<float>(height),
            static_cast<float>(SDL_GetTicks() - start) / 1000.0f, 0};
        SDL_PushGPUFragmentUniformData(cmd, 0, &uniforms, sizeof(uniforms));
        SDL_BindGPUGraphicsPipeline(pass, app.pipeline);
        SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
        SDL_EndGPURenderPass(pass);
        if (!SDL_SubmitGPUCommandBuffer(cmd)) { fail("SDL_SubmitGPUCommandBuffer"); return 1; }
        ++submissions;

        if (smoke && submissions == 3) {
            if (!SDL_SetWindowSize(app.window, 1024, 640) || !SDL_SyncWindow(app.window)) {
                fail("smoke resize"); return 1;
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
