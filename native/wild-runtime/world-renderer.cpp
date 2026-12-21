#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "world-renderer.h"
#include "world-shaders.h"
#include <d3dcompiler.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <unordered_map>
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
Matrix cameraMatrix(const WorldCamera &c, float aspect, V3 &eye, V3 &forward) {
    float pitch = std::clamp(c.pitch, .08f, 1.48f), distance = std::clamp(c.distance, 2.f, 300.f);
    V3 target{c.x, c.y, c.z};
    eye = {c.x + distance * std::sin(c.yaw) * std::cos(pitch), c.y + distance * std::sin(pitch),
           c.z + distance * std::cos(c.yaw) * std::cos(pitch)};
    forward = unit(sub(target, eye));
    V3 right = unit(cross(forward, {0, 1, 0})), up = cross(right, forward);
    Matrix v;
    v.x[0] = right.x;
    v.x[4] = right.y;
    v.x[8] = right.z;
    v.x[12] = -dot(right, eye);
    v.x[1] = up.x;
    v.x[5] = up.y;
    v.x[9] = up.z;
    v.x[13] = -dot(up, eye);
    v.x[2] = forward.x;
    v.x[6] = forward.y;
    v.x[10] = forward.z;
    v.x[14] = -dot(forward, eye);
    v.x[15] = 1;
    Matrix p;
    const float nearZ = .1f, farZ = 450.f, k = 1 / std::tan(20.f * 3.14159265f / 180.f);
    p.x[0] = k / aspect;
    p.x[5] = k;
    p.x[10] = farZ / (farZ - nearZ);
    p.x[11] = 1;
    p.x[14] = -nearZ * farZ / (farZ - nearZ);
    return multiply(p, v);
}
// Proyección fija en espacio de luz; cubre la escena completa, no la cámara.
Matrix sunMatrix(const float bounds[4], float minY, float maxY) {
    V3 forward = unit({.4f, -.8f, -.45f});
    V3 right = unit(cross(forward, {0, 1, 0})), up = cross(right, forward);
    float lo[3] = {1e30f, 1e30f, 1e30f}, hi[3] = {-1e30f, -1e30f, -1e30f};
    for (int i = 0; i < 8; ++i) {
        V3 p{i & 1 ? bounds[2] : bounds[0], i & 2 ? maxY : minY, i & 4 ? bounds[3] : bounds[1]};
        float v[] = {dot(right, p), dot(up, p), dot(forward, p)};
        for (int j = 0; j < 3; ++j) {
            lo[j] = std::min(lo[j], v[j]);
            hi[j] = std::max(hi[j], v[j]);
        }
    }
    for (int j = 0; j < 3; ++j) {
        lo[j] -= 2;
        hi[j] += 2;
    }
    Matrix m;
    V3 axes[] = {right, up, forward};
    for (int row = 0; row < 3; ++row) {
        float k = (row == 2 ? 1.f : 2.f) / (hi[row] - lo[row]);
        m.x[row] = axes[row].x * k;
        m.x[4 + row] = axes[row].y * k;
        m.x[8 + row] = axes[row].z * k;
        m.x[12 + row] = row == 2 ? -lo[row] * k : -(hi[row] + lo[row]) / (hi[row] - lo[row]);
    }
    m.x[15] = 1;
    return m;
}
SDL_GPUShader *compile(SDL_GPUDevice *gpu, const char *entry, const char *profile, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers) {
    ID3DBlob *code = nullptr;
    ID3DBlob *diag = nullptr;
    HRESULT r = D3DCompile(worldShaders, std::strlen(worldShaders), "world.hlsl", nullptr, nullptr, entry,
                           profile, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &code, &diag);
    if (FAILED(r)) {
        std::fprintf(stderr, "ERROR shader mundo %s: %s\n", entry,
                     diag ? static_cast<const char *>(diag->GetBufferPointer()) : "D3DCompile");
        if (diag)
            diag->Release();
        if (code)
            code->Release();
        SDL_SetError("No se pudo compilar el shader del mundo");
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
struct GroundVertex {
    float x, y, z, nx, ny, nz, u, v, r, g, b;
};
struct Instance {
    float x, y, z, scale, yaw, radius, scaleX, pad;
};
struct Mesh {
    std::string name;
    Uint32 texture = 0, vcount = 0, icount = 0, voffset = 0, ioffset = 0;
};
struct Texture {
    Uint32 w = 0, h = 0, levels = 1;
    std::vector<uint8_t> pixels;
    SDL_GPUTexture *gpu = nullptr;
};
struct Batch {
    size_t mesh = 0;
    Uint32 first = 0, count = 0;
};
bool finite(float v) {
    return std::isfinite(v);
}

bool appendChunkGeometry(const WorldChunk &chunk, std::vector<GroundVertex> &terrain,
                         std::vector<uint32_t> &indices, std::vector<GroundVertex> &water) {
    if (chunk.heights.size() != 49 * 49 || chunk.colors.size() != 49 * 49 * 3 || chunk.water.size() % 9 ||
        chunk.water.size() > 3000000 || std::abs(double(chunk.cx)) > 1000000 ||
        std::abs(double(chunk.cz)) > 1000000)
        return SDL_SetError("Chunk de terreno inválido");
    for (float value : chunk.heights)
        if (!finite(value))
            return SDL_SetError("Altura no finita");
    for (float value : chunk.colors)
        if (!finite(value))
            return SDL_SetError("Color de terreno no finito");
    for (float value : chunk.water)
        if (!finite(value))
            return SDL_SetError("Agua no finita");
    if (terrain.size() + 49 * 49 > UINT32_MAX)
        return SDL_SetError("Terreno demasiado grande");
    const Uint32 base = Uint32(terrain.size());
    for (int z = 0; z < 49; z++)
        for (int x = 0; x < 49; x++) {
            const int i = z * 49 + x;
            const float left = chunk.heights[z * 49 + std::max(0, x - 1)],
                        right = chunk.heights[z * 49 + std::min(48, x + 1)];
            const float back = chunk.heights[std::max(0, z - 1) * 49 + x],
                        front = chunk.heights[std::min(48, z + 1) * 49 + x];
            const V3 n = unit({left - right, 2, back - front});
            const float wx = float(chunk.cx) * 48 + x - 24, wz = float(chunk.cz) * 48 + z - 24;
            terrain.push_back({wx, chunk.heights[i], wz, n.x, n.y, n.z, wx / 12, wz / 12, chunk.colors[i * 3],
                               chunk.colors[i * 3 + 1], chunk.colors[i * 3 + 2]});
        }
    for (int z = 0; z < 48; z++)
        for (int x = 0; x < 48; x++) {
            Uint32 a = base + z * 49 + x, b = a + 1, d = a + 49, c = d + 1;
            indices.insert(indices.end(), {a, d, b, b, d, c});
        }
    for (size_t i = 0; i < chunk.water.size(); i += 3) {
        const float x = chunk.water[i], y = chunk.water[i + 1], z = chunk.water[i + 2];
        water.push_back({x, y, z, 0, 1, 0, x / 12, z / 12, 1, 1, 1});
    }
    return true;
}

// Appends one validated WGL1 package; the scene owns the resulting arrays.
bool appendWGL(const std::filesystem::path &path, std::vector<Mesh> &meshes, std::vector<Texture> &textures,
               std::unordered_map<std::string, size_t> &byName, std::vector<uint8_t> &verts,
               std::vector<uint8_t> &inds) {
    std::vector<uint8_t> data;
    if (!readBytes(path, data, 256 * 1024 * 1024) || data.size() < 24)
        return SDL_SetError("No se pudo leer recurso WGL del mundo");
    auto u32 = [&](size_t p) -> uint32_t {
        return uint32_t(data[p]) | (uint32_t(data[p + 1]) << 8) | (uint32_t(data[p + 2]) << 16) |
               (uint32_t(data[p + 3]) << 24);
    };
    if (std::memcmp(data.data(), "WGL1", 4) || u32(4) != 1 || u32(16) != data.size())
        return SDL_SetError("Cabecera WGL del mundo inválida");
    Uint32 count = u32(8), texCount = u32(12);
    uint64_t header = 24ull + uint64_t(count) * 96 + uint64_t(texCount) * 16;
    if (count > 2000 || texCount > 256 || header > data.size() || textures.size() + texCount > 512)
        return SDL_SetError("Índice WGL demasiado grande");
    size_t textureBase = textures.size();
    for (Uint32 i = 0; i < texCount; i++) {
        size_t at = 24 + size_t(count) * 96 + size_t(i) * 16;
        Texture t;
        t.w = u32(at);
        t.h = u32(at + 4);
        Uint32 offset = u32(at + 8), bytes = u32(at + 12);
        if (!t.w || !t.h || t.w > 2048 || t.h > 2048 || uint64_t(t.w) * t.h * 4 != bytes || offset < header ||
            uint64_t(offset) + bytes > data.size())
            return SDL_SetError("Textura WGL inválida");
        t.pixels.assign(data.begin() + offset, data.begin() + offset + bytes);
        textures.push_back(std::move(t));
    }
    for (Uint32 i = 0; i < count; i++) {
        size_t at = 24 + size_t(i) * 96, len = 0;
        while (len < 48 && data[at + len])
            ++len;
        if (!len || len == 48)
            return SDL_SetError("Nombre de malla WGL inválido");
        Mesh m;
        m.name.assign(reinterpret_cast<const char *>(data.data() + at), len);
        Uint32 tid = u32(at + 48), vo = u32(at + 60), io = u32(at + 64);
        m.vcount = u32(at + 52);
        m.icount = u32(at + 56);
        if (tid >= texCount || !m.vcount || m.vcount > 2000000 || !m.icount || m.icount % 3 ||
            m.icount > 6000000 || vo < header || io < header ||
            uint64_t(vo) + uint64_t(m.vcount) * 32 > data.size() ||
            uint64_t(io) + uint64_t(m.icount) * 4 > data.size() || byName.count(m.name))
            return SDL_SetError("Malla WGL inválida o duplicada");
        for (Uint32 j = 0; j < m.icount; j++)
            if (u32(io + size_t(j) * 4) >= m.vcount)
                return SDL_SetError("Índice WGL fuera de rango");
        if (verts.size() + uint64_t(m.vcount) * 32 > UINT32_MAX ||
            inds.size() + uint64_t(m.icount) * 4 > UINT32_MAX)
            return SDL_SetError("Geometría WGL demasiado grande");
        m.texture = Uint32(textureBase + tid);
        m.voffset = Uint32(verts.size());
        m.ioffset = Uint32(inds.size());
        verts.insert(verts.end(), data.begin() + vo, data.begin() + vo + size_t(m.vcount) * 32);
        inds.insert(inds.end(), data.begin() + io, data.begin() + io + size_t(m.icount) * 4);
        byName.emplace(m.name, meshes.size());
        meshes.push_back(std::move(m));
    }
    return true;
}
} // namespace

struct WorldRenderer::Impl {
    SDL_GPUDevice *gpu = nullptr;
    SDL_GPUTextureFormat format{};
    SDL_GPUTexture *color = nullptr, *depth = nullptr, *sunDepth = nullptr;
    Uint32 width = 0, height = 0;
    SDL_GPUBuffer *vertices = nullptr, *indices = nullptr, *terrainVertices = nullptr,
                  *terrainIndices = nullptr, *waterVertices = nullptr, *instances = nullptr;
    SDL_GPUTransferBuffer *instanceTransfer = nullptr;
    SDL_GPUSampler *clampSampler = nullptr, *repeatSampler = nullptr, *sunSampler = nullptr;
    SDL_GPUGraphicsPipeline *sky = nullptr, *terrain = nullptr, *props = nullptr, *water = nullptr,
                            *sunPipeline = nullptr, *shadows = nullptr, *screen = nullptr;
    std::vector<Mesh> meshes;
    std::vector<Texture> textures;
    std::unordered_map<std::string, size_t> byName;
    std::vector<std::vector<Instance>> groups;
    std::vector<Batch> batches;
    Uint32 terrainIndexCount = 0, waterCount = 0, instanceCapacity = 0, visibleCount = 0, groundTexture = 0;
    int biome = 0;
    float night = 0, bounds[4]{}, lamps[48]{};
    Matrix sunVP{};
    bool loaded = false, prepared = false;
    bool pipelines();
    bool resize(Uint32, Uint32);
    bool loadFrame(const WorldFrame &);
    void clearScene();
    void destroy();
};

bool WorldRenderer::Impl::loadFrame(const WorldFrame &frame) {
    if (frame.biome < 0 || frame.biome > 5 || frame.culture < 0 || frame.culture > 4 ||
        !finite(frame.night) || frame.night < 0 || frame.night > 1 || frame.chunks.empty() ||
        frame.chunks.size() > 256)
        return SDL_SetError("Datos del mundo inválidos");
    std::vector<GroundVertex> terrainData, waterData;
    std::vector<uint32_t> terrainIndex;
    terrainData.reserve(frame.chunks.size() * 49 * 49);
    terrainIndex.reserve(frame.chunks.size() * 48 * 48 * 6);
    bounds[0] = bounds[1] = std::numeric_limits<float>::max();
    bounds[2] = bounds[3] = -std::numeric_limits<float>::max();
    for (const auto &chunk : frame.chunks) {
        if (!appendChunkGeometry(chunk, terrainData, terrainIndex, waterData))
            return false;
        bounds[0] = std::min(bounds[0], float(chunk.cx) * 48 - 24);
        bounds[1] = std::min(bounds[1], float(chunk.cz) * 48 - 24);
        bounds[2] = std::max(bounds[2], float(chunk.cx) * 48 + 24);
        bounds[3] = std::max(bounds[3], float(chunk.cz) * 48 + 24);
    }
    const char *base = SDL_GetBasePath();
    if (!base)
        return false;
    // Match the source ground tiling, independent of the mesh grid resolution.
    static constexpr float tiling[] = {.155f, .155f, .115f, .12f, .2f, .1f};
    for (auto &vertex : terrainData) {
        vertex.u = vertex.x * tiling[frame.biome];
        vertex.v = vertex.z * tiling[frame.biome];
    }
    const auto dir = std::filesystem::u8path(base);
    std::vector<uint8_t> vertexData, indexData;
    if (!appendWGL(dir / "wild-labs.wgl", meshes, textures, byName, vertexData, indexData) ||
        !appendWGL(dir / "world" / ("biome" + std::to_string(frame.biome) + ".wgl"), meshes, textures, byName,
                   vertexData, indexData) ||
        !appendWGL(dir / "world" / ("village" + std::to_string(frame.culture) + ".wgl"), meshes, textures,
                   byName, vertexData, indexData))
        return false;
    auto ground = byName.find("ground");
    if (ground == byName.end())
        return SDL_SetError("Falta textura de suelo del bioma");
    groundTexture = meshes[ground->second].texture;
    groups.resize(meshes.size());
    for (const auto &chunk : frame.chunks) {
        for (const auto &prop : chunk.props) {
            if (prop.slot < 0 || prop.slot >= 20 || !finite(prop.x) || !finite(prop.y) || !finite(prop.z) ||
                !finite(prop.scale) || prop.scale <= 0 || !finite(prop.yaw) || !finite(prop.radius) ||
                prop.radius < 0)
                return SDL_SetError("Instancia de bioma inválida");
            auto m = byName.find("prop:" + std::to_string(prop.slot));
            if (m == byName.end())
                return SDL_SetError("Falta malla del bioma");
            groups[m->second].push_back({prop.x, prop.y, prop.z, prop.scale, prop.yaw, prop.radius, 1, 0});
        }
    }
    std::fill_n(lamps, 48, 0.f);
    int lamp = 0;
    for (const auto &item : frame.items) {
        if (lamp < 12 && (item.mesh.rfind("unit:", 0) == 0 || item.mesh.rfind("house:", 0) == 0)) {
            float *light = lamps + 4 * lamp++;
            light[0] = item.x + std::sin(item.yaw) * item.radius * .7f;
            light[1] = item.y + 1.65f;
            light[2] = item.z + std::cos(item.yaw) * item.radius * .7f;
            light[3] = item.mesh.rfind("house:", 0) == 0 ? 1.5f : 1.f;
        }
        if (!finite(item.x) || !finite(item.y) || !finite(item.z) || !finite(item.scale) || item.scale <= 0 ||
            !finite(item.yaw) || !finite(item.radius) || item.radius < 0 || !finite(item.scaleX) ||
            item.scaleX <= 0)
            return SDL_SetError("Objeto de mundo inválido");
        auto m = byName.find(item.mesh);
        if (m == byName.end()) {
            SDL_SetError("Falta malla de mundo %s", item.mesh.c_str());
            return false;
        }
        groups[m->second].push_back(
            {item.x, item.y, item.z, item.scale, item.yaw, item.radius, item.scaleX, 0});
    }
    uint64_t totalInstances = 0;
    for (const auto &g : groups)
        totalInstances += g.size();
    if (totalInstances > 200000)
        return SDL_SetError("Demasiadas instancias de mundo");
    instanceCapacity = Uint32(std::max<uint64_t>(1, totalInstances));
    std::vector<Instance> sunInstances;
    sunInstances.reserve(size_t(totalInstances));
    std::vector<Batch> sunBatches;
    for (size_t i = 0; i < groups.size(); ++i) {
        Uint32 first = Uint32(sunInstances.size());
        sunInstances.insert(sunInstances.end(), groups[i].begin(), groups[i].end());
        if (!groups[i].empty())
            sunBatches.push_back({i, first, Uint32(groups[i].size())});
    }
    float minY = std::numeric_limits<float>::max(), maxY = -minY;
    for (const auto &v : terrainData) {
        minY = std::min(minY, v.y);
        maxY = std::max(maxY, v.y);
    }
    sunVP = sunMatrix(bounds, minY - 15, maxY + 100);
    terrainIndexCount = Uint32(terrainIndex.size());
    waterCount = Uint32(waterData.size());
    biome = frame.biome;
    night = frame.night;
    // Scene GPU upload follows below; all geometry stays owned until close().
    const uint64_t groundBytes = uint64_t(terrainData.size()) * sizeof(GroundVertex),
                   groundIndexBytes = uint64_t(terrainIndex.size()) * 4;
    const uint64_t waterBytes = uint64_t(waterData.size()) * sizeof(GroundVertex);
    uint64_t total = vertexData.size() + indexData.size() + groundBytes + groundIndexBytes + waterBytes +
                     sunInstances.size() * sizeof(Instance);
    for (const auto &t : textures)
        total += t.pixels.size();
    if (!total || total > 512ull * 1024 * 1024 || groundBytes > UINT32_MAX || groundIndexBytes > UINT32_MAX ||
        waterBytes > UINT32_MAX)
        return SDL_SetError("Recursos del mundo demasiado grandes");
    SDL_GPUBufferCreateInfo b{};
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
    b.size = Uint32(vertexData.size());
    vertices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_INDEX;
    b.size = Uint32(indexData.size());
    indices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
    b.size = Uint32(groundBytes);
    terrainVertices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_INDEX;
    b.size = Uint32(groundIndexBytes);
    terrainIndices = SDL_CreateGPUBuffer(gpu, &b);
    if (waterBytes) {
        b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
        b.size = Uint32(waterBytes);
        waterVertices = SDL_CreateGPUBuffer(gpu, &b);
    }
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
    b.size = instanceCapacity * sizeof(Instance);
    instances = SDL_CreateGPUBuffer(gpu, &b);
    if (!vertices || !indices || !terrainVertices || !terrainIndices || !instances ||
        (waterBytes && !waterVertices))
        return false;
    SDL_GPUTransferBufferCreateInfo it{};
    it.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
    it.size = instanceCapacity * sizeof(Instance);
    instanceTransfer = SDL_CreateGPUTransferBuffer(gpu, &it);
    if (!instanceTransfer)
        return false;
    SDL_GPUTextureCreateInfo shadowInfo{};
    shadowInfo.type = SDL_GPU_TEXTURETYPE_2D;
    shadowInfo.format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    shadowInfo.usage = SDL_GPU_TEXTUREUSAGE_DEPTH_STENCIL_TARGET | SDL_GPU_TEXTUREUSAGE_SAMPLER;
    shadowInfo.width = shadowInfo.height = 2048;
    shadowInfo.layer_count_or_depth = shadowInfo.num_levels = 1;
    shadowInfo.sample_count = SDL_GPU_SAMPLECOUNT_1;
    sunDepth = SDL_CreateGPUTexture(gpu, &shadowInfo);
    if (!sunDepth)
        return false;
    for (auto &t : textures) {
        SDL_GPUTextureCreateInfo c{};
        c.type = SDL_GPU_TEXTURETYPE_2D;
        c.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        c.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER | SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
        for (Uint32 size = std::max(t.w, t.h); size > 1; size >>= 1)
            ++t.levels;
        c.width = t.w;
        c.height = t.h;
        c.layer_count_or_depth = 1;
        c.num_levels = t.levels;
        c.sample_count = SDL_GPU_SAMPLECOUNT_1;
        t.gpu = SDL_CreateGPUTexture(gpu, &c);
        if (!t.gpu)
            return false;
    }
    std::vector<uint8_t> upload;
    upload.reserve(size_t(total));
    auto pack = [&](const void *ptr, size_t count) {
        Uint32 pos = Uint32(upload.size());
        if (count) {
            const auto *p = static_cast<const uint8_t *>(ptr);
            upload.insert(upload.end(), p, p + count);
        }
        return pos;
    };
    Uint32 vo = pack(vertexData.data(), vertexData.size()), io = pack(indexData.data(), indexData.size());
    Uint32 go = pack(terrainData.data(), size_t(groundBytes)),
           gio = pack(terrainIndex.data(), size_t(groundIndexBytes));
    Uint32 wo = pack(waterData.data(), size_t(waterBytes));
    Uint32 sunOffset = pack(sunInstances.data(), sunInstances.size() * sizeof(Instance));
    std::vector<Uint32> textureOffsets;
    for (const auto &t : textures)
        textureOffsets.push_back(pack(t.pixels.data(), t.pixels.size()));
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
    auto pushBuffer = [&](SDL_GPUBuffer *buffer, Uint32 offset, Uint32 bytes) {
        SDL_GPUTransferBufferLocation src{transfer, offset};
        SDL_GPUBufferRegion dst{buffer, 0, bytes};
        SDL_UploadToGPUBuffer(copy, &src, &dst, false);
    };
    pushBuffer(vertices, vo, Uint32(vertexData.size()));
    pushBuffer(indices, io, Uint32(indexData.size()));
    pushBuffer(terrainVertices, go, Uint32(groundBytes));
    pushBuffer(terrainIndices, gio, Uint32(groundIndexBytes));
    if (waterBytes)
        pushBuffer(waterVertices, wo, Uint32(waterBytes));
    if (!sunInstances.empty())
        pushBuffer(instances, sunOffset, Uint32(sunInstances.size() * sizeof(Instance)));
    for (size_t i = 0; i < textures.size(); i++) {
        const auto &t = textures[i];
        SDL_GPUTextureTransferInfo src{};
        src.transfer_buffer = transfer;
        src.offset = textureOffsets[i];
        src.pixels_per_row = t.w;
        src.rows_per_layer = t.h;
        SDL_GPUTextureRegion dst{};
        dst.texture = t.gpu;
        dst.w = t.w;
        dst.h = t.h;
        dst.d = 1;
        SDL_UploadToGPUTexture(copy, &src, &dst, false);
    }
    SDL_EndGPUCopyPass(copy);
    for (const auto &t : textures)
        if (t.levels > 1)
            SDL_GenerateMipmapsForGPUTexture(cmd, t.gpu);
    SDL_GPUDepthStencilTargetInfo sunTarget{};
    sunTarget.texture = sunDepth;
    sunTarget.clear_depth = 1;
    sunTarget.load_op = SDL_GPU_LOADOP_CLEAR;
    sunTarget.store_op = SDL_GPU_STOREOP_STORE;
    sunTarget.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
    sunTarget.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
    SDL_GPURenderPass *sunPass = SDL_BeginGPURenderPass(cmd, nullptr, 0, &sunTarget);
    if (!sunPass) {
        SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    SDL_PushGPUVertexUniformData(cmd, 0, &sunVP, sizeof(sunVP));
    SDL_BindGPUGraphicsPipeline(sunPass, sunPipeline);
    for (const auto &batch : sunBatches) {
        const auto &m = meshes[batch.mesh];
        SDL_GPUBufferBinding vb[] = {{vertices, m.voffset},
                                     {instances, batch.first * Uint32(sizeof(Instance))}};
        SDL_GPUBufferBinding ib{indices, m.ioffset};
        SDL_GPUTextureSamplerBinding tex{textures[m.texture].gpu, clampSampler};
        SDL_BindGPUVertexBuffers(sunPass, 0, vb, 2);
        SDL_BindGPUIndexBuffer(sunPass, &ib, SDL_GPU_INDEXELEMENTSIZE_32BIT);
        SDL_BindGPUFragmentSamplers(sunPass, 0, &tex, 1);
        SDL_DrawGPUIndexedPrimitives(sunPass, m.icount, batch.count, 0, 0, 0);
    }
    SDL_EndGPURenderPass(sunPass);
    const bool submitted = SDL_SubmitGPUCommandBuffer(cmd);
    SDL_ReleaseGPUTransferBuffer(gpu, transfer);
    if (!submitted)
        return false;
    for (auto &t : textures)
        std::vector<uint8_t>().swap(t.pixels);
    loaded = true;
    return true;
}

bool WorldRenderer::Impl::pipelines() {
    SDL_GPUShader *fullVS = compile(gpu, "screenVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 0, 0),
                  *skyPS = compile(gpu, "skyPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 0),
                  *terrainVS = compile(gpu, "terrainVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *terrainPS = compile(gpu, "terrainPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 2),
                  *propVS = compile(gpu, "propVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *propPS = compile(gpu, "propPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 2),
                  *waterPS = compile(gpu, "waterPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 2),
                  *sunPS = compile(gpu, "sunPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1),
                  *shadowVS = compile(gpu, "shadowVS", "vs_5_1", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *shadowPS = compile(gpu, "shadowPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0),
                  *screenPS = compile(gpu, "screenPS", "ps_5_1", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1);
    if (fullVS && skyPS && terrainVS && terrainPS && propVS && propPS && waterPS && sunPS && shadowVS &&
        shadowPS && screenPS) {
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
        p.vertex_shader = fullVS;
        p.fragment_shader = skyPS;
        sky = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        SDL_GPUVertexBufferDescription gv{};
        gv.slot = 0;
        gv.pitch = sizeof(GroundVertex);
        gv.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        const SDL_GPUVertexAttribute ga[] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},
                                             {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
                                             {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24},
                                             {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 32}};
        p.vertex_shader = terrainVS;
        p.fragment_shader = terrainPS;
        p.vertex_input_state = {&gv, 1, ga, 4};
        p.depth_stencil_state.enable_depth_test = true;
        p.depth_stencil_state.enable_depth_write = true;
        p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
        terrain = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        out.blend_state.enable_blend = true;
        out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
        out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
        out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
        out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
        p.fragment_shader = waterPS;
        water = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        SDL_GPUVertexBufferDescription sv{};
        sv.slot = 0;
        sv.pitch = sizeof(Instance);
        sv.input_rate = SDL_GPU_VERTEXINPUTRATE_INSTANCE;
        const SDL_GPUVertexAttribute sa[] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 0},
                                             {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 16}};
        p.vertex_shader = shadowVS;
        p.fragment_shader = shadowPS;
        p.vertex_input_state = {&sv, 1, sa, 2};
        p.depth_stencil_state.enable_depth_write = false;
        shadows = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        SDL_GPUVertexBufferDescription pv[2]{};
        pv[0].slot = 0;
        pv[0].pitch = 32;
        pv[0].input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
        pv[1].slot = 1;
        pv[1].pitch = sizeof(Instance);
        pv[1].input_rate = SDL_GPU_VERTEXINPUTRATE_INSTANCE;
        const SDL_GPUVertexAttribute pa[] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},
                                             {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
                                             {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24},
                                             {3, 1, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 0},
                                             {4, 1, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 16}};
        p.vertex_shader = propVS;
        p.fragment_shader = propPS;
        p.vertex_input_state = {pv, 2, pa, 5};
        p.depth_stencil_state.enable_depth_write = true;
        out.blend_state = {};
        props = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        p.fragment_shader = sunPS;
        p.target_info.num_color_targets = 0;
        p.target_info.color_target_descriptions = nullptr;
        sunPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        p.target_info.num_color_targets = 1;
        p.target_info.color_target_descriptions = &out;
        p.vertex_shader = fullVS;
        p.fragment_shader = screenPS;
        p.vertex_input_state = {};
        p.depth_stencil_state = {};
        p.target_info.has_depth_stencil_target = false;
        screen = SDL_CreateGPUGraphicsPipeline(gpu, &p);
    }
    if (fullVS)
        SDL_ReleaseGPUShader(gpu, fullVS);
    if (skyPS)
        SDL_ReleaseGPUShader(gpu, skyPS);
    if (terrainVS)
        SDL_ReleaseGPUShader(gpu, terrainVS);
    if (terrainPS)
        SDL_ReleaseGPUShader(gpu, terrainPS);
    if (propVS)
        SDL_ReleaseGPUShader(gpu, propVS);
    if (propPS)
        SDL_ReleaseGPUShader(gpu, propPS);
    if (waterPS)
        SDL_ReleaseGPUShader(gpu, waterPS);
    if (sunPS)
        SDL_ReleaseGPUShader(gpu, sunPS);
    if (shadowVS)
        SDL_ReleaseGPUShader(gpu, shadowVS);
    if (shadowPS)
        SDL_ReleaseGPUShader(gpu, shadowPS);
    if (screenPS)
        SDL_ReleaseGPUShader(gpu, screenPS);
    if (!(sky && terrain && props && water && sunPipeline && shadows && screen))
        return false;
    SDL_GPUSamplerCreateInfo s{};
    s.min_filter = s.mag_filter = SDL_GPU_FILTER_LINEAR;
    s.mipmap_mode = SDL_GPU_SAMPLERMIPMAPMODE_LINEAR;
    s.max_lod = 16;
    s.address_mode_u = s.address_mode_v = s.address_mode_w = SDL_GPU_SAMPLERADDRESSMODE_CLAMP_TO_EDGE;
    clampSampler = SDL_CreateGPUSampler(gpu, &s);
    s.address_mode_u = s.address_mode_v = SDL_GPU_SAMPLERADDRESSMODE_REPEAT;
    repeatSampler = SDL_CreateGPUSampler(gpu, &s);
    s.address_mode_u = s.address_mode_v = s.address_mode_w = SDL_GPU_SAMPLERADDRESSMODE_CLAMP_TO_EDGE;
    s.min_filter = s.mag_filter = SDL_GPU_FILTER_LINEAR;
    s.enable_compare = true;
    s.compare_op = SDL_GPU_COMPAREOP_LESS_OR_EQUAL;
    s.mipmap_mode = SDL_GPU_SAMPLERMIPMAPMODE_NEAREST;
    s.max_lod = 0;
    sunSampler = SDL_CreateGPUSampler(gpu, &s);
    return clampSampler && repeatSampler && sunSampler;
}

bool WorldRenderer::Impl::resize(Uint32 w, Uint32 h) {
    if (color && depth && width == w && height == h)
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
void WorldRenderer::Impl::clearScene() {
    if (!gpu)
        return;
    if (color)
        SDL_ReleaseGPUTexture(gpu, color);
    if (depth)
        SDL_ReleaseGPUTexture(gpu, depth);
    if (sunDepth)
        SDL_ReleaseGPUTexture(gpu, sunDepth);
    sunDepth = nullptr;
    color = depth = nullptr;
    width = height = 0;
    if (vertices)
        SDL_ReleaseGPUBuffer(gpu, vertices);
    if (indices)
        SDL_ReleaseGPUBuffer(gpu, indices);
    if (terrainVertices)
        SDL_ReleaseGPUBuffer(gpu, terrainVertices);
    if (terrainIndices)
        SDL_ReleaseGPUBuffer(gpu, terrainIndices);
    if (waterVertices)
        SDL_ReleaseGPUBuffer(gpu, waterVertices);
    if (instances)
        SDL_ReleaseGPUBuffer(gpu, instances);
    if (instanceTransfer)
        SDL_ReleaseGPUTransferBuffer(gpu, instanceTransfer);
    vertices = indices = terrainVertices = terrainIndices = waterVertices = instances = nullptr;
    instanceTransfer = nullptr;
    for (auto &t : textures)
        if (t.gpu)
            SDL_ReleaseGPUTexture(gpu, t.gpu);
    textures.clear();
    meshes.clear();
    byName.clear();
    groups.clear();
    batches.clear();
    terrainIndexCount = waterCount = instanceCapacity = visibleCount = 0;
    loaded = prepared = false;
}
void WorldRenderer::Impl::destroy() {
    if (!gpu)
        return;
    clearScene();
    if (clampSampler)
        SDL_ReleaseGPUSampler(gpu, clampSampler);
    if (repeatSampler)
        SDL_ReleaseGPUSampler(gpu, repeatSampler);
    if (sunSampler)
        SDL_ReleaseGPUSampler(gpu, sunSampler);
    if (sky)
        SDL_ReleaseGPUGraphicsPipeline(gpu, sky);
    if (terrain)
        SDL_ReleaseGPUGraphicsPipeline(gpu, terrain);
    if (props)
        SDL_ReleaseGPUGraphicsPipeline(gpu, props);
    if (water)
        SDL_ReleaseGPUGraphicsPipeline(gpu, water);
    if (shadows)
        SDL_ReleaseGPUGraphicsPipeline(gpu, shadows);
    if (screen)
        SDL_ReleaseGPUGraphicsPipeline(gpu, screen);
    if (sunPipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, sunPipeline);
    gpu = nullptr;
}
WorldRenderer::WorldRenderer() = default;
WorldRenderer::~WorldRenderer() {
    release();
}
bool WorldRenderer::init(SDL_GPUDevice *gpu, SDL_GPUTextureFormat format) {
    if (impl)
        return true;
    if (!gpu) {
        error = "Dispositivo gráfico no disponible";
        return false;
    }
    auto p = std::make_unique<Impl>();
    p->gpu = gpu;
    p->format = format;
    if (!p->pipelines()) {
        error = SDL_GetError();
        p->destroy();
        return false;
    }
    impl = std::move(p);
    error.clear();
    return true;
}
bool WorldRenderer::load(const WorldFrame &frame) {
    if (!impl) {
        error = "Renderer del mundo no inicializado";
        return false;
    }
    impl->clearScene();
    if (!impl->loadFrame(frame)) {
        error = SDL_GetError();
        impl->clearScene();
        return false;
    }
    error.clear();
    return true;
}
void WorldRenderer::close() {
    if (impl)
        impl->clearScene();
}
void WorldRenderer::release() {
    if (impl) {
        impl->destroy();
        impl.reset();
    }
}

bool WorldRenderer::prepare(SDL_GPUCommandBuffer *cmd, const WorldCamera &cam, int w, int h, float elapsed) {
    if (!impl || !impl->loaded || !cmd || w <= 0 || h <= 0 || !finite(elapsed) || !finite(cam.x) ||
        !finite(cam.y) || !finite(cam.z) || !finite(cam.yaw) || !finite(cam.pitch) || !finite(cam.distance) ||
        cam.distance <= 0) {
        error = "Cámara o mundo no válidos";
        return false;
    }
    auto &p = *impl;
    if (!p.resize(Uint32(w), Uint32(h))) {
        error = SDL_GetError();
        return false;
    }
    V3 eye, forward;
    Matrix vp = cameraMatrix(cam, float(w) / h, eye, forward);
    std::vector<Instance> visible;
    visible.reserve(p.instanceCapacity);
    p.batches.clear();
    for (size_t id = 0; id < p.groups.size(); id++) {
        Uint32 first = Uint32(visible.size());
        for (const auto &item : p.groups[id]) {
            const V3 d = {item.x - eye.x, item.y - eye.y, item.z - eye.z};
            const float radius = std::max(.5f, item.radius);
            if (dot(d, forward) < -radius || dot(d, d) > (225 + radius) * (225 + radius))
                continue;
            visible.push_back(item);
        }
        const Uint32 count = Uint32(visible.size()) - first;
        if (count)
            p.batches.push_back({id, first, count});
    }
    p.visibleCount = Uint32(visible.size());
    if (!visible.empty()) {
        void *mapped = SDL_MapGPUTransferBuffer(p.gpu, p.instanceTransfer, true);
        if (!mapped) {
            error = SDL_GetError();
            return false;
        }
        std::memcpy(mapped, visible.data(), visible.size() * sizeof(Instance));
        SDL_UnmapGPUTransferBuffer(p.gpu, p.instanceTransfer);
        SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) {
            error = SDL_GetError();
            return false;
        }
        SDL_GPUTransferBufferLocation src{p.instanceTransfer, 0};
        SDL_GPUBufferRegion dst{p.instances, 0, Uint32(visible.size() * sizeof(Instance))};
        SDL_UploadToGPUBuffer(copy, &src, &dst, true);
        SDL_EndGPUCopyPass(copy);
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
    const float palettes[6][3] = {{.74f, .72f, .60f}, {.67f, .75f, .69f}, {.65f, .73f, .68f},
                                  {.57f, .55f, .53f}, {.75f, .64f, .52f}, {.81f, .73f, .61f}};
    struct Scene {
        float eyeNight[4], visual[4], fog[4], bounds[4], lamps[48], sunVP[16];
    } scene{};
    std::copy_n(p.lamps, 48, scene.lamps);
    std::copy_n(p.sunVP.x, 16, scene.sunVP);
    scene.eyeNight[0] = eye.x;
    scene.eyeNight[1] = eye.y;
    scene.eyeNight[2] = eye.z;
    scene.eyeNight[3] = p.night;
    scene.visual[0] = elapsed;
    scene.visual[1] = float(p.biome);
    scene.visual[2] = float(w);
    scene.visual[3] = float(h);
    std::copy(p.bounds, p.bounds + 4, scene.bounds);
    for (int i = 0; i < 3; i++) {
        const float dark[] = {.17f, .21f, .27f};
        scene.fog[i] = palettes[p.biome][i] * (1 - p.night) + dark[i] * p.night;
    }
    SDL_PushGPUFragmentUniformData(cmd, 0, &scene, sizeof(scene));
    SDL_BindGPUGraphicsPipeline(pass, p.sky);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
    SDL_PushGPUVertexUniformData(cmd, 0, &vp, sizeof(vp));
    SDL_BindGPUGraphicsPipeline(pass, p.terrain);
    SDL_GPUBufferBinding terrainV{p.terrainVertices, 0}, terrainI{p.terrainIndices, 0};
    SDL_BindGPUVertexBuffers(pass, 0, &terrainV, 1);
    SDL_BindGPUIndexBuffer(pass, &terrainI, SDL_GPU_INDEXELEMENTSIZE_32BIT);
    SDL_GPUTextureSamplerBinding ground[] = {{p.textures[p.groundTexture].gpu, p.repeatSampler},
                                             {p.sunDepth, p.sunSampler}};
    SDL_BindGPUFragmentSamplers(pass, 0, ground, 2);
    SDL_DrawGPUIndexedPrimitives(pass, p.terrainIndexCount, 1, 0, 0, 0);
    if (p.waterCount) {
        SDL_BindGPUGraphicsPipeline(pass, p.water);
        SDL_BindGPUFragmentSamplers(pass, 0, ground, 2);
        SDL_GPUBufferBinding waterV{p.waterVertices, 0};
        SDL_BindGPUVertexBuffers(pass, 0, &waterV, 1);
        SDL_DrawGPUPrimitives(pass, p.waterCount, 1, 0, 0);
    }
    if (p.visibleCount) {
        SDL_BindGPUGraphicsPipeline(pass, p.shadows);
        SDL_GPUBufferBinding all{p.instances, 0};
        SDL_BindGPUVertexBuffers(pass, 0, &all, 1);
        SDL_DrawGPUPrimitives(pass, 6, p.visibleCount, 0, 0);
        SDL_BindGPUGraphicsPipeline(pass, p.props);
        for (const auto &batch : p.batches) {
            const auto &m = p.meshes[batch.mesh];
            SDL_GPUBufferBinding bindings[] = {{p.vertices, m.voffset},
                                               {p.instances, batch.first * Uint32(sizeof(Instance))}};
            SDL_GPUBufferBinding index{p.indices, m.ioffset};
            SDL_GPUTextureSamplerBinding tex[] = {{p.textures[m.texture].gpu, p.clampSampler},
                                                  {p.sunDepth, p.sunSampler}};
            SDL_BindGPUVertexBuffers(pass, 0, bindings, 2);
            SDL_BindGPUIndexBuffer(pass, &index, SDL_GPU_INDEXELEMENTSIZE_32BIT);
            SDL_BindGPUFragmentSamplers(pass, 0, tex, 2);
            SDL_DrawGPUIndexedPrimitives(pass, m.icount, batch.count, 0, 0, 0);
        }
    }
    SDL_EndGPURenderPass(pass);
    p.prepared = true;
    error.clear();
    return true;
}
void WorldRenderer::draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int, int) {
    if (!impl || !impl->prepared || !cmd || !pass)
        return;
    SDL_BindGPUGraphicsPipeline(pass, impl->screen);
    SDL_GPUTextureSamplerBinding image{impl->color, impl->clampSampler};
    SDL_BindGPUFragmentSamplers(pass, 0, &image, 1);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
}
