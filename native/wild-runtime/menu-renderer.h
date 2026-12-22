#pragma once

#include "assets.h"
#include "menu-shaders.h"
#include "journey.h"
#include <d3dcompiler.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>

// GPU resources belong to the renderer and must be released before its device.
struct MenuRenderer {
    SDL_GPUDevice* gpu = nullptr;
    SDL_GPUBuffer *vertices = nullptr, *indices = nullptr;
    std::array<SDL_GPUTexture*, 6> textures{};
    SDL_GPUTexture* depth = nullptr;
    SDL_GPUSampler* sampler = nullptr;
    SDL_GPUGraphicsPipeline *meshPipeline = nullptr, *platePipeline = nullptr, *groundPipeline = nullptr,
                            *glowPipeline = nullptr;
    uint32_t indexCount = 0, depthWidth = 0, depthHeight = 0;
    std::array<std::array<float, 2>, 6> sizes{};

    void release() {
        if (!gpu) return;
        if (depth) SDL_ReleaseGPUTexture(gpu, depth);
        if (vertices) SDL_ReleaseGPUBuffer(gpu, vertices);
        if (indices) SDL_ReleaseGPUBuffer(gpu, indices);
        for (auto* t : textures)
            if (t) SDL_ReleaseGPUTexture(gpu, t);
        if (sampler) SDL_ReleaseGPUSampler(gpu, sampler);
        if (meshPipeline) SDL_ReleaseGPUGraphicsPipeline(gpu, meshPipeline);
        if (platePipeline) SDL_ReleaseGPUGraphicsPipeline(gpu, platePipeline);
        if (groundPipeline) SDL_ReleaseGPUGraphicsPipeline(gpu, groundPipeline);
        if (glowPipeline) SDL_ReleaseGPUGraphicsPipeline(gpu, glowPipeline);
        gpu = nullptr;
    }

    static SDL_GPUShader* shader(SDL_GPUDevice* dev, const char* entry, const char* profile,
                                 SDL_GPUShaderStage stage, Uint32 uniforms, Uint32 samplers) {
        ID3DBlob *code = nullptr, *diag = nullptr;
        const HRESULT result =
            D3DCompile(menuShaders, std::strlen(menuShaders), "menu.hlsl", nullptr, nullptr, entry, profile,
                       D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &code, &diag);
        if (FAILED(result)) {
            std::fprintf(stderr, "ERROR shader %s: %s\n", entry,
                         diag ? static_cast<const char*>(diag->GetBufferPointer()) : "D3DCompile failed");
            if (diag) diag->Release();
            if (code) code->Release();
            return nullptr;
        }
        if (diag) diag->Release();
        SDL_GPUShaderCreateInfo info{};
        info.code = static_cast<const Uint8*>(code->GetBufferPointer());
        info.code_size = code->GetBufferSize();
        info.entrypoint = entry;
        info.format = SDL_GPU_SHADERFORMAT_DXBC;
        info.stage = stage;
        info.num_uniform_buffers = uniforms;
        info.num_samplers = samplers;
        auto* output = SDL_CreateGPUShader(dev, &info);
        code->Release();
        return output;
    }

