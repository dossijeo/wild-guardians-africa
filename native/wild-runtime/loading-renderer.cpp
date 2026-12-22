#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "loading-renderer.h"
#include "loading-shaders.h"
#include "growth-sample.h"
#include <d3dcompiler.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <vector>

namespace {
struct V3 {
    float x, y, z;
};
struct Matrix {
    float x[16]{};
};
float dot(V3 a, V3 b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}
V3 sub(V3 a, V3 b) {
    return {a.x - b.x, a.y - b.y, a.z - b.z};
}
V3 cross(V3 a, V3 b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
V3 unit(V3 v) {
    float l = std::sqrt(dot(v, v));
    return l > 1e-8f ? V3{v.x / l, v.y / l, v.z / l} : V3{0, 1, 0};
}
Matrix multiply(const Matrix &a, const Matrix &b) {
    Matrix c;
    for (int x = 0; x < 4; x++)
        for (int y = 0; y < 4; y++)
            for (int k = 0; k < 4; k++)
                c.x[x * 4 + y] += a.x[k * 4 + y] * b.x[x * 4 + k];
    return c;
}
Matrix camera(const GardenFrame &f, float aspect) {
    float portrait = aspect < .8f ? 1.65f : 1.f, vertical = aspect < .8f ? 1.45f : 1.f;
    float a = f.angle, s = std::sin(a), c = std::cos(a), trip = std::clamp(f.transition, 0.f, 1.f);
    if (f.reduced)
        trip = 0;
    trip = trip * trip * (3 - 2 * trip);
    V3 eye = {(4.8f * c + 6.4f * s) * portrait, 3.1f * vertical + trip * 12.f,
              (6.4f * c - 4.8f * s) * portrait};
    V3 look = {0, 1.15f + trip * 27.f, 0};
    V3 forward = unit(sub(look, eye)), right = unit(cross(forward, {0, 1, 0})), up = cross(right, forward);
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
    Matrix p;
    const float nearZ = .1f, farZ = 80.f, k = 1 / std::tan(20.f * 3.14159265f / 180.f);
    p.x[0] = k / aspect;
    p.x[5] = k;
    p.x[10] = farZ / (farZ - nearZ);
    p.x[11] = 1;
    p.x[14] = -nearZ * farZ / (farZ - nearZ);
    return multiply(p, view);
}
SDL_GPUShader *compile(SDL_GPUDevice *gpu, const char *entry, const char *profile, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers) {
    ID3DBlob *code = nullptr;
    ID3DBlob *diag = nullptr;
    HRESULT r = D3DCompile(loadingShaders, std::strlen(loadingShaders), "loading.hlsl", nullptr, nullptr,
                           entry, profile, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &code, &diag);
    if (FAILED(r)) {
        std::fprintf(stderr, "ERROR shader carga %s: %s\n", entry,
                     diag ? static_cast<const char *>(diag->GetBufferPointer()) : "D3DCompile");
        if (diag)
            diag->Release();
        if (code)
            code->Release();
        SDL_SetError("No se pudo compilar el shader de carga");
        return nullptr;
    }
    if (diag)
        diag->Release();
    SDL_GPUShaderCreateInfo info{};
    info.code = static_cast<const Uint8 *>(code->GetBufferPointer());
    info.code_size = code->GetBufferSize();
    info.entrypoint = entry;
    info.format = SDL_GPU_SHADERFORMAT_DXBC;
    info.stage = stage;
    info.num_uniform_buffers = uniforms;
    info.num_samplers = samplers;
    auto *out = SDL_CreateGPUShader(gpu, &info);
    code->Release();
    return out;
}
bool readBytes(const std::filesystem::path &path, std::vector<uint8_t> &out, size_t maximum) {
    std::ifstream f(path, std::ios::binary | std::ios::ate);
    if (!f)
        return false;
    const auto len = f.tellg();
    if (len < 0 || static_cast<uint64_t>(len) > maximum)
        return false;
    f.seekg(0);
    out.resize(static_cast<size_t>(len));
    return bool(f.read(reinterpret_cast<char *>(out.data()), static_cast<std::streamsize>(out.size())));
}
} // namespace

struct LoadingRenderer::Impl {
    struct Mesh {
        Uint32 texture = 0, vcount = 0, icount = 0, voffset = 0, ioffset = 0;
    };
    struct Texture {
        Uint32 w = 0, h = 0, offset = 0, size = 0;
        SDL_GPUTexture *gpu = nullptr;
    };
    SDL_GPUDevice *gpu = nullptr;
    SDL_GPUTextureFormat format{};
    SDL_GPUBuffer *vertices = nullptr, *indices = nullptr, *bridgeVertices = nullptr,
                  *bridgeIndices = nullptr;
    std::array<Mesh, 5> meshes{};
    std::array<Mesh, 4> bridges{};
    std::array<float, 5> heights{}, radii{};
    std::vector<Texture> textures;
    SDL_GPUSampler *sampler = nullptr;
    SDL_GPUTexture *color = nullptr, *depth = nullptr;
    Uint32 width = 0, height = 0;
    SDL_GPUGraphicsPipeline *sky = nullptr, *ground = nullptr, *plants = nullptr, *bridgePipeline = nullptr,
                            *sparkles = nullptr, *screen = nullptr;
    bool loaded = false, prepared = false;
    bool load();
    bool loadMorph();
    bool pipelines();
    bool resize(Uint32, Uint32);
    void destroy();
};

bool LoadingRenderer::Impl::load() {
    const char *base = SDL_GetBasePath();
    if (!base)
        return false;
    const auto dir = std::filesystem::u8path(base);
    std::vector<uint8_t> data;
    if (!readBytes(dir / "wild-labs.wgl", data, 120 * 1024 * 1024) || data.size() < 24)
        return SDL_SetError("No se pudo leer wild-labs.wgl");
    auto u32 = [&](size_t p) -> uint32_t {
        return uint32_t(data[p]) | (uint32_t(data[p + 1]) << 8) | (uint32_t(data[p + 2]) << 16) |
               (uint32_t(data[p + 3]) << 24);
    };
    if (std::memcmp(data.data(), "WGL1", 4) || u32(4) != 1 || u32(16) != data.size())
        return SDL_SetError("Formato de maíz incompatible");
    Uint32 count = u32(8), texCount = u32(12);
    uint64_t header = 24ull + uint64_t(count) * 96 + uint64_t(texCount) * 16;
    if (count > 1000 || !texCount || texCount > 64 || header > data.size())
        return SDL_SetError("Índice de maíz inválido");
    std::vector<uint8_t> vertexData, indexData;
    std::array<bool, 5> found{};
    std::vector<bool> used(texCount, false);
    for (Uint32 i = 0; i < count; i++) {
        size_t at = 24 + size_t(i) * 96, len = 0;
        while (len < 48 && data[at + len])
            ++len;
        if (len == 48)
            return SDL_SetError("Nombre de malla inválido");
        std::string name(reinterpret_cast<const char *>(data.data() + at), len);
        const std::string prefix = "crop:maiz:";
        if (name.size() != prefix.size() + 1 || name.compare(0, prefix.size(), prefix) != 0)
            continue;
        int stage = name.back() - '1';
        if (stage < 0 || stage >= 5 || found[stage])
            return SDL_SetError("Etapa de maíz duplicada");
        Mesh m;
        m.texture = u32(at + 48);
        m.vcount = u32(at + 52);
        m.icount = u32(at + 56);
        Uint32 vo = u32(at + 60), io = u32(at + 64);
        if (m.texture >= texCount || !m.vcount || m.vcount > 2000000 || !m.icount || m.icount % 3 ||
            m.icount > 6000000 || vo < header || io < header ||
            uint64_t(vo) + uint64_t(m.vcount) * 32 > data.size() ||
            uint64_t(io) + uint64_t(m.icount) * 4 > data.size())
            return SDL_SetError("Geometría de maíz inválida");
        for (Uint32 k = 0; k < m.icount; k++)
            if (u32(io + size_t(k) * 4) >= m.vcount)
                return SDL_SetError("Índice de maíz inválido");
        m.voffset = Uint32(vertexData.size());
        m.ioffset = Uint32(indexData.size());
        vertexData.insert(vertexData.end(), data.begin() + vo, data.begin() + vo + size_t(m.vcount) * 32);
        indexData.insert(indexData.end(), data.begin() + io, data.begin() + io + size_t(m.icount) * 4);
        meshes[stage] = m;
        found[stage] = true;
        used[m.texture] = true;
    }
    for (bool ok : found)
        if (!ok)
            return SDL_SetError("Faltan etapas de maíz");
    textures.resize(texCount + 2);
    std::vector<uint8_t> upload;
    upload.reserve(vertexData.size() + indexData.size() + 8 * 1024 * 1024);
    auto pack = [&](const uint8_t *p, size_t n) {
        Uint32 offset = Uint32(upload.size());
        upload.insert(upload.end(), p, p + n);
        return offset;
    };
    Uint32 vertexOffset = pack(vertexData.data(), vertexData.size()),
           indexOffset = pack(indexData.data(), indexData.size());
    for (Uint32 i = 0; i < texCount; i++)
        if (used[i]) {
            size_t at = 24 + size_t(count) * 96 + size_t(i) * 16;
            auto &t = textures[i];
            t.w = u32(at);
            t.h = u32(at + 4);
            Uint32 off = u32(at + 8);
            t.size = u32(at + 12);
            if (!t.w || !t.h || t.w > 1024 || t.h > 1024 || uint64_t(t.w) * t.h * 4 != t.size ||
                off < header || uint64_t(off) + t.size > data.size())
                return SDL_SetError("Textura de maíz inválida");
            t.offset = pack(data.data() + off, t.size);
        }
    const char *names[] = {"soil.rgba", "mesa.rgba"};
    const Uint32 tw[] = {1024, 1024}, th[] = {1024, 400};
    for (int i = 0; i < 2; i++) {
        std::vector<uint8_t> bytes;
        const size_t expected = size_t(tw[i]) * th[i] * 4;
        if (!readBytes(dir / "loading" / names[i], bytes, expected) || bytes.size() != expected)
            return SDL_SetError("Falta textura de carga %s", names[i]);
        auto &t = textures[texCount + i];
        t.w = tw[i];
        t.h = th[i];
        t.size = Uint32(expected);
        t.offset = pack(bytes.data(), bytes.size());
    }
    SDL_GPUBufferCreateInfo b{};
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
    b.size = Uint32(vertexData.size());
    vertices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_INDEX;
    b.size = Uint32(indexData.size());
    indices = SDL_CreateGPUBuffer(gpu, &b);
    if (!vertices || !indices)
        return false;
    for (auto &t : textures)
        if (t.size) {
            SDL_GPUTextureCreateInfo c{};
            c.type = SDL_GPU_TEXTURETYPE_2D;
            c.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
            c.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER;
            c.width = t.w;
            c.height = t.h;
            c.layer_count_or_depth = 1;
            c.num_levels = 1;
            c.sample_count = SDL_GPU_SAMPLECOUNT_1;
            t.gpu = SDL_CreateGPUTexture(gpu, &c);
            if (!t.gpu)
                return false;
        }
    SDL_GPUTransferBufferCreateInfo ti{};
    ti.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
    ti.size = Uint32(upload.size());
    SDL_GPUTransferBuffer *transfer = SDL_CreateGPUTransferBuffer(gpu, &ti);
    if (!transfer)
        return false;
    void *mapped = SDL_MapGPUTransferBuffer(gpu, transfer, false);
    if (!mapped) {
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    std::memcpy(mapped, upload.data(), upload.size());
    SDL_UnmapGPUTransferBuffer(gpu, transfer);
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(gpu);
    if (!cmd) {
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy) {
        SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    SDL_GPUTransferBufferLocation src{transfer, vertexOffset};
    SDL_GPUBufferRegion dst{vertices, 0, Uint32(vertexData.size())};
    SDL_UploadToGPUBuffer(copy, &src, &dst, false);
    src.offset = indexOffset;
    dst = {indices, 0, Uint32(indexData.size())};
    SDL_UploadToGPUBuffer(copy, &src, &dst, false);
    for (auto &t : textures)
        if (t.size) {
            SDL_GPUTextureTransferInfo s{};
            s.transfer_buffer = transfer;
            s.offset = t.offset;
            s.pixels_per_row = t.w;
            s.rows_per_layer = t.h;
            SDL_GPUTextureRegion d{};
            d.texture = t.gpu;
            d.w = t.w;
            d.h = t.h;
            d.d = 1;
            SDL_UploadToGPUTexture(copy, &s, &d, false);
        }
    SDL_EndGPUCopyPass(copy);
    bool ok = SDL_SubmitGPUCommandBuffer(cmd);
    SDL_ReleaseGPUTransferBuffer(gpu, transfer);
    if (!ok)
        return false;
    SDL_GPUSamplerCreateInfo s{};
    s.min_filter = s.mag_filter = SDL_GPU_FILTER_LINEAR;
    s.mipmap_mode = SDL_GPU_SAMPLERMIPMAPMODE_NEAREST;
    s.address_mode_u = s.address_mode_v = s.address_mode_w = SDL_GPU_SAMPLERADDRESSMODE_CLAMP_TO_EDGE;
    sampler = SDL_CreateGPUSampler(gpu, &s);
    if (!sampler)
        return false;
    loaded = true;
    return true;
}

bool LoadingRenderer::Impl::loadMorph() {
    const char *base = SDL_GetBasePath();
    if (!base)
        return false;
    std::vector<uint8_t> data;
    if (!readBytes(std::filesystem::u8path(base) / "loading" / "maize-morph.wgm", data, 32 * 1024 * 1024) ||
        data.size() < 128)
        return SDL_SetError("No se pudo leer maize-morph.wgm");
    auto u32 = [&](size_t p) -> uint32_t {
        return uint32_t(data[p]) | (uint32_t(data[p + 1]) << 8) | (uint32_t(data[p + 2]) << 16) |
               (uint32_t(data[p + 3]) << 24);
    };
    auto f32 = [&](size_t p) {
        auto bits = u32(p);
        float value;
        std::memcpy(&value, &bits, 4);
        return value;
    };
    if (std::memcmp(data.data(), "WGM1", 4) || u32(4) != 1 || u32(8) != 4 || u32(12) != 88 ||
        u32(16) != data.size())
        return SDL_SetError("Cabecera WGM inválida");
    for (int i = 0; i < 5; i++) {
        heights[i] = f32(24 + i * 8);
        radii[i] = f32(28 + i * 8);
        if (!std::isfinite(heights[i]) || !std::isfinite(radii[i]) || heights[i] <= .1f || radii[i] <= 0 ||
            meshes[i].texture != meshes[0].texture)
            return SDL_SetError("Metadatos de maíz inválidos");
    }
    std::vector<uint8_t> vertexData, indexData;
    for (int i = 0; i < 4; i++) {
        const size_t at = 64 + i * 16;
        Mesh m;
        m.texture = meshes[0].texture;
        m.vcount = u32(at);
        m.icount = u32(at + 4);
        Uint32 vo = u32(at + 8), io = u32(at + 12);
        if (!m.vcount || m.vcount > 1000000 || !m.icount || m.icount % 3 || m.icount > 3000000 || vo < 128 ||
            io < 128 || uint64_t(vo) + uint64_t(m.vcount) * 88 > data.size() ||
            uint64_t(io) + uint64_t(m.icount) * 4 > data.size())
            return SDL_SetError("Geometría WGM inválida");
        for (Uint32 k = 0; k < m.icount; k++)
            if (u32(io + size_t(k) * 4) >= m.vcount)
                return SDL_SetError("Índice WGM inválido");
        for (size_t k = 0; k < size_t(m.vcount) * 22; k++)
            if (!std::isfinite(f32(vo + k * 4)))
                return SDL_SetError("Atributo WGM inválido");
        m.voffset = Uint32(vertexData.size());
        m.ioffset = Uint32(indexData.size());
        vertexData.insert(vertexData.end(), data.begin() + vo, data.begin() + vo + size_t(m.vcount) * 88);
        indexData.insert(indexData.end(), data.begin() + io, data.begin() + io + size_t(m.icount) * 4);
        bridges[i] = m;
    }
    SDL_GPUBufferCreateInfo b{};
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
    b.size = Uint32(vertexData.size());
    bridgeVertices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_INDEX;
    b.size = Uint32(indexData.size());
    bridgeIndices = SDL_CreateGPUBuffer(gpu, &b);
    if (!bridgeVertices || !bridgeIndices)
        return false;
    SDL_GPUTransferBufferCreateInfo ti{};
    ti.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
    ti.size = Uint32(vertexData.size() + indexData.size());
    SDL_GPUTransferBuffer *transfer = SDL_CreateGPUTransferBuffer(gpu, &ti);
    if (!transfer)
        return false;
    auto *mapped = static_cast<uint8_t *>(SDL_MapGPUTransferBuffer(gpu, transfer, false));
    if (!mapped) {
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    std::memcpy(mapped, vertexData.data(), vertexData.size());
    std::memcpy(mapped + vertexData.size(), indexData.data(), indexData.size());
    SDL_UnmapGPUTransferBuffer(gpu, transfer);
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(gpu);
    if (!cmd) {
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy) {
        SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    SDL_GPUTransferBufferLocation src{transfer, 0};
    SDL_GPUBufferRegion dst{bridgeVertices, 0, Uint32(vertexData.size())};
    SDL_UploadToGPUBuffer(copy, &src, &dst, false);
    src.offset = Uint32(vertexData.size());
    dst = {bridgeIndices, 0, Uint32(indexData.size())};
    SDL_UploadToGPUBuffer(copy, &src, &dst, false);
    SDL_EndGPUCopyPass(copy);
    const bool ok = SDL_SubmitGPUCommandBuffer(cmd);
    SDL_ReleaseGPUTransferBuffer(gpu, transfer);
    return ok;
}

bool LoadingRenderer::Impl::pipelines() {
    SDL_GPUShader *screenVS = compile(gpu, "screenVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 0, 0),
                  *skyPS = compile(gpu, "skyPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1),
                  *groundVS = compile(gpu, "groundVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *groundPS = compile(gpu, "groundPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1),
                  *plantVS = compile(gpu, "plantVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *bridgeVS = compile(gpu, "bridgeVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *plantPS = compile(gpu, "plantPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1),
                  *sparkVS = compile(gpu, "sparkleVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *sparkPS = compile(gpu, "sparklePS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 0),
                  *screenPS = compile(gpu, "screenPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1);
    if (screenVS && skyPS && groundVS && groundPS && plantVS && bridgeVS && plantPS && sparkVS && sparkPS &&
        screenPS) {
        SDL_GPUColorTargetDescription out{};
        out.format = format;
        SDL_GPUGraphicsPipelineCreateInfo p{};
        p.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
        p.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
        p.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
        p.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
        p.target_info.color_target_descriptions = &out;
        p.target_info.num_color_targets = 1;
        p.target_info.has_depth_stencil_target = true;
        p.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
        p.vertex_shader = screenVS;
        p.fragment_shader = skyPS;
        sky = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        p.vertex_shader = groundVS;
        p.fragment_shader = groundPS;
        p.depth_stencil_state.enable_depth_test = true;
        p.depth_stencil_state.enable_depth_write = true;
        p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
        out.blend_state.enable_blend = true;
        out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
        out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
        out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
        ground = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        SDL_GPUVertexBufferDescription vb{};
        vb.slot = 0;
        vb.pitch = 32;
        vb.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        const SDL_GPUVertexAttribute va[] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},
                                             {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
                                             {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24}};
        p.vertex_shader = plantVS;
        p.fragment_shader = plantPS;
        p.vertex_input_state = {&vb, 1, va, 3};
        out.blend_state = {};
        plants = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        SDL_GPUVertexBufferDescription bv{};
        bv.slot = 0;
        bv.pitch = 88;
        bv.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        const SDL_GPUVertexAttribute ba[] = {
            {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},  {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
            {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24}, {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 32},
            {4, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 44}, {5, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 56},
            {6, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 72}};
        p.vertex_shader = bridgeVS;
        p.vertex_input_state = {&bv, 1, ba, 7};
        bridgePipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        p.vertex_shader = sparkVS;
        p.fragment_shader = sparkPS;
        p.vertex_input_state = {};
        p.depth_stencil_state.enable_depth_write = false;
        out.blend_state.enable_blend = true;
        out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
        out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
        out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
        sparkles = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        // Keep the final garden image as an overlay while the first sky comes into view.
        out.blend_state = {};
        out.blend_state.enable_blend = true;
        out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
        out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
        out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
        p.vertex_shader = screenVS;
        p.fragment_shader = screenPS;
        p.depth_stencil_state = {};
        p.target_info.has_depth_stencil_target = true;
        screen = SDL_CreateGPUGraphicsPipeline(gpu, &p);
    }
    if (screenVS)
        SDL_ReleaseGPUShader(gpu, screenVS);
    if (skyPS)
        SDL_ReleaseGPUShader(gpu, skyPS);
    if (groundVS)
        SDL_ReleaseGPUShader(gpu, groundVS);
    if (groundPS)
        SDL_ReleaseGPUShader(gpu, groundPS);
    if (plantVS)
        SDL_ReleaseGPUShader(gpu, plantVS);
    if (bridgeVS)
        SDL_ReleaseGPUShader(gpu, bridgeVS);
    if (plantPS)
        SDL_ReleaseGPUShader(gpu, plantPS);
    if (sparkVS)
        SDL_ReleaseGPUShader(gpu, sparkVS);
    if (sparkPS)
        SDL_ReleaseGPUShader(gpu, sparkPS);
    if (screenPS)
        SDL_ReleaseGPUShader(gpu, screenPS);
    return sky && ground && plants && bridgePipeline && sparkles && screen;
}
bool LoadingRenderer::Impl::resize(Uint32 w, Uint32 h) {
    if (color && depth && w == width && h == height)
        return true;
    if (color)
        SDL_ReleaseGPUTexture(gpu, color);
    if (depth)
        SDL_ReleaseGPUTexture(gpu, depth);
    color = depth = nullptr;
    width = height = 0;
    SDL_GPUTextureCreateInfo t{};
    t.type = SDL_GPU_TEXTURETYPE_2D;
    t.format = format;
    t.usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET | SDL_GPU_TEXTUREUSAGE_SAMPLER;
    t.width = w;
    t.height = h;
    t.layer_count_or_depth = 1;
    t.num_levels = 1;
    t.sample_count = SDL_GPU_SAMPLECOUNT_1;
    color = SDL_CreateGPUTexture(gpu, &t);
    t.format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    t.usage = SDL_GPU_TEXTUREUSAGE_DEPTH_STENCIL_TARGET;
    depth = SDL_CreateGPUTexture(gpu, &t);
    if (!color || !depth)
        return false;
    width = w;
    height = h;
    return true;
}
void LoadingRenderer::Impl::destroy() {
    if (!gpu)
        return;
    if (color)
        SDL_ReleaseGPUTexture(gpu, color);
    if (depth)
        SDL_ReleaseGPUTexture(gpu, depth);
    for (auto &t : textures)
        if (t.gpu)
            SDL_ReleaseGPUTexture(gpu, t.gpu);
    if (vertices)
        SDL_ReleaseGPUBuffer(gpu, vertices);
    if (indices)
        SDL_ReleaseGPUBuffer(gpu, indices);
    if (bridgeVertices)
        SDL_ReleaseGPUBuffer(gpu, bridgeVertices);
    if (bridgeIndices)
        SDL_ReleaseGPUBuffer(gpu, bridgeIndices);
    if (sampler)
        SDL_ReleaseGPUSampler(gpu, sampler);
    if (sky)
        SDL_ReleaseGPUGraphicsPipeline(gpu, sky);
    if (ground)
        SDL_ReleaseGPUGraphicsPipeline(gpu, ground);
    if (plants)
        SDL_ReleaseGPUGraphicsPipeline(gpu, plants);
    if (sparkles)
        SDL_ReleaseGPUGraphicsPipeline(gpu, sparkles);
    if (screen)
        SDL_ReleaseGPUGraphicsPipeline(gpu, screen);
    if (bridgePipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, bridgePipeline);
    gpu = nullptr;
}

LoadingRenderer::LoadingRenderer() = default;
LoadingRenderer::~LoadingRenderer() {
    release();
}
bool LoadingRenderer::init(SDL_GPUDevice *gpu, SDL_GPUTextureFormat format) {
    if (impl)
        return true;
    if (!gpu) {
        error = "Dispositivo gráfico no disponible";
        return false;
    }
    auto p = std::make_unique<Impl>();
    p->gpu = gpu;
    p->format = format;
    if (!p->load() || !p->loadMorph() || !p->pipelines()) {
        error = SDL_GetError();
        p->destroy();
        return false;
    }
    impl = std::move(p);
    error.clear();
    return true;
}
void LoadingRenderer::release() {
    if (impl) {
        impl->destroy();
        impl.reset();
    }
}

bool LoadingRenderer::prepare(SDL_GPUCommandBuffer *cmd, const GardenFrame &frame, int w, int h) {
    if (!impl || !cmd || w <= 0 || h <= 0) {
        error = "Diorama de carga no inicializado o tamaño inválido";
        return false;
    }
    if (!std::isfinite(frame.elapsed) || !std::isfinite(frame.angle) || !std::isfinite(frame.night) ||
        !std::isfinite(frame.transition) || frame.night < 0 || frame.night > 1 || frame.transition < 0 ||
        frame.transition > 1 || frame.biome < 0 || frame.biome > 5 || frame.plants.size() > 18) {
        error = "Estado del jardín no válido";
        return false;
    }
    for (const auto &plant : frame.plants)
        if (!std::isfinite(plant.x) || !std::isfinite(plant.z) || !std::isfinite(plant.rotation) ||
            !std::isfinite(plant.growth) || plant.growth < 0 || plant.growth > 1) {
            error = "Planta de carga no válida";
            return false;
        }
    auto &p = *impl;
    if (!p.resize(Uint32(w), Uint32(h))) {
        error = SDL_GetError();
        return false;
    }
    SDL_GPUColorTargetInfo color{};
    color.texture = p.color;
    color.load_op = SDL_GPU_LOADOP_CLEAR;
    color.store_op = SDL_GPU_STOREOP_STORE;
    color.clear_color = {.55f, .65f, .7f, 1};
    SDL_GPUDepthStencilTargetInfo depth{};
    depth.texture = p.depth;
    depth.clear_depth = 1;
    depth.load_op = SDL_GPU_LOADOP_CLEAR;
    depth.store_op = SDL_GPU_STOREOP_DONT_CARE;
    depth.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
    depth.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
    SDL_GPURenderPass *pass = SDL_BeginGPURenderPass(cmd, &color, 1, &depth);
    if (!pass) {
        error = SDL_GetError();
        return false;
    }
    struct Scene {
        float scene[4], exit[4], shadows[18][4], count[4];
    } scene{};
    scene.scene[0] = float(w);
    scene.scene[1] = float(h);
    scene.scene[2] = frame.reduced ? 0.f : frame.elapsed;
    scene.scene[3] = frame.night;
    scene.exit[0] = frame.transition;
    scene.exit[1] = frame.reduced ? 1.f : 0.f;
    scene.exit[2] = frame.angle;
    for (size_t i = 0; i < frame.plants.size(); i++) {
        scene.shadows[i][0] = frame.plants[i].x;
        scene.shadows[i][1] = frame.plants[i].z;
    }
    scene.count[0] = float(frame.plants.size());
    SDL_PushGPUFragmentUniformData(cmd, 0, &scene, sizeof(scene));
    SDL_BindGPUGraphicsPipeline(pass, p.sky);
    SDL_GPUTextureSamplerBinding mesa{p.textures.back().gpu, p.sampler};
    SDL_BindGPUFragmentSamplers(pass, 0, &mesa, 1);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
    struct Uniform {
        Matrix vp;
        float model[4], transform[4], particle[4], bridgeDimensions[4], bridgeState[4];
    } u{};
    u.vp = camera(frame, float(w) / h);
    u.particle[0] = float(h) / w;
    u.particle[1] = scene.scene[2];
    u.particle[2] = scene.exit[1];
    SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
    SDL_BindGPUGraphicsPipeline(pass, p.ground);
    SDL_GPUTextureSamplerBinding soil{p.textures[p.textures.size() - 2].gpu, p.sampler};
    SDL_BindGPUFragmentSamplers(pass, 0, &soil, 1);
    SDL_DrawGPUPrimitives(pass, 6, 1, 0, 0);
    for (const auto &plant : frame.plants) {
        const MaizeGrowthSample sample = sampleMaize(plant.growth, p.heights, p.radii);
        const bool bridged = sample.bridge >= 0;
        const auto &m = bridged ? p.bridges[sample.bridge] : p.meshes[sample.stage];
        u.transform[0] = plant.x;
        u.transform[1] = plant.z;
        u.transform[2] = plant.rotation;
        u.transform[3] = 1;
        u.model[0] = sample.sy;
        u.model[1] = sample.sr;
        u.model[2] = sample.open;
        u.model[3] = p.heights[sample.stage];
        if (bridged) {
            const int a = sample.bridge;
            u.bridgeDimensions[0] = p.heights[a];
            u.bridgeDimensions[1] = p.heights[a + 1];
            u.bridgeDimensions[2] = p.radii[a];
            u.bridgeDimensions[3] = p.radii[a + 1];
            u.bridgeState[0] = sample.t;
            u.bridgeState[1] = sample.e;
        }
        u.bridgeState[2] = 0;
        SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
        SDL_BindGPUGraphicsPipeline(pass, bridged ? p.bridgePipeline : p.plants);
        SDL_GPUBufferBinding vb{bridged ? p.bridgeVertices : p.vertices, m.voffset},
            ib{bridged ? p.bridgeIndices : p.indices, m.ioffset};
        SDL_GPUTextureSamplerBinding tex{p.textures[m.texture].gpu, p.sampler};
        SDL_BindGPUVertexBuffers(pass, 0, &vb, 1);
        SDL_BindGPUIndexBuffer(pass, &ib, SDL_GPU_INDEXELEMENTSIZE_32BIT);
        SDL_BindGPUFragmentSamplers(pass, 0, &tex, 1);
        SDL_DrawGPUIndexedPrimitives(pass, m.icount, 1, 0, 0, 0);
    }
    SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
    SDL_BindGPUGraphicsPipeline(pass, p.sparkles);
    SDL_DrawGPUPrimitives(pass, 6, 24, 0, 0);
    SDL_EndGPURenderPass(pass);
    p.prepared = true;
    error.clear();
    return true;
}
void LoadingRenderer::draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int, int, float opacity) {
    if (!impl || !impl->prepared || !cmd || !pass)
        return;
    struct Scene {
        float scene[4], exit[4], shadows[18][4], count[4];
    } scene{};
    scene.exit[3] = opacity;
    SDL_PushGPUFragmentUniformData(cmd, 0, &scene, sizeof(scene));
    SDL_BindGPUGraphicsPipeline(pass, impl->screen);
    SDL_GPUTextureSamplerBinding image{impl->color, impl->sampler};
    SDL_BindGPUFragmentSamplers(pass, 0, &image, 1);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
}
