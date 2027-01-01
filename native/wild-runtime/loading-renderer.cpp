#include "world-mesh-pack.h"
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "loading-renderer.h"
#include "resources/sdl-root.h"
#include "garden-draw.h"
#include "shader-library.h"
#include "gpu-options.h"
#ifdef WILD_ASTC_TEXTURES
#include "block-texture-sdl.h"
#endif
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
SDL_GPUShader *createShader(SDL_GPUDevice *gpu, const char *entry, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers) {
    return wild::shaders::create(gpu, "loading", entry,
                                 stage, uniforms, samplers);
}
bool readBytes(const std::filesystem::path &path, std::vector<uint8_t> &out, size_t maximum) {
    auto f = wild::resource::locate(path).stream(true);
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
        bool astc = false;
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
    const char *base = wild::resource::basePath();
    if (!base)
        return false;
    const auto dir = std::filesystem::u8path(base);
    std::vector<uint8_t> data;
    if (!readBytes(dir / "wild-labs.wgl", data, 120 * 1024 * 1024) || data.size() < 24)
        return SDL_SetError("No se pudo leer wild-labs.wgl");
    wild::wgl::Directory table;
    if (!table.inspect(data.data(), data.size()) || table.meshes > 1000 ||
        !table.textures || table.textures > 64)
        return SDL_SetError("Índice de maíz inválido");
    const auto texCount = table.textures;
    std::vector<uint8_t> vertexData, indexData;
    std::array<bool, 5> found{};
    std::vector<bool> used(texCount, false);
    for (Uint32 i = 0; i < table.meshes; i++) {
        wild::wgl::MeshSpan row;
        if (!table.mesh(data.data(), i, row)) return SDL_SetError("Geometría de maíz inválida");
        const auto name = row.name;
        const std::string prefix = "crop:maiz:";
        if (name.size() != prefix.size() + 1 || name.compare(0, prefix.size(), prefix) != 0)
            continue;
        int stage = name.back() - '1';
        if (stage < 0 || stage >= 5 || found[stage])
            return SDL_SetError("Etapa de maíz duplicada");
        Mesh m;
        m.texture = row.texture;
        m.vcount = row.vertices;
        m.icount = row.indices;
        const auto vo = row.vertexOffset, io = row.indexOffset;
        if (!row.validIndices(data.data())) return SDL_SetError("Índice de maíz inválido");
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
            wild::wgl::ImageSpan image;
            auto &t = textures[i];
#ifdef WILD_ASTC_TEXTURES
            if (!table.image(data.data(), i, image, [&](uint32_t off) { return data.data() + off; }) ||
                image.astc != 4 || image.w > 1024 || image.h > 1024 || image.offset % 16)
                return SDL_SetError("Invalid ASTC maize texture");
            t.astc = wild::texture::canSampleAstc(gpu, 4, false);
            if (!t.astc) {
                auto rgba = wild::texture::expandAstc(data.data() + image.offset, {image.w, image.h});
                t.w = image.w;
                t.h = image.h;
                t.size = Uint32(rgba.size());
                t.offset = pack(rgba.data(), t.size);
                continue;
            }
            // Only maize meshes are packed here, so the source WGL alignment is lost.
            upload.resize((upload.size() + 15) & ~size_t(15));
#else
            if (!table.rgba(data.data(), i, image)) return SDL_SetError("Textura de maíz inválida");
#endif
            t.w = image.w;
            t.h = image.h;
            t.size = image.bytes;
            t.offset = pack(data.data() + image.offset, t.size);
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
#ifdef WILD_ASTC_TEXTURES
            if (t.astc) {
                c.format = SDL_GPU_TEXTUREFORMAT_ASTC_4x4_UNORM;
                c.num_levels = wild::texture::Level{t.w, t.h}.levels();
            }
#endif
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
#ifdef WILD_ASTC_TEXTURES
            if (t.astc) {
                wild::texture::uploadAstc4(copy, transfer, t.offset, t.gpu, {t.w, t.h});
                continue;
            }
#endif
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
    const char *base = wild::resource::basePath();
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
    SDL_GPUShader *screenVS = createShader(gpu, "screenVS", SDL_GPU_SHADERSTAGE_VERTEX, 0, 0),
                  *skyPS = createShader(gpu, "skyPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1),
                  *groundVS = createShader(gpu, "groundVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *groundPS = createShader(gpu, "groundPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1),
                  *plantVS = createShader(gpu, "plantVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *bridgeVS = createShader(gpu, "bridgeVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *plantPS = createShader(gpu, "plantPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1),
                  *sparkVS = createShader(gpu, "sparkleVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *sparkPS = createShader(gpu, "sparklePS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 0),
                  *screenPS = createShader(gpu, "screenPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1);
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
        sky = wild::gpu::createPipeline(gpu, &p);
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
        ground = wild::gpu::createPipeline(gpu, &p);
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
        plants = wild::gpu::createPipeline(gpu, &p);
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
        bridgePipeline = wild::gpu::createPipeline(gpu, &p);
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
        sparkles = wild::gpu::createPipeline(gpu, &p);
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
        wild::gpu::presentationTarget(gpu, p);
        screen = wild::gpu::createPipeline(gpu, &p);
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
    auto scene = wild::garden::lighting(frame, w, h);
    SDL_PushGPUFragmentUniformData(cmd, 0, &scene, sizeof(scene));
    SDL_BindGPUGraphicsPipeline(pass, p.sky);
    SDL_GPUTextureSamplerBinding mesa{p.textures.back().gpu, p.sampler};
    SDL_BindGPUFragmentSamplers(pass, 0, &mesa, 1);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
    auto u = wild::garden::view(frame, scene, w, h);
    SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
    SDL_BindGPUGraphicsPipeline(pass, p.ground);
    SDL_GPUTextureSamplerBinding soil{p.textures[p.textures.size() - 2].gpu, p.sampler};
    SDL_BindGPUFragmentSamplers(pass, 0, &soil, 1);
    SDL_DrawGPUPrimitives(pass, 6, 1, 0, 0);
    for (const auto &plant : frame.plants) {
        const int mesh = wild::garden::pose(u, plant, p.heights, p.radii);
        const bool bridged = mesh >= 5;
        const auto &m = bridged ? p.bridges[mesh - 5] : p.meshes[mesh];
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