    bool init(SDL_GPUDevice* dev, SDL_GPUTextureFormat targetFormat, const WildAssets& a) {
        gpu = dev;
        indexCount = a.indexCount;
        SDL_GPUBufferCreateInfo bc{};
        bc.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
        bc.size = static_cast<Uint32>(a.vertices.size());
        vertices = SDL_CreateGPUBuffer(gpu, &bc);
        bc.usage = SDL_GPU_BUFFERUSAGE_INDEX;
        bc.size = static_cast<Uint32>(a.indices.size());
        indices = SDL_CreateGPUBuffer(gpu, &bc);
        if (!vertices || !indices) return false;
        uint64_t bytes = a.vertices.size() + a.indices.size();
        for (size_t i = 0; i < textures.size(); ++i) {
            const auto& src = a.textures[i];
            sizes[i] = {float(src.width), float(src.height)};
            SDL_GPUTextureCreateInfo tc{};
            tc.type = SDL_GPU_TEXTURETYPE_2D;
            tc.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
            tc.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER | SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
            tc.width = src.width;
            tc.height = src.height;
            tc.layer_count_or_depth = 1;
            tc.num_levels = 1;
            for (Uint32 dim = std::max(src.width, src.height); dim > 1; dim >>= 1)
                ++tc.num_levels;
            tc.sample_count = SDL_GPU_SAMPLECOUNT_1;
            textures[i] = SDL_CreateGPUTexture(gpu, &tc);
            if (!textures[i]) return false;
            bytes += src.pixels.size();
        }
        if (bytes > UINT32_MAX) {
            SDL_SetError("Paquete de texturas demasiado grande");
            return false;
        }
        SDL_GPUTransferBufferCreateInfo transferInfo{};
        transferInfo.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        transferInfo.size = static_cast<Uint32>(bytes);
        SDL_GPUTransferBuffer* transfer = SDL_CreateGPUTransferBuffer(gpu, &transferInfo);
        if (!transfer) return false;
        auto* mapped = static_cast<uint8_t*>(SDL_MapGPUTransferBuffer(gpu, transfer, false));
        if (!mapped) {
            SDL_ReleaseGPUTransferBuffer(gpu, transfer);
            return false;
        }
        size_t cursor = 0;
        auto pack = [&](const std::vector<uint8_t>& v) {
            size_t offset = cursor;
            std::memcpy(mapped + cursor, v.data(), v.size());
            cursor += v.size();
            return Uint32(offset);
        };
        Uint32 vertexOffset = pack(a.vertices), indexOffset = pack(a.indices);
        std::array<Uint32, 6> textureOffsets{};
        for (size_t i = 0; i < textures.size(); ++i)
            textureOffsets[i] = pack(a.textures[i].pixels);
        SDL_UnmapGPUTransferBuffer(gpu, transfer);
        SDL_GPUCommandBuffer* cmd = SDL_AcquireGPUCommandBuffer(gpu);
        if (!cmd) {
            SDL_ReleaseGPUTransferBuffer(gpu, transfer);
            return false;
        }
        SDL_GPUCopyPass* copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) {
            SDL_CancelGPUCommandBuffer(cmd);
            SDL_ReleaseGPUTransferBuffer(gpu, transfer);
            return false;
        }
        SDL_GPUTransferBufferLocation source{transfer, vertexOffset};
        SDL_GPUBufferRegion region{vertices, 0, static_cast<Uint32>(a.vertices.size())};
        SDL_UploadToGPUBuffer(copy, &source, &region, false);
        source.offset = indexOffset;
        region = {indices, 0, static_cast<Uint32>(a.indices.size())};
        SDL_UploadToGPUBuffer(copy, &source, &region, false);
        for (size_t i = 0; i < textures.size(); ++i) {
            SDL_GPUTextureTransferInfo ti{};
            ti.transfer_buffer = transfer;
            ti.offset = textureOffsets[i];
            ti.pixels_per_row = a.textures[i].width;
            ti.rows_per_layer = a.textures[i].height;
            SDL_GPUTextureRegion tr{};
            tr.texture = textures[i];
            tr.w = a.textures[i].width;
            tr.h = a.textures[i].height;
            tr.d = 1;
            SDL_UploadToGPUTexture(copy, &ti, &tr, false);
        }
        SDL_EndGPUCopyPass(copy);
        for (auto* t : textures)
            SDL_GenerateMipmapsForGPUTexture(cmd, t);
        const bool submitted = SDL_SubmitGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        if (!submitted) return false;
        SDL_GPUSamplerCreateInfo si{};
        si.min_filter = si.mag_filter = SDL_GPU_FILTER_LINEAR;
        si.mipmap_mode = SDL_GPU_SAMPLERMIPMAPMODE_LINEAR;
        si.address_mode_u = si.address_mode_v = si.address_mode_w = SDL_GPU_SAMPLERADDRESSMODE_CLAMP_TO_EDGE;
        si.max_lod = 20;
        sampler = SDL_CreateGPUSampler(gpu, &si);
        if (!sampler) return false;
        return createPipelines(targetFormat);
    }

    bool createPipelines(SDL_GPUTextureFormat format) {
        SDL_GPUShader* mv = shader(gpu, "meshVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0);
        SDL_GPUShader* mp = shader(gpu, "meshPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 3);
        SDL_GPUShader* pv = shader(gpu, "screenVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 0, 0);
        SDL_GPUShader* pp = shader(gpu, "platePS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1);
        SDL_GPUShader* gv = shader(gpu, "groundVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0);
        SDL_GPUShader* gp = shader(gpu, "groundPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1);
        SDL_GPUShader* lv = shader(gpu, "glowVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0);
        SDL_GPUShader* lp = shader(gpu, "glowPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0);
        if (mv && mp && pv && pp && gv && gp && lv && lp) {
            SDL_GPUColorTargetDescription color{};
            color.format = format;
            SDL_GPUGraphicsPipelineCreateInfo pc{};
            pc.vertex_shader = mv;
            pc.fragment_shader = mp;
            pc.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
            pc.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
            pc.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
            pc.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
            SDL_GPUVertexBufferDescription vb{};
            vb.slot = 0;
            vb.pitch = 32;
            vb.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
            SDL_GPUVertexAttribute va[3] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},
                                            {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
                                            {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24}};
            pc.vertex_input_state = {&vb, 1, va, 3};
            pc.depth_stencil_state.enable_depth_test = true;
            pc.depth_stencil_state.enable_depth_write = true;
            pc.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
            pc.target_info.color_target_descriptions = &color;
            pc.target_info.num_color_targets = 1;
            pc.target_info.has_depth_stencil_target = true;
            pc.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
            meshPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &pc);
            pc.vertex_shader = pv;
            pc.fragment_shader = pp;
            pc.vertex_input_state = {};
            pc.depth_stencil_state = {};
            color.blend_state.enable_blend = true;
            color.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
            color.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
            color.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
            color.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
            color.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
            color.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
            platePipeline = SDL_CreateGPUGraphicsPipeline(gpu, &pc);
            pc.vertex_shader = gv;
            pc.fragment_shader = gp;
            pc.depth_stencil_state.enable_depth_test = true;
            pc.depth_stencil_state.enable_depth_write = true;
            pc.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
            groundPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &pc);
            pc.vertex_shader = lv;
            pc.fragment_shader = lp;
            pc.depth_stencil_state.enable_depth_write = false;
            color.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
            glowPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &pc);
        }
        if (mv) SDL_ReleaseGPUShader(gpu, mv);
        if (mp) SDL_ReleaseGPUShader(gpu, mp);
        if (pv) SDL_ReleaseGPUShader(gpu, pv);
        if (pp) SDL_ReleaseGPUShader(gpu, pp);
        if (gv) SDL_ReleaseGPUShader(gpu, gv);
        if (gp) SDL_ReleaseGPUShader(gpu, gp);
        if (lv) SDL_ReleaseGPUShader(gpu, lv);
        if (lp) SDL_ReleaseGPUShader(gpu, lp);
        return meshPipeline && platePipeline && groundPipeline && glowPipeline;
    }

    bool resizeDepth(Uint32 w, Uint32 h) {
        if (depth && w == depthWidth && h == depthHeight) return true;
        if (depth) SDL_ReleaseGPUTexture(gpu, depth);
        depth = nullptr;
        depthWidth = depthHeight = 0;
        SDL_GPUTextureCreateInfo t{};
        t.type = SDL_GPU_TEXTURETYPE_2D;
        t.format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
        t.usage = SDL_GPU_TEXTUREUSAGE_DEPTH_STENCIL_TARGET;
        t.width = w;
        t.height = h;
        t.layer_count_or_depth = 1;
        t.num_levels = 1;
        t.sample_count = SDL_GPU_SAMPLECOUNT_1;
        depth = SDL_CreateGPUTexture(gpu, &t);
        if (!depth) return false;
        depthWidth = w;
        depthHeight = h;
        return true;
    }

    struct V3 {
        float x, y, z;
    };
    static V3 sub(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
    static float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
    static V3 cross(V3 a, V3 b) {
        return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
    }
    static V3 unit(V3 v) {
        float l = std::sqrt(dot(v, v));
        return {v.x / l, v.y / l, v.z / l};
    }
    struct Matrix {
        float x[16]{};
    };
    static Matrix multiply(const Matrix& a, const Matrix& b) {
        Matrix c;
        for (int col = 0; col < 4; ++col)
            for (int row = 0; row < 4; ++row)
                for (int k = 0; k < 4; ++k)
                    c.x[col * 4 + row] += a.x[k * 4 + row] * b.x[col * 4 + k];
        return c;
    }
    static V3 doorPosition(const std::string& door) {
        if (door == "continue") return {.091f, 8.567f, -1.746f};
        if (door == "options") return {.162f, 4.866f, 1.646f};
        if (door == "library") return {.154f, 2.996f, 1.176f};
        if (door == "exit") return {.085f, 1.015f, 1.127f};
        return {.14f, 7.02f, 1.09f};
    }
    static Matrix camera(float width, float height, float time, float yaw, float pitch, float zoom, V3& eye,
                         const WildTrip& trip) {
        const float aspect = width / height;
        const float distance =
            10.f / (2 * std::tan(16.f * 3.14159265f / 180.f) * std::min(.652f, aspect * 1.03f)) * zoom;
        const float t = std::clamp(trip.progress, 0.f, 1.f);
        const V3 door = doorPosition(trip.door);
        const float y = 4.85f + (door.y - 4.85f) * t;
        const float drift = std::sin(time * .5f) * .021f;
        const float end = height > width ? 11.8f : 10.2f;
        eye = {distance * (.014f + drift + std::sin(yaw)) * (1 - t) + (door.x + .72f) * t + trip.sway,
               y + distance * (.115f + pitch) * (1 - t) + .65f * t + .38f * trip.arc,
               distance * std::cos(yaw) * (1 - t) + (door.z + end) * t + .68f * trip.arc};
        // Preserve the phase-3 free-camera behavior while the journey is home.
        if (t == 0 && (yaw != 0 || pitch != 0 || zoom != 1)) {
            const float theta = yaw + .014f + drift;
            eye = {distance * std::sin(theta), 4.85f + distance * (.115f + pitch),
                   distance * std::cos(theta)};
        }
        const V3 target = {door.x * t + trip.sway * .18f, y, door.z * t};
        V3 forward = unit(sub(target, eye)), right = unit(cross(forward, {0, 1, 0})),
           up = cross(right, forward);
        Matrix view;
        view.x[0] = right.x;
        view.x[4] = right.y;
        view.x[8] = right.z;
        view.x[12] = -dot(right, eye);
        view.x[1] = up.x;
        view.x[5] = up.y;
        view.x[9] = up.z;
        view.x[13] = -dot(up, eye);
        view.x[2] = forward.x;
        view.x[6] = forward.y;
        view.x[10] = forward.z;
        view.x[14] = -dot(forward, eye);
        view.x[15] = 1;
        Matrix projection;
        float f = 1 / std::tan(16.f * 3.14159265f / 180.f), nearZ = .03f, farZ = 500;
        projection.x[0] = f / aspect;
        projection.x[5] = f;
        projection.x[10] = farZ / (farZ - nearZ);
        projection.x[8] = -.035f * (1 - t);
        projection.x[9] = -.115f * (1 - t);
        projection.x[11] = 1;
        projection.x[14] = -nearZ * farZ / (farZ - nearZ);
        return multiply(projection, view);
    }

    // Four animated positions are computed once per frame and shared by the
    // mesh fragment shader and the matching depth-tested glow sprites.
    static std::array<std::array<float, 4>, 4> fireflyLights(float time) {
        static constexpr float edge[] = {3.94f, 3.91f, 3.49f, 3.09f,  3.31f,  2.84f,  2.29f,
                                         2.30f, 2.39f, 2.22f, 1.64f,  1.68f,  1.55f,  1.18f,
                                         .96f,  -.13f, -.66f, -1.35f, -1.21f, -1.63f, -2.f};
        std::array<std::array<float, 4>, 4> lights{};
        for (size_t i = 0; i < lights.size(); ++i) {
            const float phase = float(i) * 2.399963f;
            const float y = 1.27f + float(i) * 2.32f + .43f * std::sin(time * .64f + phase);
            const float level = std::floor(y * 2);
            const int index = std::clamp(int(level), 0, 19);
            const float fraction = std::clamp(y * 2 - level, 0.f, 1.f);
            const float terrace = edge[index] + fraction * (edge[index + 1] - edge[index]);
            const float radius = 1.85f - y * .083f;
            const float pulse = .5f + .5f * std::sin(phase + time * (1.9f + float(i % 4) * .24f));
            lights[i] = {radius * std::sin(phase + time * .47f) + .3f * std::cos(time * .55f + phase), y,
                         terrace + .84f + .48f * std::sin(phase + time * .72f), .23f + .77f * pulse * pulse};
        }
        return lights;
    }

    struct Uniform {
        float viewport[4], image[4], eye[4], flies[4][4], plateMotion[4], lamp[4];
    };

    // Shared by the game and the offscreen atmosphere test. Preserve the
    // caller's viewport, eye, lights and lamp when updating the plate fields.
    void plate(SDL_GPUCommandBuffer* cmd, SDL_GPURenderPass* pass, Uniform& uniform, size_t i, float scale,
               float dx, float dy) {
        uniform.image[0] = sizes[i][0];
        uniform.image[1] = sizes[i][1];
        uniform.image[2] = scale;
        uniform.image[3] = i == 4 ? 1.f : 0.f;
        uniform.plateMotion[0] = dx;
        uniform.plateMotion[1] = dy;
        SDL_PushGPUFragmentUniformData(cmd, 0, &uniform, sizeof(uniform));
        SDL_GPUTextureSamplerBinding binding{textures[i], sampler};
        SDL_BindGPUGraphicsPipeline(pass, platePipeline);
        SDL_BindGPUFragmentSamplers(pass, 0, &binding, 1);
        SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
    }
    using Overlay = void (*)(void*, SDL_GPUCommandBuffer*, SDL_GPURenderPass*, Uint32, Uint32);
    bool draw(SDL_GPUCommandBuffer* cmd, SDL_GPUTexture* target, Uint32 width, Uint32 height, float time,
              float yaw, float pitch, float zoom, float sun, float glow, bool firefliesEnabled,
              Overlay overlay, void* overlayContext, const WildTrip& trip, float firePower, int quality, bool overlayOnly = false
#ifdef WILD_VALIDATION_PROFILE_ONLY
              , bool omitMenu3d = false
#endif
              ) {
        if (!resizeDepth(width, height)) return false;
        SDL_GPUColorTargetInfo color{};
        color.texture = target;
        color.load_op = SDL_GPU_LOADOP_CLEAR;
        color.store_op = SDL_GPU_STOREOP_STORE;
        color.clear_color = {0, 0, 0, 1};
        SDL_GPUDepthStencilTargetInfo z{};
        z.texture = depth;
        z.clear_depth = 1;
        z.load_op = SDL_GPU_LOADOP_CLEAR;
        z.store_op = SDL_GPU_STOREOP_DONT_CARE;
        z.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
        z.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
        SDL_GPURenderPass* pass = SDL_BeginGPURenderPass(cmd, &color, 1, &z);
        if (!pass) return false;
        if (overlayOnly && overlay) {
            overlay(overlayContext, cmd, pass, width, height);
            SDL_EndGPURenderPass(pass);
            return true;
        }
        V3 eye;
        Matrix vp = camera(float(width), float(height), time, yaw, pitch, zoom, eye, trip);
        Uniform uniform{};
        auto fireflies = fireflyLights(time);
        const V3 selected = doorPosition(trip.door);
        if (trip.arc > 0) {
            fireflies[0][0] += (selected.x + std::sin(time * 2) * .82f - fireflies[0][0]) * trip.arc;
            fireflies[0][1] += (selected.y + .3f + std::cos(time * 2) * .42f - fireflies[0][1]) * trip.arc;
            fireflies[0][2] += (selected.z + 1.6f - fireflies[0][2]) * trip.arc;
        }
        std::memcpy(uniform.flies, fireflies.data(), sizeof(uniform.flies));
        uniform.viewport[0] = float(width);
        uniform.viewport[1] = float(height);
        uniform.viewport[2] = time;
        uniform.viewport[3] = sun; uniform.plateMotion[2] = firePower/1.15f; uniform.plateMotion[3]=quality==0?.85f:quality==2?-.4f:0.f;
        uniform.eye[0] = eye.x;
        uniform.eye[1] = eye.y;
        uniform.eye[2] = eye.z;
        uniform.eye[3] = firefliesEnabled ? 1.f : 0.f;
        uniform.lamp[0] = selected.x;
        uniform.lamp[1] = selected.y;
        uniform.lamp[2] = selected.z + 2.f;
        uniform.lamp[3] = (trip.door.empty() || trip.door == "new" ? 1.f : -1.f) * glow;

        plate(cmd, pass, uniform, 4, 1.035f + .14f * trip.progress,
              std::sin(time * .08f) * .012f + trip.sway * .018f, -trip.progress * .045f);
#ifdef WILD_VALIDATION_PROFILE_ONLY
        if (!omitMenu3d) {
#endif
        struct VertexUniform {
            Matrix matrix;
            float params[4];
            float flies[4][4];
            float tripParams[4];
        } vertexUniform{};
        vertexUniform.matrix = vp;
        vertexUniform.params[0] = time;
        vertexUniform.params[1] = glow;
        vertexUniform.params[2] = float(height) / width;
        vertexUniform.params[3] = 1 / std::tan(16.f * 3.14159265f / 180.f);
        std::memcpy(vertexUniform.flies, fireflies.data(), sizeof(vertexUniform.flies));
        vertexUniform.tripParams[0] = std::clamp(trip.progress, 0.f, 1.f);
        vertexUniform.tripParams[1]=firePower/1.15f; SDL_PushGPUVertexUniformData(cmd, 0, &vertexUniform, sizeof(vertexUniform));
        SDL_GPUTextureSamplerBinding ground{textures[3], sampler};
        SDL_BindGPUGraphicsPipeline(pass, groundPipeline);
        SDL_BindGPUFragmentSamplers(pass, 0, &ground, 1);
        SDL_DrawGPUPrimitives(pass, 6, 1, 0, 0);
        SDL_PushGPUFragmentUniformData(cmd, 0, &uniform, sizeof(uniform));
        SDL_GPUTextureSamplerBinding material[3] = {
            {textures[0], sampler}, {textures[1], sampler}, {textures[2], sampler}};
        SDL_GPUBufferBinding vb{vertices, 0}, ib{indices, 0};
        SDL_BindGPUGraphicsPipeline(pass, meshPipeline);
        SDL_BindGPUVertexBuffers(pass, 0, &vb, 1);
        SDL_BindGPUIndexBuffer(pass, &ib, SDL_GPU_INDEXELEMENTSIZE_32BIT);
        SDL_BindGPUFragmentSamplers(pass, 0, material, 3);
        SDL_DrawGPUIndexedPrimitives(pass, indexCount, 1, 0, 0, 0);
        SDL_BindGPUGraphicsPipeline(pass, glowPipeline);
        SDL_DrawGPUPrimitives(pass, 6, firefliesEnabled ? (quality==0 ? 25 : quality==2 ? 65 : 49) : 6, 0, 0);
#ifdef WILD_VALIDATION_PROFILE_ONLY
        }
#endif
        plate(cmd, pass, uniform, 5, 1.05f + 3.5f * trip.progress,
              std::sin(time * .11f + .8f) * .018f - trip.sway * .32f,
              std::sin(time * .09f) * .008f - trip.progress * .55f);
        if (overlay) overlay(overlayContext, cmd, pass, width, height);
        SDL_EndGPURenderPass(pass);
        return true;
    }
};
