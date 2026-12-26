#include <optional>
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "world-renderer.h"
#include "motion/sample-rows.h"
#include "motion/render-palette.h"
#include "defense-effects.h"
#include "actor-assets.h"
#include "worker-lashes.h"
#include "worker-ears.h"
#include "older-rest.h"
#include "worker-grip.h"
#include "older-lids.h"
#include "cast-expression.h"
#include "tutorial-guardian-gestures.h"
#include "guardian-voice-pose.h"
#include "upload-stager-sdl.h"
#include "world-upload-finish-sdl.h"
#include "world-upload-sources.h"
#include "world-create-plan.h"
#include "world-retirement.h"
#include "shader-library.h"
#include "geometry/selection.h"
#include "world-geometry-pack.h"
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <future>
#include <thread>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <limits>
#include <stdexcept>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace {
// CPU wall time for one load only. No timing or output when tracing is disabled.
struct LoadTrace {
    using Clock = std::chrono::steady_clock;
    using Time = Clock::time_point;
    bool enabled = false, ok = false;
    Time start{}, phaseStart{};
    uint64_t readWgl = 0, readSky = 0, readOther = 0;
    uint64_t preGpu = 0, gpuCreate = 0, staging = 0, recordSubmit = 0;
    int phase = 0;
    static uint64_t ns(Time a, Time b) {
        return uint64_t(std::chrono::duration_cast<std::chrono::nanoseconds>(b-a).count());
    }
    LoadTrace() {
        const char *target = SDL_getenv("WG_FRAME_TRACE");
        enabled = target && *target;
        if (enabled) start = phaseStart = Clock::now();
    }
    void next() {
        if (!enabled) return;
        const Time now = Clock::now();
        const uint64_t elapsed = ns(phaseStart, now);
        if (phase == 0) preGpu += elapsed;
        else if (phase == 1) gpuCreate += elapsed;
        else if (phase == 2) staging += elapsed;
        else if (phase == 3) recordSubmit += elapsed;
        ++phase; phaseStart = now;
    }
    ~LoadTrace() {
        if (!enabled) return;
        const Time end = Clock::now();
        const uint64_t current = ns(phaseStart, end);
        if (phase == 0) preGpu += current;
        else if (phase == 1) gpuCreate += current;
        else if (phase == 2) staging += current;
        else if (phase == 3) recordSubmit += current;
        const uint64_t reads = readWgl + readSky + readOther;
        const uint64_t cpu = preGpu >= reads ? preGpu - reads : 0;
        const uint64_t total = ns(start, end);
        const uint64_t known = preGpu + gpuCreate + staging + recordSubmit;
        std::fprintf(stderr, "WG_LOAD_FRAME ok=%d read_wgl_ms=%.3f read_sky_ms=%.3f read_other_ms=%.3f cpu_prepare_ms=%.3f gpu_create_cpu_ms=%.3f staging_cpu_ms=%.3f record_submit_cpu_ms=%.3f remainder_ms=%.3f total_ms=%.3f\n",
                     ok ? 1 : 0, readWgl/1e6, readSky/1e6, readOther/1e6, cpu/1e6,
                     gpuCreate/1e6, staging/1e6, recordSubmit/1e6,
                     (total >= known ? total-known : 0)/1e6, total/1e6);
    }
};
thread_local LoadTrace *activeLoadTrace = nullptr;
struct LoadTraceScope {
    LoadTrace trace;
    LoadTrace *previous;
    LoadTraceScope() : previous(activeLoadTrace) { if (trace.enabled) activeLoadTrace = &trace; }
    ~LoadTraceScope() { activeLoadTrace = previous; }
};
struct LoadReadScope {
    LoadTrace *trace;
    const std::filesystem::path &path;
    LoadTrace::Time start{};
    explicit LoadReadScope(const std::filesystem::path &p) : trace(activeLoadTrace), path(p) {
        if (trace) start = LoadTrace::Clock::now();
    }
    ~LoadReadScope() {
        if (!trace) return;
        const auto elapsed = LoadTrace::ns(start, LoadTrace::Clock::now());
        if (path.extension() == ".wgl") trace->readWgl += elapsed;
        else if (path.filename() == "sky-day.rgba" || path.filename() == "sky-night.rgba") trace->readSky += elapsed;
        else trace->readOther += elapsed;
    }
};
struct V3 {
    float x, y, z;
};
struct Matrix {
    float x[16]{};
};
float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
V3 sub(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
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
constexpr float worldHalfFov = 20.f * 3.14159265f / 180.f;
Matrix cameraMatrix(const WorldCamera &c, float aspect, V3 &eye, V3 &forward) {
    // The reveal looks up. Gameplay input retains its own orbit limits.
    float pitch = std::clamp(c.pitch, -1.50f, 1.48f), distance = std::clamp(c.distance, 2.f, 300.f);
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
    const float nearZ = .1f, farZ = 450.f, k = 1 / std::tan(worldHalfFov);
    p.x[0] = k / aspect;
    p.x[5] = k;
    p.x[10] = farZ / (farZ - nearZ);
    p.x[11] = 1;
    p.x[14] = -nearZ * farZ / (farZ - nearZ);
    return multiply(p, v);
}
// Proyección fija en espacio de luz; cubre la escena completa, no la cámara.
Matrix sunMatrix(const float bounds[4], float minY, float maxY) {
    V3 forward = unit({.4f, -.8f, -.6f});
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
SDL_GPUShader *createShader(SDL_GPUDevice *gpu, const char *entry, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers, Uint32 storageBuffers = 0,
                       const char *module = "world") {
    return wild::shaders::create(gpu, module, entry,
                                 stage, uniforms, samplers, storageBuffers);
}
bool readBytes(const std::filesystem::path &path, std::vector<uint8_t> &out, size_t maximum,
               const std::atomic_bool *cancelled) {
    LoadReadScope timing(path);
    std::ifstream f(path, std::ios::binary | std::ios::ate);
    if (!f)
        return false;
    const auto len = f.tellg();
    if (len < 0 || static_cast<uint64_t>(len) > maximum)
        return false;
    f.seekg(0);
    if (cancelled && cancelled->load(std::memory_order_relaxed)) return false;
    out.resize(static_cast<size_t>(len));
    for (size_t offset = 0; offset < out.size();) {
        if (cancelled && cancelled->load(std::memory_order_relaxed)) return false;
        const size_t count = std::min<size_t>(1024 * 1024, out.size() - offset);
        if (!f.read(reinterpret_cast<char *>(out.data() + offset), std::streamsize(count))) return false;
        offset += count;
    }
    return true;
}
// Plan a single upload without duplicating all pixels and geometry on the heap.
// D3D12 can copy RGBA8 rows directly from 512-byte offsets with 256-byte pitch.
class UploadLayout {
    struct Span {
        const void *data;
        size_t bytes, pitch, rows, offset;
    };
    std::vector<Span> spans;
    uint64_t size = 0;

  public:
    Uint32 buffer(const void *data, size_t bytes) {
        const auto offset = size;
        if (bytes)
            spans.push_back({data, bytes, bytes, 1, size_t(offset)});
        size += bytes;
        return Uint32(offset);
    }
    Uint32 stream(const ActorStream &stream) {
        const auto start = size;
        for (const auto &slice : stream.slices)
            buffer(slice.data, slice.length);
        return Uint32(start);
    }
    static Uint32 rowPixels(Uint32 width) { return (width + 63u) & ~63u; }
    Uint32 rgba(const uint8_t *pixels, size_t length, Uint32 width, Uint32 height) {
        const auto offset = (size + 511) & ~uint64_t(511);
        const size_t pitch = size_t(rowPixels(width)) * 4;
        const size_t row = size_t(width) * 4;
        if (!width || !height || uint64_t(row) * height != length)
            throw std::runtime_error("Invalid upload dimensions");
        spans.push_back({pixels, row, pitch, height, size_t(offset)});
        size = offset + pitch * uint64_t(height);
        return Uint32(offset);
    }
    SDL_GPUTransferBuffer *stage(SDL_GPUDevice *gpu) const {
        if (!size || size > 512ull * 1024 * 1024) {
            SDL_SetError("Invalid GPU upload size");
            return nullptr;
        }
        SDL_GPUTransferBufferCreateInfo ti{};
        ti.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        ti.size = Uint32(size);
        auto *transfer = SDL_CreateGPUTransferBuffer(gpu, &ti);
        if (!transfer)
            return nullptr;
        auto *mapped = static_cast<uint8_t *>(SDL_MapGPUTransferBuffer(gpu, transfer, false));
        if (!mapped) {
            SDL_ReleaseGPUTransferBuffer(gpu, transfer);
            return nullptr;
        }
        for (const auto &s : spans) {
            auto *dst = mapped + s.offset;
            auto *src = static_cast<const uint8_t *>(s.data);
            if (s.bytes == s.pitch)
                std::memcpy(dst, src, s.bytes * s.rows);
            else
                for (size_t y = 0; y < s.rows; ++y)
                    std::memcpy(dst + y * s.pitch, src + y * s.bytes, s.bytes);
        }
        SDL_UnmapGPUTransferBuffer(gpu, transfer);
        return transfer;
    }
};
struct GroundVertex {
    float x, y, z, nx, ny, nz, u, v, r, g, b, wear = 0, cover = 0;
};
struct Instance {
    float x, y, z, scale, yaw, radius, scaleX, pad;
};
static_assert(sizeof(Instance) == 32);
struct Mesh {
    std::string name;
    Uint32 texture = 0, vcount = 0, icount = 0, voffset = 0, ioffset = 0;
    wild::geometry::Range clusters;
};
struct Texture {
    Uint32 w = 0, h = 0, levels = 1;
    std::vector<uint8_t> pixels;
    SDL_GPUTexture *gpu = nullptr;
    bool panorama = false;
};
struct Batch {
    size_t mesh = 0;
    Uint32 first = 0, count = 0;
};
#include "world-meadow.h"
struct ActorGpuImage {
    SDL_GPUTexture *srgb = nullptr, *linear = nullptr;
    Uint32 levels = 1;
};
bool beastModel(const std::string &model) {
    return model == "warthog" || model == "lion" || model == "hyena" || model == "buffalo" || model == "rhino";
}
struct VoiceRig {
    GuardianGestureBank cues;
    GuardianVoicePose pose;
};
struct ActorGpu {
    std::unique_ptr<VoiceRig> voiceRig;
#ifdef WILD_GUARDIAN_FACE_BANK
    std::unique_ptr<GuardianFaceBank> face;
    SDL_GPUBuffer *deltas = nullptr;
#endif
    explicit ActorGpu(SDL_GPUDevice *device) : gpu(device) {}
    ActorGpu(const ActorGpu &) = delete;
    ActorGpu &operator=(const ActorGpu &) = delete;
    ~ActorGpu();
    SDL_GPUDevice *gpu;
    Uint64 lastSeen = 0;
    ActorPackage data;
    SDL_GPUBuffer *vertices = nullptr, *indices = nullptr, *matrices = nullptr;
    std::vector<ActorGpuImage> images;
    int lashSkin = -1, lashLids = -1;
};
ActorGpu::~ActorGpu() {
#ifdef WILD_GUARDIAN_FACE_BANK
    if (deltas)
        SDL_ReleaseGPUBuffer(gpu, deltas);
#endif
    if (vertices)
        SDL_ReleaseGPUBuffer(gpu, vertices);
    if (indices)
        SDL_ReleaseGPUBuffer(gpu, indices);
    if (matrices)
        SDL_ReleaseGPUBuffer(gpu, matrices);
    for (auto &image : images) {
        if (image.srgb)
            SDL_ReleaseGPUTexture(gpu, image.srgb);
        if (image.linear)
            SDL_ReleaseGPUTexture(gpu, image.linear);
    }
}
const ActorClip *actorClip(const ActorPackage &asset, const std::string &model,
                           const std::string &requested) {
    auto find = [&](const std::string &name) -> const ActorClip * {
        for (const auto &clip : asset.clips)
            if (clip.name == name)
                return &clip;
        return nullptr;
    };
    if (auto *exact = find(requested))
        return exact;
    const bool person =
        model == "olderMale" || model == "olderFemale" || model == "youngMale" || model == "youngFemale";
    if (requested == "walk")
        return find(person ? "Walk_Skip" : "Walking");
    if (requested == "run")
        return find(person ? "Run" : "Running");
    if (requested == "idle")
        return find(person ? "Idle" : "Walking");
    if (requested == "plant")
        return find("Plant");
    if (requested == "harvest")
        return find("Harvest");
    if (requested == "carry")
        return find("Carry_Crate");
    if (requested == "water")
        return find("Water");
    if (requested == "fall")
        return find("Fall");
    if (requested == "getup")
        return find("Worker_GetUp");
    if (requested == "alert")
        return find("Alert");
    if (requested == "attack")
        return find("Charged_Upward_Slash");
    if (requested == "Dig")
        return find("Harvest");
    return nullptr;
}
bool finite(float v) { return std::isfinite(v); }

bool appendChunkGeometry(const WorldChunk &chunk, std::vector<GroundVertex> &terrain,
                         std::vector<GroundVertex> &water) {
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
    for (size_t i = 0; i < chunk.water.size(); i += 3) {
        const float x = chunk.water[i], y = chunk.water[i + 1], z = chunk.water[i + 2];
        water.push_back({x, y, z, 0, 1, 0, x / 12, z / 12, 1, 1, 1});
    }
    return true;
}

// Appends one validated WGL1 package; the scene owns the resulting arrays.
bool appendWGL(const std::filesystem::path &path, const std::filesystem::path &packs,
               std::vector<wild::geometry::Meshlet> &clusters,
               std::vector<Mesh> &meshes, std::vector<Texture> &textures,
               std::unordered_map<std::string, size_t> &byName, std::vector<uint8_t> &verts,
               std::vector<uint8_t> &inds, const std::atomic_bool *cancelled) {
    std::vector<uint8_t> data;
    if (!readBytes(path, data, 256 * 1024 * 1024, cancelled) || data.size() < 24)
        return SDL_SetError("No se pudo leer recurso WGL del mundo");
    std::vector<uint8_t> baked;
    if (!readBytes(packs / (path.stem().u8string() + ".wvg"), baked, 256 * 1024 * 1024, cancelled))
        return SDL_SetError("Missing geometry package for %s", path.filename().u8string().c_str());
    world_pack::Reader reader(baked);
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
        if (verts.size() + uint64_t(m.vcount) * 32 > UINT32_MAX)
            return SDL_SetError("Geometría WGL demasiado grande");
        m.texture = Uint32(textureBase + tid);
        m.voffset = Uint32(verts.size());
        m.ioffset = Uint32(inds.size());
        verts.insert(verts.end(), data.begin() + vo, data.begin() + vo + size_t(m.vcount) * 32);
        const auto id = world_pack::sourceId(data.data()+vo, m.vcount, data.data()+io, m.icount);
        try {
            m.clusters = reader.append(m.vcount, m.icount, id, clusters, inds);
        } catch (const std::exception &e) {
            return SDL_SetError("%s: %s", m.name.c_str(), e.what());
        }
        byName.emplace(m.name, meshes.size());
        meshes.push_back(std::move(m));
    }
    return reader.done() || SDL_SetError("Unexpected trailing geometry records");
}

struct PreparedGeometry {
    std::vector<GroundVertex> terrain, water;
    std::vector<uint32_t> indices;
    std::vector<wild::geometry::Meshlet> meshlets;
    Meadow meadow;
    float bounds[4]{};
    uint64_t fingerprint = 0;
};

// Guards the precomputed geometry against a frame changed after preparation.
// Only fields read by terrain/water/Meadow are included; no frame is retained.
uint64_t geometryFingerprint(const WorldFrame &frame, const std::atomic_bool *cancelled = nullptr) {
    uint64_t hash = 14695981039346656037ull;
    const auto bytes = [&](const void *ptr, size_t count) {
        const auto *p = static_cast<const uint8_t *>(ptr);
        for (size_t i = 0; i < count; ++i) {
            if ((i & 4095) == 0 && cancelled && cancelled->load(std::memory_order_relaxed))
                return;
            hash ^= p[i];
            hash *= 1099511628211ull;
        }
    };
    const auto value = [&](const auto &v) { bytes(&v, sizeof(v)); };
    const auto floats = [&](const std::vector<float> &v) {
        const uint64_t n = v.size();
        value(n);
        bytes(v.data(), v.size() * sizeof(float));
    };
    value(frame.biome);
    value(frame.seed);
    value(frame.x);
    value(frame.z);
    value(frame.villageX);
    value(frame.villageZ);
    const uint64_t itemCount = frame.items.size();
    value(itemCount);
    for (const auto &item : frame.items) {
        const uint64_t n = item.mesh.size();
        value(n);
        bytes(item.mesh.data(), item.mesh.size());
        value(item.x);
        value(item.z);
    }
    const uint64_t chunkCount = frame.chunks.size();
    value(chunkCount);
    for (const auto &chunk : frame.chunks) {
        value(chunk.cx);
        value(chunk.cz);
        floats(chunk.heights);
        floats(chunk.colors);
        floats(chunk.water);
        const uint64_t n = chunk.mask.size();
        value(n);
        bytes(chunk.mask.data(), chunk.mask.size());
    }
    return hash;
}

bool prepareWorldGeometry(const WorldFrame &frame, PreparedGeometry &out, const std::atomic_bool *cancelled) {
    if (frame.biome < 0 || frame.biome > 5 || frame.chunks.empty() || frame.chunks.size() > 256)
        return SDL_SetError("Datos del mundo inválidos");
    const auto isCancelled = [&] { return cancelled && cancelled->load(std::memory_order_relaxed); };
    if (isCancelled())
        return SDL_SetError("Carga cancelada");
    out.terrain.reserve(frame.chunks.size() * 49 * 49);
    out.bounds[0] = out.bounds[1] = std::numeric_limits<float>::max();
    out.bounds[2] = out.bounds[3] = -std::numeric_limits<float>::max();
    out.meadow.layout(frame);
    for (const auto &chunk : frame.chunks) {
        if (isCancelled())
            return SDL_SetError("Carga cancelada");
        if (!appendChunkGeometry(chunk, out.terrain, out.water))
            return false;
        out.meadow.add(chunk, out.terrain.data() + out.terrain.size() - 49 * 49);
        out.bounds[0] = std::min(out.bounds[0], float(chunk.cx) * 48 - 24);
        out.bounds[1] = std::min(out.bounds[1], float(chunk.cz) * 48 - 24);
        out.bounds[2] = std::max(out.bounds[2], float(chunk.cx) * 48 + 24);
        out.bounds[3] = std::max(out.bounds[3], float(chunk.cz) * 48 + 24);
    }
    static constexpr float tiling[] = {.155f, .155f, .115f, .12f, .2f, .1f};
    for (size_t i = 0; i < out.terrain.size(); ++i) {
        if ((i & 4095) == 0 && isCancelled())
            return SDL_SetError("Carga cancelada");
        auto &vertex = out.terrain[i];
        vertex.u = (.8f * vertex.x + .6f * vertex.z) * tiling[frame.biome];
        vertex.v = (-.6f * vertex.x + .8f * vertex.z) * tiling[frame.biome];
    }
    // Chunks can stream independently. Lock their common edges, including
    // the outer rim, so neighbouring cuts cannot introduce a T-junction.
    constexpr size_t grid = 49 * 49;
    std::array<uint8_t, grid> locks{};
    std::vector<uint32_t> topology;
    topology.reserve(48 * 48 * 6);
    for (Uint32 z = 0; z <= 48; ++z)
        for (Uint32 x = 0; x <= 48; ++x) {
            Uint32 a = z * 49 + x, b = a + 1, d = a + 49, c = d + 1;
            locks[a] = x == 0 || z == 0 || x == 48 || z == 48;
            if (x < 48 && z < 48)
                topology.insert(topology.end(), {a, d, b, b, d, c});
        }
    const float weights[] = {.15f,.15f,.15f, .01f,.01f, .5f,.5f,.5f, .5f,.5f};
    std::vector<wild::geometry::Hierarchy> chunks(frame.chunks.size());
    std::atomic_size_t next{0};
    auto prepare = [&] {
        while (!isCancelled()) {
            const size_t i = next.fetch_add(1, std::memory_order_relaxed);
            if (i >= chunks.size()) break;
            chunks[i] = wild::geometry::build({out.terrain.data()+grid*i, grid, sizeof(GroundVertex),
                                               topology.data(), topology.size(), weights, 10, 0, locks.data()});
        }
    };
    try {
        // Use the prefetch thread too. Merge in source order regardless of
        // scheduling so synchronous and incremental loads have identical cuts.
        const auto workers = std::min<size_t>(chunks.size(), std::min(4u, std::thread::hardware_concurrency()));
        std::vector<std::future<void>> tasks;
        for (size_t i = 1; i < workers; ++i)
            tasks.push_back(std::async(std::launch::async, prepare));
        prepare();
        for (auto &t : tasks) t.get();
    } catch (const std::exception &e) {
        return SDL_SetError("Terrain hierarchy: %s", e.what());
    }
    out.indices.reserve(topology.size()*chunks.size()*2);
    for (size_t i = 0; i < chunks.size(); ++i) {
        if (isCancelled()) return SDL_SetError("Carga cancelada");
        for (auto m : chunks[i].meshlets) {
            m.firstIndex += Uint32(out.indices.size());
            out.meshlets.push_back(m);
        }
        for (auto index : chunks[i].indices)
            out.indices.push_back(index + Uint32(i*grid));
    }
    if (isCancelled())
        return SDL_SetError("Carga cancelada");
    out.fingerprint = geometryFingerprint(frame, cancelled);
    if (isCancelled())
        return SDL_SetError("Carga cancelada");
    return true;
}
} // namespace

// CPU-only. Decode each package before opening the next one so raw WGL
// files do not accumulate. No GPU handle is created until loadFrame.
struct WorldPreparedAssets {
    std::vector<wild::geometry::Meshlet> clusters;
    int biome = -1, culture = -1;
    bool water = false;
    std::vector<Mesh> meshes;
    std::vector<Texture> textures;
    std::unordered_map<std::string, size_t> byName;
    std::vector<uint8_t> vertexData, indexData;
    std::unique_ptr<PreparedGeometry> geometry;
    uint64_t geometryNanoseconds = 0;
    size_t daySky = 0, nightSky = 0, dayEnvironment = 0, nightEnvironment = 0, slopeTexture = 0;
    bool prepare(const WorldFrame &frame, const std::filesystem::path &dir, const std::atomic_bool *cancelled) {
        biome = frame.biome;
        culture = frame.culture;
        water = std::any_of(frame.chunks.begin(), frame.chunks.end(), [](const WorldChunk &c) { return !c.water.empty(); });
        const auto geometryStart = LoadTrace::Clock::now();
        geometry = std::make_unique<PreparedGeometry>();
        if (!prepareWorldGeometry(frame, *geometry, cancelled))
            return false;
        geometryNanoseconds = LoadTrace::ns(geometryStart, LoadTrace::Clock::now());
        const auto packs = dir / "world" / "geometry";
        if (!appendWGL(dir / "wild-labs.wgl", packs, clusters, meshes, textures, byName, vertexData, indexData, cancelled) ||
            !appendWGL(dir / "world" / ("biome" + std::to_string(frame.biome) + ".wgl"), packs, clusters, meshes, textures, byName,
                       vertexData, indexData, cancelled) ||
            !appendWGL(dir / "world" / ("village" + std::to_string(frame.culture) + ".wgl"), packs, clusters, meshes, textures,
                       byName, vertexData, indexData, cancelled))
            return false;
        const auto loadTexture = [&](const char *name, size_t &id, Uint32 width, Uint32 height,
                                     bool panorama = false) {
            Texture t;
            t.w = width;
            t.h = height;
            t.panorama = panorama;
            const size_t bytes = size_t(t.w) * t.h * 4;
            if (!readBytes(dir / "world" / name, t.pixels, bytes, cancelled) || t.pixels.size() != bytes)
                return SDL_SetError("Invalid world texture: %s", name);
            id = textures.size();
            textures.push_back(std::move(t));
            return true;
        };
        if (!loadTexture("sky-day.rgba", daySky, 2048, 1024, true) ||
            !loadTexture("sky-night.rgba", nightSky, 2048, 1024, true))
            return false;
        if (water && (!loadTexture("environment-day.rgba", dayEnvironment, 256, 128) ||
                                   !loadTexture("environment-night.rgba", nightEnvironment, 256, 128) ||
                                   !loadTexture("water-slope.rgba", slopeTexture, 256, 256)))
            return false;
        return true;
    }
};

struct WorldRenderer::Impl {
    wild::geometry::Selection selection;
    wild::geometry::Range groundClusters{};
    std::vector<wild::geometry::Batch> dispatches;
    std::vector<wild::geometry::Meshlet> clusterData;
    SDL_GPUBuffer *clusterBuffer = nullptr;
    std::vector<size_t> actorIdScratch;
    struct ResourceSizes {
        Uint32 vertices, indices, terrain, terrainIndices, water;
    } resourceSizes{};
    struct AsyncCreate {
        std::vector<uint8_t> vertexData, indexData;
        std::vector<GroundVertex> terrainData, waterData;
        std::vector<uint32_t> terrainIndex;
        std::vector<Instance> sunInstances;
        std::vector<Batch> sunBatches;
        WorldCreatePlan plan;
        bool trace = false;
        uint64_t totalNs = 0, maxNs = 0, calls = 0;
        AsyncCreate(std::vector<uint8_t> vertices, std::vector<uint8_t> indices,
                    std::vector<GroundVertex> terrain, std::vector<uint32_t> terrainIndices,
                    std::vector<GroundVertex> water, std::vector<Instance> sun, std::vector<Batch> batches,
                    size_t textureCount)
            : vertexData(std::move(vertices)), indexData(std::move(indices)), terrainData(std::move(terrain)),
              waterData(std::move(water)), terrainIndex(std::move(terrainIndices)),
              sunInstances(std::move(sun)), sunBatches(std::move(batches)),
              plan(!waterData.empty(), textureCount) {
            const char *target = SDL_getenv("WG_FRAME_TRACE");
            trace = target && *target;
        }
        ~AsyncCreate() {
            if (trace)
                std::fprintf(
                    stderr, "WG_WORLD_CREATE completed=%d calls=%llu total_cpu_ms=%.3f max_call_ms=%.3f\n",
                    plan.done() ? 1 : 0, static_cast<unsigned long long>(calls), totalNs / 1e6, maxNs / 1e6);
        }
    };
    struct AsyncWorld {
        std::vector<Batch> sunBatches;
        SDLUploadDriver driver;
        SDLWorldUploadFinish finish;
        WorldUploadDraft draft;
        AsyncWorld(Impl *owner, std::vector<Batch> batches, std::vector<WorldUploadPayload> payloads)
            : sunBatches(std::move(batches)), driver(owner->gpu),
              finish(owner->gpu,
                     [owner, this](SDL_GPUCommandBuffer *cmd) {
                         return owner->recordWorldFinal(cmd, sunBatches);
                     }),
              draft(driver, finish, std::move(payloads)) {}
    };
    std::unique_ptr<AsyncWorld> worldUpload;
    std::unique_ptr<AsyncCreate> worldCreate;
    WorldRenderer::LoadStatus loadStatus = WorldRenderer::LoadStatus::Idle;
    std::string asyncFailure;
    bool incrementalMode = false, actorCleanupPending = false;
    Meadow meadow;
    SDL_GPUDevice *gpu = nullptr;
    SDL_GPUTextureFormat format{};
    DefenseTerrain defenseTerrain;
    std::vector<WorldEffect> defenseEffects;
    SDL_GPUBuffer *defenseBuffer = nullptr;
    SDL_GPUTransferBuffer *defenseTransfer = nullptr;
    SDL_GPUGraphicsPipeline *defensePipeline = nullptr;
    SDL_GPUGraphicsPipeline *vortexPipeline = nullptr;
    Uint32 defenseCapacity = 0, defenseCount = 0;
    bool defenseInit();
    bool defensePrepare(SDL_GPUCommandBuffer *, float cameraDistance);
    SDL_GPUTexture *color = nullptr, *depth = nullptr, *sunDepth = nullptr;
    Uint32 width = 0, height = 0;
    SDL_GPUBuffer *vertices = nullptr, *indices = nullptr, *terrainVertices = nullptr,
                  *terrainIndices = nullptr, *waterVertices = nullptr, *instances = nullptr;
    SDL_GPUTransferBuffer *instanceTransfer = nullptr;
    SDL_GPUSampler *clampSampler = nullptr, *repeatSampler = nullptr, *sunSampler = nullptr;
    SDL_GPUSampler *skySampler = nullptr;
    size_t daySky = 0, nightSky = 0;
    size_t dayEnvironment = 0, nightEnvironment = 0, slopeTexture = 0;
    uint32_t waterSeed = 42;
    size_t bedTexture = 0;
    float bedLow = 0, bedSpan = 0;
    SDL_GPUGraphicsPipeline *sky = nullptr, *terrain = nullptr, *props = nullptr, *water = nullptr,
                            *sunPipeline = nullptr, *shadows = nullptr, *screen = nullptr;
    std::vector<Mesh> meshes;
    std::vector<Texture> textures;
    std::unordered_map<std::string, size_t> byName;
    std::vector<std::vector<Instance>> groups, propGroups;
    std::vector<WorldItem> worldItems;
    std::vector<WorldActor> worldActors;
    SDL_GPUBuffer *liveBones = nullptr;
    SDL_GPUTransferBuffer *liveBonesTransfer = nullptr;
    Uint32 liveBonesCapacity = 0;
    std::vector<Uint32> liveBonesOffsets;
    bool prepareLiveBones(SDL_GPUCommandBuffer *, const wild::motion::PaletteBatch *);
    std::vector<size_t> visibleActors;
    WorldActor guide{"tutorial-guide", "guardian", "Tutorial_Idle", 0,0,0,0,0,1,0,{}};
    SDL_GPUViewport guideViewport{};
    std::optional<WorldRenderer::GuideFlight> flight;
    std::vector<float> pointingPalette;
    std::optional<GuardianGestureSample> speech;
#ifdef WILD_GUARDIAN_FACE_BANK
    std::optional<GuardianFaceFrame> facialSample;
    SDL_GPUGraphicsPipeline *speaking[2]{};
#endif
    Uint32 portraitOffset = 0;
    std::vector<Instance> visibleInstances;
    std::unordered_map<std::string, std::unique_ptr<ActorGpu>> actorAssets;
    SDL_GPUGraphicsPipeline *actorOpaque = nullptr, *actorBlend = nullptr;
    std::vector<Batch> batches;
    Uint32 waterCount = 0, instanceCapacity = 0, visibleCount = 0, groundTexture = 0;
    int biome = 0;
    float night = 0, bounds[4]{}, lamps[48]{};
    Matrix sunVP{};
    bool loaded = false, prepared = false, sunDirty = false;
    bool pipelines();
    bool resize(Uint32, Uint32);
    bool loadFrame(const WorldFrame &, std::shared_ptr<WorldPreparedAssets>, bool incremental = false);
    bool createWorldStep(const WorldCreateStep &);
    bool startWorldUpload();
    bool recordWorldFinal(SDL_GPUCommandBuffer *, const std::vector<Batch> &);
    bool setItems(const std::vector<WorldItem> &);
    bool ensureInstanceCapacity(Uint32);
    bool updateSun(SDL_GPUCommandBuffer *);
    std::future<void> loading;
#ifdef WILD_VALIDATION_PROFILE_ONLY
    // One worker at a time; the main thread reads only after future::get().
    struct ActorTrace {
        bool enabled = false;
        bool split = false, firstReady = false;
        Uint64 begin = 0, pipelineEnd = 0, readBegin = 0, readEnd = 0;
        Uint64 extraBegin = 0, extraEnd = 0, submitBegin = 0, submitEnd = 0;
        Uint64 waitBegin = 0, waitEnd = 0, workerEnd = 0;
        Uint64 firstBegin = 0, firstEnd = 0, firstObserved = 0;
    } actorTrace;
    bool actorSplitUsed = false;
#endif
    std::atomic<bool> cancelled{false};
    std::unique_ptr<ActorGpu> staged;
    std::string loadingModel, loadError;
    std::unordered_map<std::string, Uint64> retryAt;
    std::vector<V3> threatMarkers;
    size_t pending = 0;
    bool unavailable = false;
    void streamActors(const std::vector<WorldActor> &);
    bool loadActor(const std::string &, std::string &);
    bool actorPipelines();
    void drawActors(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, bool portrait=false, float renderScale=1.f);
    void clearScene();
    void destroy();
};

bool WorldRenderer::Impl::recordWorldFinal(SDL_GPUCommandBuffer *cmd, const std::vector<Batch> &sunBatches) {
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
    if (!sunPass)
        return false;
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
    return true;
}

bool WorldRenderer::Impl::createWorldStep(const WorldCreateStep &step) {
    const auto &sizes = resourceSizes;
    SDL_GPUBufferCreateInfo b{};
    const auto buffer = [&](SDL_GPUBuffer *&out, SDL_GPUBufferUsageFlags usage, Uint32 size) {
        b.usage = usage;
        b.size = size;
        out = SDL_CreateGPUBuffer(gpu, &b);
        return out != nullptr;
    };
    switch (step.kind) {
    case WorldCreateKind::Vertices:
        return buffer(vertices, SDL_GPU_BUFFERUSAGE_VERTEX, sizes.vertices);
    case WorldCreateKind::Indices:
        return buffer(indices, SDL_GPU_BUFFERUSAGE_INDEX, sizes.indices);
    case WorldCreateKind::Terrain:
        return buffer(terrainVertices, SDL_GPU_BUFFERUSAGE_VERTEX, sizes.terrain);
    case WorldCreateKind::TerrainIndices:
        return buffer(terrainIndices, SDL_GPU_BUFFERUSAGE_INDEX, sizes.terrainIndices);
    case WorldCreateKind::Meshlets:
        return buffer(clusterBuffer, SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ,
                      Uint32(clusterData.size() * sizeof(wild::geometry::Meshlet)));
    case WorldCreateKind::Water:
        return buffer(waterVertices, SDL_GPU_BUFFERUSAGE_VERTEX, sizes.water);
    case WorldCreateKind::Instances:
        return buffer(instances, SDL_GPU_BUFFERUSAGE_VERTEX | SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ |
                      SDL_GPU_BUFFERUSAGE_GRAPHICS_STORAGE_READ,
                      instanceCapacity * Uint32(sizeof(Instance)));
    case WorldCreateKind::InstanceTransfer: {
        SDL_GPUTransferBufferCreateInfo info{};
        info.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        info.size = instanceCapacity * Uint32(sizeof(Instance));
        instanceTransfer = SDL_CreateGPUTransferBuffer(gpu, &info);
        return instanceTransfer != nullptr;
    }
    case WorldCreateKind::SunDepth: {
        SDL_GPUTextureCreateInfo info{};
        info.type = SDL_GPU_TEXTURETYPE_2D;
        info.format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
        info.usage = SDL_GPU_TEXTUREUSAGE_DEPTH_STENCIL_TARGET | SDL_GPU_TEXTUREUSAGE_SAMPLER;
        info.width = info.height = 2048;
        info.layer_count_or_depth = info.num_levels = 1;
        info.sample_count = SDL_GPU_SAMPLECOUNT_1;
        sunDepth = SDL_CreateGPUTexture(gpu, &info);
        return sunDepth != nullptr;
    }
    case WorldCreateKind::Texture: {
        if (step.texture >= textures.size())
            return SDL_SetError("Índice de textura fuera de rango");
        auto &t = textures[step.texture];
        SDL_GPUTextureCreateInfo info{};
        info.type = SDL_GPU_TEXTURETYPE_2D;
        info.format =
            t.panorama ? SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM_SRGB : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        info.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER;
        if (!t.panorama) {
            info.usage |= SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
            for (Uint32 size = std::max(t.w, t.h); size > 1; size >>= 1)
                ++t.levels;
        }
        info.width = t.w;
        info.height = t.h;
        info.layer_count_or_depth = 1;
        info.num_levels = t.levels;
        info.sample_count = SDL_GPU_SAMPLECOUNT_1;
        t.gpu = SDL_CreateGPUTexture(gpu, &info);
        return t.gpu != nullptr;
    }
    }
    return SDL_SetError("Tipo de recurso inválido");
}

bool WorldRenderer::Impl::startWorldUpload() {
    try {
        auto &source = *worldCreate;
        std::vector<WorldUploadPayload> payloads;
        payloads.reserve(7 + textures.size());
        addWorldBuffer(payloads, std::move(clusterData), clusterBuffer);
        addWorldBuffer(payloads, std::move(source.vertexData), vertices);
        addWorldBuffer(payloads, std::move(source.indexData), indices);
        addWorldBuffer(payloads, std::move(source.terrainData), terrainVertices);
        addWorldBuffer(payloads, std::move(source.terrainIndex), terrainIndices);
        addWorldBuffer(payloads, std::move(source.waterData), waterVertices);
        addWorldBuffer(payloads, std::move(source.sunInstances), instances);
        for (auto &t : textures)
            addWorldTexture(payloads, std::move(t.pixels), t.w, t.h, t.gpu);
        worldUpload = std::make_unique<AsyncWorld>(this, std::move(source.sunBatches), std::move(payloads));
        worldCreate.reset();
        return true;
    } catch (const std::exception &error) {
        return SDL_SetError("No se pudo preparar la subida: %s", error.what());
    }
}

bool WorldRenderer::Impl::loadFrame(const WorldFrame &frame, std::shared_ptr<WorldPreparedAssets> assets,
                                    bool incremental) {
    LoadTraceScope timing;
    if (frame.biome < 0 || frame.biome > 5 || frame.culture < 0 || frame.culture > 4 ||
        !finite(frame.night) || frame.night < 0 || frame.night > 1 || frame.chunks.empty() ||
        frame.chunks.size() > 256)
        return SDL_SetError("Datos del mundo inválidos");
    defenseTerrain.set(frame);
    const char *base = SDL_GetBasePath();
    if (!base)
        return false;
    const auto dir = std::filesystem::u8path(base);
    if (!assets) {
        assets = std::make_shared<WorldPreparedAssets>();
        if (!assets->prepare(frame, dir, nullptr)) return false;
    }
    if (!assets->geometry || assets->geometry->fingerprint != geometryFingerprint(frame)) {
        // Rebuild if the frame's geometry inputs changed after readAssets.
        assets->geometry = std::make_unique<PreparedGeometry>();
        if (!prepareWorldGeometry(frame, *assets->geometry, nullptr))
            return false;
    }
    auto terrainData = std::move(assets->geometry->terrain);
    auto terrainIndex = std::move(assets->geometry->indices);
    clusterData = std::move(assets->clusters);
    const auto &land = assets->geometry->meshlets;
    groundClusters = {Uint32(clusterData.size()), Uint32(land.size())};
    clusterData.insert(clusterData.end(), land.begin(), land.end());
    auto waterData = std::move(assets->geometry->water);
    meadow = std::move(assets->geometry->meadow);
    std::copy(std::begin(assets->geometry->bounds), std::end(assets->geometry->bounds), bounds);
    assets->geometry.reset();
    meshes = std::move(assets->meshes);
    textures = std::move(assets->textures);
    byName = std::move(assets->byName);
    auto vertexData = std::move(assets->vertexData);
    auto indexData = std::move(assets->indexData);
    daySky = assets->daySky;
    nightSky = assets->nightSky;
    dayEnvironment = assets->dayEnvironment;
    nightEnvironment = assets->nightEnvironment;
    slopeTexture = assets->slopeTexture;
    auto ground = byName.find("ground");
    if (ground == byName.end())
        return SDL_SetError("Falta textura de suelo del bioma");
    groundTexture = meshes[ground->second].texture;
    waterSeed = frame.seed ? frame.seed : 42;
    if (!waterData.empty()) {
        const auto &bed = frame.bed;
        if (bed.size < 2 || bed.size > 4096 || size_t(bed.size) * bed.size * 4 != bed.pixels.size() ||
            !finite(bed.low) || !finite(bed.span) || bed.span <= 0)
            return SDL_SetError("Invalid water bed");
        bedTexture = textures.size();
        bedLow = bed.low;
        bedSpan = bed.span;
        Texture t;
        t.w = t.h = Uint32(bed.size);
        t.pixels = bed.pixels;
        textures.push_back(std::move(t));
    }
    if (!byName.count("tuft") || !byName.count("verge"))
        return SDL_SetError("Missing village vegetation");
    meadow.meshes[0] = ground->second;
    meadow.meshes[1] = byName.at("tuft");
    meadow.meshes[2] = byName.at("verge");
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
    propGroups = groups;
    worldItems = frame.items;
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
    waterCount = Uint32(waterData.size());
    biome = frame.biome;
    night = frame.night;
    // Scene GPU upload follows below; all geometry stays owned until close().
    const uint64_t groundBytes = uint64_t(terrainData.size()) * sizeof(GroundVertex),
                   groundIndexBytes = uint64_t(terrainIndex.size()) * 4;
    const uint64_t waterBytes = uint64_t(waterData.size()) * sizeof(GroundVertex);
    const uint64_t clusterBytes = clusterData.size() * sizeof(wild::geometry::Meshlet);
    uint64_t total = vertexData.size() + indexData.size() + groundBytes + groundIndexBytes + waterBytes + clusterBytes +
                     sunInstances.size() * sizeof(Instance);
    for (const auto &t : textures)
        total += t.pixels.size();
    if (!total || total > 512ull * 1024 * 1024 || groundBytes > UINT32_MAX || groundIndexBytes > UINT32_MAX ||
        waterBytes > UINT32_MAX)
        return SDL_SetError("Recursos del mundo demasiado grandes");
    resourceSizes = {Uint32(vertexData.size()), Uint32(indexData.size()), Uint32(groundBytes),
                     Uint32(groundIndexBytes), Uint32(waterBytes)};
    if (incremental) {
        try {
            worldCreate = std::make_unique<AsyncCreate>(
                std::move(vertexData), std::move(indexData), std::move(terrainData), std::move(terrainIndex),
                std::move(waterData), std::move(sunInstances), std::move(sunBatches), textures.size());
            loadStatus = WorldRenderer::LoadStatus::Creating;
            timing.trace.ok = true;
            return true;
        } catch (const std::exception &error) {
            return SDL_SetError("No se pudo planificar recursos: %s", error.what());
        }
    }
    timing.trace.next(); // CPU preparation and asset reads end; GPU object creation begins.
    // The synchronous path uses identical descriptors, consuming the entire plan at once.
    WorldCreatePlan immediate(waterBytes != 0, textures.size());
    while (auto step = immediate.next()) {
        if (!createWorldStep(*step))
            return false;
        immediate.complete();
    }
    timing.trace.next(); // GPU resource creation calls, measured on CPU.
    UploadLayout upload;
    const auto vo = upload.buffer(vertexData.data(), vertexData.size());
    const auto io = upload.buffer(indexData.data(), indexData.size());
    const auto go = upload.buffer(terrainData.data(), size_t(groundBytes));
    const auto gio = upload.buffer(terrainIndex.data(), size_t(groundIndexBytes));
    const auto co = upload.buffer(clusterData.data(), size_t(clusterBytes));
    const auto wo = upload.buffer(waterData.data(), size_t(waterBytes));
    const auto sunOffset = upload.buffer(sunInstances.data(), sunInstances.size() * sizeof(Instance));
    std::vector<Uint32> textureOffsets;
    for (const auto &t : textures)
        textureOffsets.push_back(upload.rgba(t.pixels.data(), t.pixels.size(), t.w, t.h));
    auto *transfer = upload.stage(gpu);
    if (!transfer)
        return false;
    timing.trace.next(); // Transfer allocation/map/copy/unmap and layout.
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
    pushBuffer(clusterBuffer, co, Uint32(clusterBytes));
    std::vector<wild::geometry::Meshlet>().swap(clusterData);
    if (waterBytes)
        pushBuffer(waterVertices, wo, Uint32(waterBytes));
    if (!sunInstances.empty())
        pushBuffer(instances, sunOffset, Uint32(sunInstances.size() * sizeof(Instance)));
    for (size_t i = 0; i < textures.size(); i++) {
        const auto &t = textures[i];
        SDL_GPUTextureTransferInfo src{};
        src.transfer_buffer = transfer;
        src.offset = textureOffsets[i];
        src.pixels_per_row = UploadLayout::rowPixels(t.w);
        src.rows_per_layer = t.h;
        SDL_GPUTextureRegion dst{};
        dst.texture = t.gpu;
        dst.w = t.w;
        dst.h = t.h;
        dst.d = 1;
        SDL_UploadToGPUTexture(copy, &src, &dst, false);
    }
    SDL_EndGPUCopyPass(copy);
    if (!recordWorldFinal(cmd, sunBatches)) {
        SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return false;
    }
    const bool submitted = SDL_SubmitGPUCommandBuffer(cmd);
    timing.trace.next(); // Command recording and submission calls, not GPU completion.
    SDL_ReleaseGPUTransferBuffer(gpu, transfer);
    if (!submitted)
        return false;
    for (auto &t : textures)
        std::vector<uint8_t>().swap(t.pixels);
    loaded = true;
    timing.trace.ok = true;
    return true;
}

bool WorldRenderer::Impl::pipelines() {
    size_t size = 0;
    const auto *code = wild::shaders::find("geometry", "selectCS", size);
    if (!selection.init(gpu, SDL_GPU_SHADERFORMAT_DXBC, code, size, "selectCS"))
        return false;
    SDL_GPUShader *fullVS = createShader(gpu, "screenVS", SDL_GPU_SHADERSTAGE_VERTEX, 0, 0),
                  *skyPS = createShader(gpu, "skyPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 4),
                  *terrainVS = createShader(gpu, "terrainVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *terrainPS = createShader(gpu, "terrainPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 4),
                  *propVS = createShader(gpu, "propVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *virtualVS = createShader(gpu, "virtualPropVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0, 1),
                  *propPS = createShader(gpu, "propPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 4),
                  *waterPS = createShader(gpu, "waterPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 7),
                  *sunPS = createShader(gpu, "sunPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1),
                  *shadowVS = createShader(gpu, "shadowVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *shadowPS = createShader(gpu, "shadowPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0),
                  *screenPS = createShader(gpu, "screenPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1);
    if (fullVS && skyPS && terrainVS && terrainPS && propVS && virtualVS && propPS && waterPS && sunPS && shadowVS &&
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
                                             {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 32},
                                             {4, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 44}};
        p.vertex_shader = terrainVS;
        p.fragment_shader = terrainPS;
        p.vertex_input_state = {&gv, 1, ga, 5};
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
        p.depth_stencil_state.enable_depth_write = false;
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
        const SDL_GPUVertexAttribute selected[] = {pa[0], pa[1], pa[2], {3, 1, SDL_GPU_VERTEXELEMENTFORMAT_UINT, 0}};
        pv[1].pitch = sizeof(Uint32);
        p.vertex_shader = virtualVS;
        p.fragment_shader = propPS;
        p.vertex_input_state = {pv, 2, selected, 4};
        p.depth_stencil_state.enable_depth_write = true;
        out.blend_state = {};
        props = SDL_CreateGPUGraphicsPipeline(gpu, &p);
        pv[1].pitch = sizeof(Instance);
        p.vertex_shader = propVS;
        p.vertex_input_state = {pv, 2, pa, 5};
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
    if (virtualVS)
        SDL_ReleaseGPUShader(gpu, virtualVS);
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
    s.address_mode_u = SDL_GPU_SAMPLERADDRESSMODE_REPEAT;
    skySampler = SDL_CreateGPUSampler(gpu, &s);
    s.address_mode_u = s.address_mode_v = SDL_GPU_SAMPLERADDRESSMODE_REPEAT;
    repeatSampler = SDL_CreateGPUSampler(gpu, &s);
    s.address_mode_u = s.address_mode_v = s.address_mode_w = SDL_GPU_SAMPLERADDRESSMODE_CLAMP_TO_EDGE;
    s.min_filter = s.mag_filter = SDL_GPU_FILTER_LINEAR;
    s.enable_compare = true;
    s.compare_op = SDL_GPU_COMPAREOP_LESS_OR_EQUAL;
    s.mipmap_mode = SDL_GPU_SAMPLERMIPMAPMODE_NEAREST;
    s.max_lod = 0;
    sunSampler = SDL_CreateGPUSampler(gpu, &s);
    return clampSampler && repeatSampler && sunSampler && skySampler;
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
    // Drop transfer/fence handles before scene handles; SDL defers destruction
    // of submitted resources. Normal cancellation drains through pollLoad.
    worldUpload.reset();
    worldCreate.reset();
    if (!gpu)
        return;
    defenseEffects.clear();
    defenseTerrain.chunks.clear();
    defenseCount = 0;
    if (defenseBuffer)
        SDL_ReleaseGPUBuffer(gpu, defenseBuffer);
    if (defenseTransfer)
        SDL_ReleaseGPUTransferBuffer(gpu, defenseTransfer);
    defenseBuffer = nullptr;
    defenseTransfer = nullptr;
    defenseCapacity = 0;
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
    if (clusterBuffer)
        SDL_ReleaseGPUBuffer(gpu, clusterBuffer);
    clusterBuffer = nullptr;
    selection.clear();
    dispatches.clear();
    std::vector<wild::geometry::Meshlet>().swap(clusterData);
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
    propGroups.clear();
    worldItems.clear();
    meadow = Meadow{};
    worldActors.clear();
    if (liveBones)
        SDL_ReleaseGPUBuffer(gpu, liveBones);
    if (liveBonesTransfer)
        SDL_ReleaseGPUTransferBuffer(gpu, liveBonesTransfer);
    liveBones = nullptr;
    liveBonesTransfer = nullptr;
    liveBonesCapacity = 0;
    liveBonesOffsets.clear();
    visibleActors.clear();
    guideViewport = {};
    guide.bones.clear();
    speech.reset();
    flight.reset();
    std::vector<Instance>().swap(visibleInstances);
    cancelled = true;
    if (loading.valid()) {
        loading.wait();
        loading = {};
    }
    staged.reset();
    retryAt.clear();
    threatMarkers.clear();
    unavailable = false;
    pending = 0;
    actorAssets.clear();
    batches.clear();
    waterCount = instanceCapacity = visibleCount = 0;
    loaded = prepared = sunDirty = false;
}
void WorldRenderer::Impl::destroy() {
    if (!gpu)
        return;
    clearScene();
    if (defensePipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, defensePipeline);
    defensePipeline = nullptr;
    if (vortexPipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, vortexPipeline);
    vortexPipeline = nullptr;
    if (clampSampler)
        SDL_ReleaseGPUSampler(gpu, clampSampler);
    if (repeatSampler)
        SDL_ReleaseGPUSampler(gpu, repeatSampler);
    if (skySampler)
        SDL_ReleaseGPUSampler(gpu, skySampler);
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
#ifdef WILD_GUARDIAN_FACE_BANK
    for (auto *pipeline : speaking)
        if (pipeline)
            SDL_ReleaseGPUGraphicsPipeline(gpu, pipeline);
#endif
    if (actorOpaque)
        SDL_ReleaseGPUGraphicsPipeline(gpu, actorOpaque);
    if (actorBlend)
        SDL_ReleaseGPUGraphicsPipeline(gpu, actorBlend);
    gpu = nullptr;
}
WorldRenderer::WorldRenderer() = default;
WorldRenderer::~WorldRenderer() { release(); }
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
    if (!p->pipelines() || !p->defenseInit()) {
        error = SDL_GetError();
        p->destroy();
        return false;
    }
    impl = std::move(p);
    error.clear();
    return true;
}
std::shared_ptr<WorldPreparedAssets> WorldRenderer::readAssets(const WorldFrame &frame,
    const std::filesystem::path &dir, const std::shared_ptr<std::atomic_bool> &cancelled) {
    if (frame.biome < 0 || frame.biome > 5 || frame.culture < 0 || frame.culture > 4)
        throw std::runtime_error("Datos del mundo inválidos");
    const auto start = LoadTrace::Clock::now();
    auto assets = std::make_shared<WorldPreparedAssets>();
    if (!assets->prepare(frame, dir, cancelled.get())) throw std::runtime_error(SDL_GetError());
    if (cancelled && cancelled->load(std::memory_order_relaxed)) throw std::runtime_error("Carga cancelada");
    const char *target = SDL_getenv("WG_FRAME_TRACE");
    if (target && *target)
        std::fprintf(stderr, "WG_LOAD_PREFETCH read_decode_cpu_ms=%.3f geometry_cpu_ms=%.3f\n",
                     (LoadTrace::ns(start, LoadTrace::Clock::now()) - assets->geometryNanoseconds) / 1e6,
                     assets->geometryNanoseconds / 1e6);
    return assets;
}
bool WorldRenderer::load(const WorldFrame &frame) { return load(frame, {}); }
bool WorldRenderer::load(const WorldFrame &frame, std::shared_ptr<WorldPreparedAssets> assets) {
    if (assets && (assets.use_count() != 1 || assets->biome != frame.biome || assets->culture != frame.culture ||
        assets->water != std::any_of(frame.chunks.begin(), frame.chunks.end(), [](const WorldChunk &c) { return !c.water.empty(); }))) {
        error = "Recursos del mundo compartidos o incompatibles";
        return false;
    }
    if (!impl) {
        error = "Renderer del mundo no inicializado";
        return false;
    }
    if (impl->worldUpload || impl->worldCreate || impl->actorCleanupPending) {
        error = "Una carga o retirada incremental sigue activa";
        return false;
    }
    impl->clearScene();
    if (!impl->loadFrame(frame, std::move(assets))) {
        error = SDL_GetError();
        impl->clearScene();
        impl->loadStatus = LoadStatus::Failed;
        return false;
    }
    error.clear();
    impl->incrementalMode = false;
    impl->loadStatus = LoadStatus::Ready;
    return true;
}
bool WorldRenderer::beginLoad(const WorldFrame &frame, std::shared_ptr<WorldPreparedAssets> assets) {
    if (!impl) {
        error = "Renderer del mundo no inicializado";
        return false;
    }
    if (impl->worldUpload || impl->worldCreate) {
        error = "Una carga incremental sigue activa";
        return false;
    }
    if (impl->actorCleanupPending) {
        error = "La retirada anterior sigue activa; llama pollLoad";
        return false;
    }
    if (assets &&
        (assets.use_count() != 1 || assets->biome != frame.biome || assets->culture != frame.culture ||
         assets->water != std::any_of(frame.chunks.begin(), frame.chunks.end(),
                                      [](const WorldChunk &c) { return !c.water.empty(); }))) {
        error = "Recursos del mundo compartidos o incompatibles";
        return false;
    }
    if (!worldActorRetired(impl->loading)) {
        impl->incrementalMode = true;
        close();
        impl->loadStatus = LoadStatus::Cancelling;
        error = "Retirada anterior pendiente; llama pollLoad y reintenta";
        return false;
    }
    impl->clearScene();
    impl->asyncFailure.clear();
    impl->incrementalMode = true;
    if (!impl->loadFrame(frame, std::move(assets), true)) {
        error = SDL_GetError();
        impl->clearScene();
        impl->loadStatus = LoadStatus::Failed;
        return false;
    }
    error.clear();
    return true;
}
WorldRenderer::LoadStatus WorldRenderer::pollLoad(uint32_t byteBudget) {
    if (!impl)
        return LoadStatus::Idle;
    if (impl->actorCleanupPending && !impl->worldUpload && !impl->worldCreate) {
        if (!worldActorRetired(impl->loading))
            return impl->loadStatus = LoadStatus::Cancelling;
        impl->clearScene();
        impl->actorCleanupPending = false;
        error.clear();
        return impl->loadStatus = LoadStatus::Cancelled;
    }
    if (impl->worldCreate) {
        if (!byteBudget)
            return impl->loadStatus = LoadStatus::Creating;
        try {
            if (impl->worldCreate->plan.done()) {
                if (!impl->startWorldUpload()) {
                    error = SDL_GetError();
                    impl->clearScene();
                    return impl->loadStatus = LoadStatus::Failed;
                }
            } else {
                // At most two SDL creation calls per presentation; no GPU waits.
                for (unsigned n = 0; n < 2; n++) {
                    const auto step = impl->worldCreate->plan.next();
                    if (!step)
                        break;
                    auto &pending = *impl->worldCreate;
                    const auto start = pending.trace ? LoadTrace::Clock::now() : LoadTrace::Time{};
                    const bool ok = impl->createWorldStep(*step);
                    if (pending.trace) {
                        const auto ns = LoadTrace::ns(start, LoadTrace::Clock::now());
                        pending.totalNs += ns;
                        pending.maxNs = std::max(pending.maxNs, ns);
                        ++pending.calls;
                    }
                    if (!ok) {
                        error = SDL_GetError();
                        impl->clearScene();
                        return impl->loadStatus = LoadStatus::Failed;
                    }
                    pending.plan.complete();
                }
                return impl->loadStatus = LoadStatus::Creating;
            }
        } catch (const std::exception &exception) {
            error = exception.what();
            impl->clearScene();
            return impl->loadStatus = LoadStatus::Failed;
        }
    }
    if (!impl->worldUpload)
        return impl->loadStatus;
    using DraftState = WorldUploadDraft::State;
    DraftState state;
    try {
        state = impl->worldUpload->draft.poll(byteBudget);
    } catch (const std::exception &exception) {
        impl->asyncFailure = exception.what();
        impl->worldUpload->draft.cancel();
        return impl->loadStatus = LoadStatus::Cancelling;
    }
    if (state == DraftState::Ready) {
        impl->worldUpload.reset();
        impl->loaded = true;
        error.clear();
        return impl->loadStatus = LoadStatus::Ready;
    }
    if (state == DraftState::Uncertain) {
        error = impl->worldUpload->draft.error();
        return impl->loadStatus = LoadStatus::Uncertain;
    }
    if (state == DraftState::Failed || state == DraftState::Cancelled) {
        const std::string failure =
            impl->asyncFailure.empty() ? impl->worldUpload->draft.error() : impl->asyncFailure;
        const bool failed = state == DraftState::Failed || !impl->asyncFailure.empty();
        impl->worldUpload.reset();
        impl->clearScene();
        error = failure;
        return impl->loadStatus = failed ? LoadStatus::Failed : LoadStatus::Cancelled;
    }
    if (state == DraftState::Cancelling)
        return impl->loadStatus = LoadStatus::Cancelling;
    if (state == DraftState::AwaitFinal || state == DraftState::Finalizing)
        return impl->loadStatus = LoadStatus::Finalizing;
    return impl->loadStatus = LoadStatus::Uploading;
}
void WorldRenderer::cancelLoad() {
    if (!impl)
        return;
    if (impl->worldCreate) {
        impl->worldCreate->plan.cancel();
        impl->clearScene();
        error.clear();
        impl->loadStatus = LoadStatus::Cancelled;
        return;
    }
    if (!impl->worldUpload || impl->loadStatus == LoadStatus::Uncertain)
        return;
    impl->worldUpload->draft.cancel();
    impl->loadStatus = LoadStatus::Cancelling;
}
void WorldRenderer::effects(const std::vector<WorldEffect> &items) {
    if (!impl)
        return;
    if (items.size() > 128) {
        static bool warned = false;
        if (!warned) {
            std::fprintf(stderr, "Aviso: máximo 128 efectos simultáneos.\n");
            warned = true;
        }
    }
    impl->defenseEffects.assign(items.begin(), items.begin() + std::min<size_t>(items.size(), 128));
}
bool WorldRenderer::Impl::defenseInit() {
    SDL_GPUShader *vs = createShader(gpu, "defenseVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *ps = createShader(gpu, "defensePS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 0);
    if (!vs || !ps) {
        if (vs)
            SDL_ReleaseGPUShader(gpu, vs);
        if (ps)
            SDL_ReleaseGPUShader(gpu, ps);
        return false;
    }
    SDL_GPUVertexBufferDescription vb{};
    vb.slot = 0;
    vb.pitch = sizeof(DefenseVertex);
    vb.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
    SDL_GPUVertexAttribute attrs[] = {{0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},
                                      {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 12},
                                      {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 28}};
    SDL_GPUColorTargetDescription out{};
    out.format = format;
    out.blend_state.enable_blend = true;
    out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
    out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
    out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
    SDL_GPUGraphicsPipelineCreateInfo p{};
    p.vertex_shader = vs;
    p.fragment_shader = ps;
    p.vertex_input_state = {&vb, 1, attrs, 3};
    p.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
    p.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
    p.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
    p.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
    p.target_info.color_target_descriptions = &out;
    p.target_info.num_color_targets = 1;
    p.target_info.has_depth_stencil_target = true;
    p.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    p.depth_stencil_state.enable_depth_test = true;
    p.depth_stencil_state.enable_depth_write = false;
    p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS_OR_EQUAL;
    defensePipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
    SDL_ReleaseGPUShader(gpu, vs);
    SDL_ReleaseGPUShader(gpu, ps);
    if (!defensePipeline)
        return false;
    vs = createShader(gpu, "vortexVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0, 0, "vortex");
    ps = createShader(gpu, "vortexPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0, 0, "vortex");
    if (vs && ps) {
        p.vertex_shader = vs;
        p.fragment_shader = ps;
        p.vertex_input_state = {};
        out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ZERO;
        out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
        vortexPipeline = SDL_CreateGPUGraphicsPipeline(gpu, &p);
    }
    if (vs)
        SDL_ReleaseGPUShader(gpu, vs);
    if (ps)
        SDL_ReleaseGPUShader(gpu, ps);
    return vortexPipeline != nullptr;
}
bool WorldRenderer::Impl::defensePrepare(SDL_GPUCommandBuffer *cmd, float cameraDistance) {
    auto verts = defenseGeometry(defenseEffects, defenseTerrain);
    // A small amber chevron stays at the confirmed threat until its mesh is
    // visible. It has no collision, extra hit area or effect on the simulation.
    for (const auto &p : threatMarkers) {
        for (float side : {-1.f, 1.f}) {
            DefenseVertex tip{p.x, p.y + .68f, p.z, 1.f, .58f, .12f, .94f};
            DefenseVertex l{p.x + .28f * side, p.y + 1.24f, p.z, 1.f, .78f, .32f, .95f};
            for (float z : {-1.f, 1.f}) {
                DefenseVertex edge{p.x, l.y, p.z + .28f * z, 1.f, .74f, .28f, .95f};
                verts.insert(verts.end(), {tip, l, edge});
            }
        }
    }
    for (const auto &actor : worldActors) {
        if (actor.model != "guardian" || actor.id == "tutorial-guide")
            continue;
        const auto *clip = actorClip(actorAssets.at(actor.model)->data, actor.model, actor.clip);
        if (!clip || clip->emit.empty())
            continue;
        float frame = std::min(float(clip->frames - 1), actor.time * float(clip->rate));
        size_t a = size_t(frame), b = std::min(a + 1, clip->emit.size() - 1);
        auto value = [&](size_t k) {
            return actor.scale * (clip->emit[a][k] + (clip->emit[b][k] - clip->emit[a][k]) * (frame - a));
        };
        const float sn = std::sin(actor.yaw), cs = std::cos(actor.yaw);
        for (const auto &e : defenseEffects)
            if (e.kind.rfind("cast-", 0) == 0) {
                for (int hand : {0, 3}) {
                    const float x = value(hand), z = value(hand + 2);
                    guardianBeams(verts, e, hand == 3, actor.x + cs * x + sn * z, actor.y + value(hand + 1),
                                  actor.z - sn * x + cs * z, cameraDistance);
                }
            }
    }
    defenseCount = Uint32(verts.size());
    if (!defenseCount)
        return true;
    if (defenseCount > defenseCapacity) {
        Uint32 capacity = defenseCount;
        SDL_GPUBufferCreateInfo b{};
        b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
        b.size = capacity * sizeof(DefenseVertex);
        auto *next = SDL_CreateGPUBuffer(gpu, &b);
        if (!next)
            return false;
        SDL_GPUTransferBufferCreateInfo t{};
        t.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        t.size = b.size;
        auto *transfer = SDL_CreateGPUTransferBuffer(gpu, &t);
        if (!transfer) {
            SDL_ReleaseGPUBuffer(gpu, next);
            return false;
        }
        if (defenseBuffer)
            SDL_ReleaseGPUBuffer(gpu, defenseBuffer);
        if (defenseTransfer)
            SDL_ReleaseGPUTransferBuffer(gpu, defenseTransfer);
        defenseBuffer = next;
        defenseTransfer = transfer;
        defenseCapacity = capacity;
    }
    void *data = SDL_MapGPUTransferBuffer(gpu, defenseTransfer, true);
    if (!data)
        return false;
    std::memcpy(data, verts.data(), verts.size() * sizeof(DefenseVertex));
    SDL_UnmapGPUTransferBuffer(gpu, defenseTransfer);
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy)
        return false;
    SDL_GPUTransferBufferLocation src{defenseTransfer, 0};
    SDL_GPUBufferRegion dst{defenseBuffer, 0, Uint32(verts.size() * sizeof(DefenseVertex))};
    SDL_UploadToGPUBuffer(copy, &src, &dst, true);
    SDL_EndGPUCopyPass(copy);
    return true;
}
bool WorldRenderer::Impl::setItems(const std::vector<WorldItem> &items) {
    auto equal = [](const WorldItem &a, const WorldItem &b) {
        return a.mesh == b.mesh && a.x == b.x && a.y == b.y && a.z == b.z && a.scale == b.scale &&
               a.yaw == b.yaw && a.radius == b.radius && a.scaleX == b.scaleX;
    };
    if (items.size() == worldItems.size() &&
        std::equal(items.begin(), items.end(), worldItems.begin(), equal))
        return true;
    auto structural = [](const WorldItem &a) {
        return a.mesh.rfind("unit:", 0) == 0 || a.mesh.rfind("house:", 0) == 0 ||
               a.mesh.rfind("wall:", 0) == 0;
    };
    std::vector<WorldItem> oldStructures, newStructures;
    std::copy_if(worldItems.begin(), worldItems.end(), std::back_inserter(oldStructures), structural);
    std::copy_if(items.begin(), items.end(), std::back_inserter(newStructures), structural);
    const bool structuresChanged =
        oldStructures.size() != newStructures.size() ||
        !std::equal(oldStructures.begin(), oldStructures.end(), newStructures.begin(), equal);
    auto next = propGroups;
    float nextLamps[48]{};
    int lamp = 0;
    for (const auto &item : items) {
        if (!finite(item.x) || !finite(item.y) || !finite(item.z) || !finite(item.scale) || item.scale <= 0 ||
            !finite(item.yaw) || !finite(item.radius) || item.radius < 0 || !finite(item.scaleX) ||
            item.scaleX <= 0)
            return SDL_SetError("Objeto de mundo inválido");
        auto found = byName.find(item.mesh);
        if (found == byName.end())
            return SDL_SetError("Falta malla de mundo %s", item.mesh.c_str());
        next[found->second].push_back(
            {item.x, item.y, item.z, item.scale, item.yaw, item.radius, item.scaleX, 0});
        if (lamp < 12 && (item.mesh.rfind("unit:", 0) == 0 || item.mesh.rfind("house:", 0) == 0)) {
            float *light = nextLamps + 4 * lamp++;
            light[0] = item.x + std::sin(item.yaw) * item.radius * .7f;
            light[1] = item.y + 1.65f;
            light[2] = item.z + std::cos(item.yaw) * item.radius * .7f;
            light[3] = item.mesh.rfind("house:", 0) == 0 ? 1.5f : 1.f;
        }
    }
    uint64_t count = 0;
    for (const auto &g : next)
        count += g.size();
    if (count > 200000)
        return SDL_SetError("Demasiadas instancias de mundo");
    if (!ensureInstanceCapacity(Uint32(count)))
        return false;
    groups = std::move(next);
    worldItems = items;
    std::copy_n(nextLamps, 48, lamps);
    sunDirty |= structuresChanged;
    return true;
}
bool WorldRenderer::Impl::ensureInstanceCapacity(Uint32 capacity) {
    if (capacity <= instanceCapacity)
        return true;
    SDL_GPUBufferCreateInfo b{};
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX | SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ |
              SDL_GPU_BUFFERUSAGE_GRAPHICS_STORAGE_READ;
    b.size = capacity * sizeof(Instance);
    SDL_GPUBuffer *newBuffer = SDL_CreateGPUBuffer(gpu, &b);
    if (!newBuffer)
        return false;
    SDL_GPUTransferBufferCreateInfo t{};
    t.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
    t.size = b.size;
    SDL_GPUTransferBuffer *newTransfer = SDL_CreateGPUTransferBuffer(gpu, &t);
    if (!newTransfer) {
        SDL_ReleaseGPUBuffer(gpu, newBuffer);
        return false;
    }
    SDL_ReleaseGPUBuffer(gpu, instances);
    SDL_ReleaseGPUTransferBuffer(gpu, instanceTransfer);
    instances = newBuffer;
    instanceTransfer = newTransfer;
    instanceCapacity = capacity;
    return true;
}
bool WorldRenderer::Impl::actorPipelines() {
    if (actorOpaque && actorBlend)
        return true;
    SDL_GPUShader *vs = createShader(gpu, "actorVS", SDL_GPU_SHADERSTAGE_VERTEX, 2, 0, 1);
    SDL_GPUShader *ps = createShader(gpu, "actorPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 2, 6);
    if (!vs || !ps) {
        if (vs)
            SDL_ReleaseGPUShader(gpu, vs);
        if (ps)
            SDL_ReleaseGPUShader(gpu, ps);
        return false;
    }
    SDL_GPUColorTargetDescription out{};
    out.format = format;
    SDL_GPUVertexBufferDescription vb{};
    vb.slot = 0;
    vb.pitch = 60;
    vb.input_rate = SDL_GPU_VERTEXINPUTRATE_VERTEX;
    SDL_GPUVertexAttribute attrs[] = {
        {0, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 0},  {1, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT3, 12},
        {2, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2, 24}, {3, 0, SDL_GPU_VERTEXELEMENTFORMAT_USHORT4, 32},
        {4, 0, SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4, 40}, {5, 0, SDL_GPU_VERTEXELEMENTFORMAT_UBYTE4_NORM, 56}};
    SDL_GPUGraphicsPipelineCreateInfo p{};
    p.vertex_shader = vs;
    p.fragment_shader = ps;
    p.vertex_input_state = {&vb, 1, attrs, 6};
    p.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST;
    p.rasterizer_state.fill_mode = SDL_GPU_FILLMODE_FILL;
    p.rasterizer_state.cull_mode = SDL_GPU_CULLMODE_NONE;
    p.multisample_state.sample_count = SDL_GPU_SAMPLECOUNT_1;
    p.target_info.color_target_descriptions = &out;
    p.target_info.num_color_targets = 1;
    p.target_info.has_depth_stencil_target = true;
    p.target_info.depth_stencil_format = SDL_GPU_TEXTUREFORMAT_D32_FLOAT;
    p.depth_stencil_state.enable_depth_test = true;
    p.depth_stencil_state.enable_depth_write = true;
    p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_LESS;
    actorOpaque = SDL_CreateGPUGraphicsPipeline(gpu, &p);
    out.blend_state.enable_blend = true;
    out.blend_state.src_color_blendfactor = SDL_GPU_BLENDFACTOR_SRC_ALPHA;
    out.blend_state.dst_color_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    out.blend_state.color_blend_op = SDL_GPU_BLENDOP_ADD;
    out.blend_state.src_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE;
    out.blend_state.dst_alpha_blendfactor = SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    out.blend_state.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
    p.depth_stencil_state.enable_depth_write = false;
    actorBlend = SDL_CreateGPUGraphicsPipeline(gpu, &p);
#ifdef WILD_GUARDIAN_FACE_BANK
    if (actorOpaque && actorBlend) {
        auto *faceVS = createShader(gpu, "speakingVS", SDL_GPU_SHADERSTAGE_VERTEX, 3, 0, 2);
        if (faceVS) {
            p.vertex_shader = faceVS;
            speaking[1] = SDL_CreateGPUGraphicsPipeline(gpu, &p);
            out.blend_state.enable_blend = false;
            p.depth_stencil_state.enable_depth_write = true;
            speaking[0] = SDL_CreateGPUGraphicsPipeline(gpu, &p);
            SDL_ReleaseGPUShader(gpu, faceVS);
        }
        if (!speaking[0] || !speaking[1])
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Guardian face shaders unavailable: %s", SDL_GetError());
    }
#endif
    SDL_ReleaseGPUShader(gpu, vs);
    SDL_ReleaseGPUShader(gpu, ps);
    if (!actorOpaque || !actorBlend) {
        if (actorOpaque)
            SDL_ReleaseGPUGraphicsPipeline(gpu, actorOpaque);
        if (actorBlend)
            SDL_ReleaseGPUGraphicsPipeline(gpu, actorBlend);
        actorOpaque = actorBlend = nullptr;
        return false;
    }
    return true;
}
bool WorldRenderer::Impl::loadActor(const std::string &model, std::string &message) {
    // First use creates both pipelines on this same lane. drawActors cannot
    // read them before the first completed upload has been acquired via get().
    if (cancelled || !actorPipelines()) {
        message = SDL_GetError();
        return false;
    }
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.pipelineEnd = SDL_GetTicksNS();
#endif
    const char *base = SDL_GetBasePath();
    if (!base) {
        message = SDL_GetError();
        return false;
    }
    auto asset = std::make_unique<ActorGpu>(gpu);
    ActorUpload source;
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.readBegin = SDL_GetTicksNS();
#endif
    const bool readOk = readActorPackage(std::filesystem::u8path(base) / "world" / "actors" / (model + ".wga"), asset->data,
                                         source, message);
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.readEnd = SDL_GetTicksNS();
#endif
    if (!readOk)
        return false;
    if (cancelled)
        return false;
    auto &data = asset->data;
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.extraBegin = SDL_GetTicksNS();
#endif
#ifdef WILD_GUARDIAN_FACE_BANK
    if (model == "guardian" && speaking[0] && speaking[1]) {
        auto face = std::make_unique<GuardianFaceBank>();
        std::string faceError;
        if (readGuardianFace(std::filesystem::u8path(base) / "world" / "actors" / "guardian.wgf", source, *face, faceError))
            asset->face = std::move(face);
        else
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Guardian face unavailable: %s", faceError.c_str());
    }
#endif
    // Load the small shared tracks on the model reader, never in the render pass.
    if (model == "guardian" && data.pointing && !data.clips.empty()) {
        const auto dir = std::filesystem::u8path(base) / "tutorial";
        try {
            asset->voiceRig.reset(new VoiceRig{GuardianGestureBank::load(dir / "gestures.json"),
                GuardianVoicePose::load(dir / "guardian-tracks.json", &data.clips.front().bones)});
        } catch (const std::exception &e) {
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Guardian voice poses unavailable: %s", e.what());
        }
    }
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.extraEnd = SDL_GetTicksNS();
#endif
    // Missing albedo/normal has a defined identity texture, not an arbitrary
    // mesh material. Texture copies retain their sRGB/linear interpretation.
    static constexpr uint8_t whitePixel[] = {255, 255, 255, 255};
    static constexpr uint8_t flatPixel[] = {128, 128, 255, 255};
    std::vector<float> restPalette, waterPalette, lidDeltas;
    if (model == "olderMale" || model == "olderFemale") {
        const bool woman = model == "olderFemale";
        wild::acting::olderRest(data, source, restPalette, false, woman);
        wild::acting::olderRest(data, source, waterPalette, true, woman);
        if (!woman) wild::acting::olderLids(data, source, lidDeltas);
    }
    std::vector<float> idlePalette;
    if (model == "olderMale" || model == "olderFemale" || model == "youngMale" || model == "youngFemale")
        wild::acting::closeWorkerIdle(data, source, idlePalette);
    std::vector<float> gripPalette;
    wild::acting::grip::prepare(model, data, source, gripPalette);
    // The WGA uses scalar roughness and no metal map on these two surfaces.
    // Reuse that linear slot, with unit roughness restored in the pixel shader.
    wild::acting::LashChart lashes;
    if (model == "youngFemale" && lashes.build(data,source)) {
        const int index = int(source.images.size());
        asset->lashSkin = lashes.face;
        asset->lashLids = lashes.lid;
        data.materials[lashes.face].metallicRoughness = index;
        data.materials[lashes.lid].metallicRoughness = index;
        source.images.push_back({lashes.width,lashes.height,lashes.pixels.data()});
    }
    std::vector<uint8_t> earUV;
    if (model == "youngMale")
        wild::acting::separateEarUV(data, source, earUV);
    const int white = int(source.images.size());
    source.images.push_back({1, 1, whitePixel});
    const int flat = int(source.images.size());
    source.images.push_back({1, 1, flatPixel});
    std::vector<bool> color(source.images.size()), normal(source.images.size());
    for (auto &m : data.materials) {
        if (m.albedo < 0)
            m.albedo = white;
        if (m.normal < 0) {
            m.normal = flat;
            m.normalScale = 0;
        }
        if (m.metallicRoughness < 0)
            m.metallicRoughness = white;
        color[size_t(m.albedo)] = true;
        normal[size_t(m.normal)] = true;
        normal[size_t(m.metallicRoughness)] = true;
    }
    uint64_t total = source.vertices.bytes + source.indices.bytes + source.matrices.bytes;
    for (const auto &img : source.images)
        total += img.size();
    if (total > 512ull * 1024 * 1024 || total > UINT32_MAX) {
        message = "Actores demasiado grandes";
        return false;
    }
    auto fail = [&]() {
        message = SDL_GetError();
        return false;
    };
    SDL_GPUBufferCreateInfo b{};
    b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
    b.size = Uint32(source.vertices.bytes);
    asset->vertices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_INDEX;
    b.size = Uint32(source.indices.bytes);
    asset->indices = SDL_CreateGPUBuffer(gpu, &b);
    b.usage = SDL_GPU_BUFFERUSAGE_GRAPHICS_STORAGE_READ;
    b.size = Uint32(source.matrices.bytes);
    asset->matrices = SDL_CreateGPUBuffer(gpu, &b);
    if (!asset->vertices || !asset->indices || !asset->matrices)
        return fail();
#ifdef WILD_GUARDIAN_FACE_BANK
    Uint32 deltaBytes = 0;
    if (asset->face) {
        deltaBytes = Uint32(asset->face->bytes.size() - asset->face->payload);
        b.size = deltaBytes;
        if (deltaBytes)
            asset->deltas = SDL_CreateGPUBuffer(gpu, &b);
        if (!asset->deltas) {
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Guardian face storage unavailable");
            asset->face.reset();
        }
    }
#endif
    asset->images.resize(source.images.size());
    for (size_t i = 0; i < source.images.size(); ++i) {
        const auto &img = source.images[i];
        auto &dst = asset->images[i];
        for (Uint32 size = std::max(img.width, img.height); size > 1; size >>= 1)
            ++dst.levels;
        SDL_GPUTextureCreateInfo t{};
        t.type = SDL_GPU_TEXTURETYPE_2D;
        t.width = img.width;
        t.height = img.height;
        t.layer_count_or_depth = 1;
        t.num_levels = dst.levels;
        t.sample_count = SDL_GPU_SAMPLECOUNT_1;
        t.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER | SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
        if (color[i]) {
            t.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM_SRGB;
            dst.srgb = SDL_CreateGPUTexture(gpu, &t);
            if (!dst.srgb)
                return fail();
        }
        if (normal[i]) {
            t.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
            dst.linear = SDL_CreateGPUTexture(gpu, &t);
            if (!dst.linear)
                return fail();
        }
    }
    UploadLayout upload;
    const auto vo = upload.stream(source.vertices);
    const auto io = upload.stream(source.indices);
    const auto mo = upload.stream(source.matrices);
#ifdef WILD_GUARDIAN_FACE_BANK
    const auto fo = asset->face ? upload.buffer(asset->face->bytes.data() + asset->face->payload, deltaBytes) : 0;
#endif
    std::vector<Uint32> imageOffsets;
    if (cancelled)
        return false;
    for (const auto &img : source.images)
        imageOffsets.push_back(upload.rgba(img.pixels, img.size(), img.width, img.height));
    auto *transfer = upload.stage(gpu);
    if (!transfer)
        return fail();
#ifdef WILD_GUARDIAN_FACE_BANK
    // The staging allocation now owns the deltas. Keep only the cue and offset tables.
    if (asset->face)
        std::vector<uint8_t>().swap(asset->face->bytes);
#endif
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(gpu);
    if (!cmd) {
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return fail();
    }
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy) {
        SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu, transfer);
        return fail();
    }
    auto push = [&](SDL_GPUBuffer *buffer, Uint32 offset, Uint32 size) {
        SDL_GPUTransferBufferLocation src{transfer, offset};
        SDL_GPUBufferRegion dst{buffer, 0, size};
        SDL_UploadToGPUBuffer(copy, &src, &dst, false);
    };
    push(asset->vertices, vo, Uint32(source.vertices.bytes));
    push(asset->indices, io, Uint32(source.indices.bytes));
    push(asset->matrices, mo, Uint32(source.matrices.bytes));
#ifdef WILD_GUARDIAN_FACE_BANK
    if (asset->face)
        push(asset->deltas, fo, deltaBytes);
#endif
#ifdef WILD_VALIDATION_PROFILE_ONLY
    struct FirstFence {
        SDL_GPUDevice *device;
        SDL_GPUFence *fence = nullptr;
        ~FirstFence() { if (fence) SDL_ReleaseGPUFence(device, fence); }
    } firstFence{gpu};
    if (actorTrace.split) {
        SDL_EndGPUCopyPass(copy);
        actorTrace.firstBegin = SDL_GetTicksNS();
        firstFence.fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
        actorTrace.firstEnd = SDL_GetTicksNS();
        if (!firstFence.fence) {
            SDL_ReleaseGPUTransferBuffer(gpu, transfer);
            return fail();
        }
        cmd = SDL_AcquireGPUCommandBuffer(gpu);
        if (!cmd) {
            SDL_ReleaseGPUTransferBuffer(gpu, transfer);
            return fail();
        }
        copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) {
            SDL_CancelGPUCommandBuffer(cmd);
            SDL_ReleaseGPUTransferBuffer(gpu, transfer);
            return fail();
        }
    }
#endif
    for (size_t i = 0; i < source.images.size(); ++i) {
        const auto &img = source.images[i];
        const auto &gpuImage = asset->images[i];
        SDL_GPUTextureTransferInfo src{};
        src.transfer_buffer = transfer;
        src.offset = imageOffsets[i];
        src.pixels_per_row = UploadLayout::rowPixels(img.width);
        src.rows_per_layer = img.height;
        for (SDL_GPUTexture *tex : {gpuImage.srgb, gpuImage.linear})
            if (tex) {
                SDL_GPUTextureRegion dst{};
                dst.texture = tex;
                dst.w = img.width;
                dst.h = img.height;
                dst.d = 1;
                SDL_UploadToGPUTexture(copy, &src, &dst, false);
            }
    }
    SDL_EndGPUCopyPass(copy);
    for (const auto &img : asset->images)
        if (img.levels > 1) {
            if (img.srgb)
                SDL_GenerateMipmapsForGPUTexture(cmd, img.srgb);
            if (img.linear)
                SDL_GenerateMipmapsForGPUTexture(cmd, img.linear);
        }
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.submitBegin = SDL_GetTicksNS();
#endif
    auto *fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.submitEnd = SDL_GetTicksNS();
#endif
    SDL_ReleaseGPUTransferBuffer(gpu, transfer);
    if (!fence)
        return fail();
    source.file.reset();
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.waitBegin = SDL_GetTicksNS();
#endif
    const bool ready = SDL_WaitForGPUFences(gpu, true, &fence, 1);
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.waitEnd = SDL_GetTicksNS();
    if (firstFence.fence) {
        actorTrace.firstReady = SDL_QueryGPUFence(gpu, firstFence.fence);
        actorTrace.firstObserved = SDL_GetTicksNS();
    }
#endif
    SDL_ReleaseGPUFence(gpu, fence);
    if (!ready)
        return fail();
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (firstFence.fence && !actorTrace.firstReady) {
        message = "La subida inicial no se confirmó tras la parte final";
        return false;
    }
#endif
    staged = std::move(asset);
    return true;
}
// The worker owns its buffers and command list. Only the main thread touches
// the scene, the actor cache and the current presentation. Demand is rebuilt
// from this frame, so a burst never queues obsolete poses or extra file reads.
void WorldRenderer::Impl::streamActors(const std::vector<WorldActor> &actors) {
    const auto now = SDL_GetTicks();
    if (loading.valid() && loading.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
        try {
            loading.get();
        } catch (const std::exception &e) {
            loadError = e.what();
            staged.reset();
        }
        const bool wanted =
            ((guideViewport.w > 0 || flight) && loadingModel == "guardian") ||
            std::any_of(actors.begin(), actors.end(), [&](const auto &a) { return a.model == loadingModel; });
#ifdef WILD_VALIDATION_PROFILE_ONLY
        bool published = false;
#endif
        if (staged && wanted) {
            const auto inserted = actorAssets.emplace(loadingModel, std::move(staged));
#ifdef WILD_VALIDATION_PROFILE_ONLY
            published = inserted.second;
#else
            (void)inserted;
#endif
        }
        else if (wanted) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Actor %s: %s", loadingModel.c_str(), loadError.c_str());
            retryAt[loadingModel] = now + 5000;
        }
#ifdef WILD_VALIDATION_PROFILE_ONLY
        if (actorTrace.enabled) {
            const Uint64 collected = SDL_GetTicksNS();
            std::fprintf(stderr,
                "WG_ACTOR_TRACE model=%s begin_ns=%llu pipeline_end_ns=%llu read_begin_ns=%llu read_end_ns=%llu "
                "extra_begin_ns=%llu extra_end_ns=%llu submit_begin_ns=%llu submit_end_ns=%llu "
                "wait_begin_ns=%llu wait_end_ns=%llu worker_end_ns=%llu collected_ns=%llu wanted=%d published=%d "
                "split=%d first_submit_begin_ns=%llu first_submit_end_ns=%llu first_observed_ns=%llu first_ready=%d\n",
                loadingModel.c_str(), static_cast<unsigned long long>(actorTrace.begin),
                static_cast<unsigned long long>(actorTrace.pipelineEnd), static_cast<unsigned long long>(actorTrace.readBegin),
                static_cast<unsigned long long>(actorTrace.readEnd), static_cast<unsigned long long>(actorTrace.extraBegin),
                static_cast<unsigned long long>(actorTrace.extraEnd), static_cast<unsigned long long>(actorTrace.submitBegin),
                static_cast<unsigned long long>(actorTrace.submitEnd), static_cast<unsigned long long>(actorTrace.waitBegin),
                static_cast<unsigned long long>(actorTrace.waitEnd), static_cast<unsigned long long>(actorTrace.workerEnd),
                static_cast<unsigned long long>(collected), int(wanted), int(published), int(actorTrace.split),
                static_cast<unsigned long long>(actorTrace.firstBegin), static_cast<unsigned long long>(actorTrace.firstEnd),
                static_cast<unsigned long long>(actorTrace.firstObserved), int(actorTrace.firstReady));
        }
#endif
        staged.reset();
        loadingModel.clear();
    }

    std::string next;
    int best = 0;
    pending = 0;
    unavailable = false;
    threatMarkers.clear();
    for (size_t i = 0; i < actors.size() + size_t(guideViewport.w > 0 || flight); ++i) {
        const auto &a = i<actors.size() ? actors[i] : guide;
        auto available = actorAssets.find(a.model);
        if (available != actorAssets.end()) {
            available->second->lastSeen = now;
            continue;
        }
        ++pending;
        const bool animal = beastModel(a.model);
        if (animal)
            threatMarkers.push_back({a.x, a.y, a.z});
        auto retry = retryAt.find(a.model);
        if (retry != retryAt.end() && now < retry->second) {
            unavailable = true;
            continue;
        }
        // A spell gesture is brief. Attackers precede workers on a restored raid.
        const int priority = a.model == "guardian" ? 3 : animal ? 2 : 1;
        if (!loading.valid() && priority > best) {
            best = priority;
            next = a.model;
        }
    }
    // Returning actors can share their assets. Retire at most one unused model
    // per frame, after a grace period for brief gaps between publications.
    for (auto it = actorAssets.begin(); it != actorAssets.end(); ++it) {
        if (now - it->second->lastSeen >= 15000) {
            actorAssets.erase(it);
            break;
        }
    }
    if (!next.empty()) {
        loadingModel = next;
        loadError.clear();
        cancelled = false;
#ifdef WILD_VALIDATION_PROFILE_ONLY
        actorTrace = {};
        const char *actorTraceFlag = SDL_getenv("WG_ACTOR_TRACE");
        const char *frameTraceFlag = SDL_getenv("WG_FRAME_TRACE");
        const char *splitFlag = SDL_getenv("WG_ACTOR_SPLIT");
        actorTrace.split = !actorSplitUsed && splitFlag && std::strcmp(splitFlag, "1") == 0;
        if (actorTrace.split) actorSplitUsed = true;
        actorTrace.enabled = actorTrace.split || (actorTraceFlag && std::strcmp(actorTraceFlag, "1") == 0 && frameTraceFlag && *frameTraceFlag);
#endif
        try {
            loading = std::async(std::launch::async, [this] {
#ifdef WILD_VALIDATION_PROFILE_ONLY
                struct FinishActorTrace {
                    ActorTrace &trace;
                    ~FinishActorTrace() { if (trace.enabled) trace.workerEnd = SDL_GetTicksNS(); }
                } finishTrace{actorTrace};
                if (actorTrace.enabled) actorTrace.begin = SDL_GetTicksNS();
#endif
                if (!loadActor(loadingModel, loadError) || cancelled)
                    staged.reset();
            });
        } catch (const std::exception &e) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Actor task %s: %s", next.c_str(), e.what());
            retryAt[next] = now + 5000;
            unavailable = true;
        }
    }
}
void WorldRenderer::tutorialPortrait(float x,float y,float size,float seconds) {
    if (!impl) return;
    impl->guideViewport = {x,y,size,size,0.f,.0001f};
    impl->guide.time = seconds;
    impl->speech.reset();
#ifdef WILD_GUARDIAN_FACE_BANK
    impl->facialSample.reset();
#endif
    impl->guide.bones.clear();
    impl->flight.reset();
}
const GuardianGestureBank *WorldRenderer::tutorialGestures() const {
    if (!impl)
        return nullptr;
    auto it = impl->actorAssets.find("guardian");
    return it != impl->actorAssets.end() && it->second->voiceRig ? &it->second->voiceRig->cues : nullptr;
}
void WorldRenderer::tutorialGesture(const GuardianGestureSample &sample) {
    if (impl && sample.gestureWeight > 0 && sample.gestureWeight <= 1 &&
        std::isfinite(sample.gestureTime) && sample.gestureTime >= 0 &&
        (sample.clip == "Explain" || sample.clip == "Warning" || sample.clip == "Enthusiasm"))
        impl->speech = sample;
}
#ifdef WILD_GUARDIAN_FACE_BANK
const GuardianFaceUnit *WorldRenderer::tutorialFaceUnit() const {
    if (!impl) return nullptr;
    auto it = impl->actorAssets.find("guardian");
    return it != impl->actorAssets.end() && it->second->face ? &it->second->face->voices : nullptr;
}
void WorldRenderer::tutorialFace(const GuardianFaceFrame &frame) {
    if (!impl) return;
    for (double v : frame.visemes) if (!std::isfinite(v) || v < 0 || v > 1) return;
    if (!std::isfinite(frame.blink) || frame.blink < 0 || frame.blink > 1 ||
        !std::isfinite(frame.expressionWeight) || frame.expressionWeight < 0 || frame.expressionWeight > 1) return;
    impl->facialSample = frame;
}
#endif
void WorldRenderer::tutorialFlight(const GuideFlight &f) {
    if (!impl)
        return;
    impl->guideViewport = {};
    impl->flight = f;
}
size_t WorldRenderer::pendingActors() const {
    return impl ? impl->pending : 0;
}
bool WorldRenderer::assetWarning() const {
    return impl && impl->unavailable;
}
bool WorldRenderer::update(const std::vector<WorldActor> &actors, float night,
                           const std::vector<WorldItem> *items, const wild::motion::SampleRows *rows) {
    if (!impl || !impl->loaded) {
        error = "Mundo no cargado";
        return false;
    }
    if (!finite(night) || night < 0 || night > 1 || actors.size() > 10000) {
        error = "Estado de actores o noche inválido";
        return false;
    }
    if (rows && !rows->valid(actors)) {
        error = "Filas de paleta inválidas";
        return false;
    }
    static constexpr std::array<std::string_view, 10> models = {
        "olderMale", "olderFemale", "youngMale", "youngFemale", "warthog",
        "lion",      "rhino",       "hyena",     "buffalo",     "guardian"};
    for (const auto &a : actors)
        if (a.id.empty() || std::find(models.begin(), models.end(), std::string_view(a.model)) == models.end() ||
            (a.clip.empty() && a.bones.empty() && !a.motionId) ||
            (a.motionId && !wild::motion::isPaletteAnimal(a)) || !finite(a.x) || !finite(a.y) || !finite(a.z) ||
            !finite(a.yaw) || !finite(a.time) || a.time < 0 || !finite(a.scale) || a.scale <= 0 ||
            !finite(a.recoveryExit) || a.recoveryExit < 0 || a.recoveryExit > 1) {
            error = "Actor de mundo inválido";
            return false;
        }
    auto &idOrder = impl->actorIdScratch;
    idOrder.resize(actors.size());
    // Sort only indices. Keep no borrowed IDs when the caller releases its view.
    for (size_t i = 0; i < idOrder.size(); ++i)
        idOrder[i] = i;
    std::sort(idOrder.begin(), idOrder.end(), [&](size_t a, size_t b) { return actors[a].id < actors[b].id; });
    for (size_t i = 1; i < idOrder.size(); ++i)
        if (actors[idOrder[i - 1]].id == actors[idOrder[i]].id) {
            error = "Actor de mundo inválido";
            return false;
        }
    impl->streamActors(actors);
    for (const auto &a : actors) {
        auto asset = impl->actorAssets.find(a.model);
        if (asset == impl->actorAssets.end())
            continue;
        const auto &package = asset->second->data;
        const auto *selected = (a.bones.empty() && !a.motionId) ? actorClip(package, a.model, a.clip)
                                                               : &package.clips.front();
        if (!selected) {
            error = "Animación no disponible: " + a.model + "/" + a.clip;
            return false;
        }
        if (!a.bones.empty()) {
            const bool person = a.model == "olderMale" || a.model == "olderFemale" ||
                                a.model == "youngMale" || a.model == "youngFemale";
            if (person || a.bones.size() != selected->bones.size() * 16 || a.yaw != 0 || a.scale != 1 ||
                !std::all_of(a.bones.begin(), a.bones.end(), [](float v) { return finite(v); })) {
                error = "Paleta física de animal inválida";
                return false;
            }
        }
        if (a.clip == "Dig" && selected->name == "Harvest") {
            static bool reported = false;
            if (!reported) {
                std::fprintf(stderr, "Aviso: Dig usa temporalmente la animación Harvest.\n");
                reported = true;
            }
        }
    }
    if (items && !impl->setItems(*items)) {
        error = SDL_GetError();
        return false;
    }
    uint64_t count = actors.size();
    for (const auto &g : impl->groups)
        count += g.size();
    if (count > 200000) {
        error = "Demasiadas instancias";
        return false;
    }
    if (!impl->ensureInstanceCapacity(Uint32(count))) {
        error = SDL_GetError();
        return false;
    }
    if (!impl->worldActors.empty() && impl->worldActors.back().id == "tutorial-guide")
        impl->worldActors.back().bones.swap(impl->pointingPalette);
    if (!impl->pending) {
        impl->worldActors = actors;
        if (rows) {
            for (size_t i = 0; i < actors.size(); ++i)
                if (!rows->apply(i, impl->worldActors[i])) {
                    error = "No se pudo aplicar la paleta de actor";
                    return false;
                }
        }
    } else {
        impl->worldActors.clear();
        for (size_t i = 0; i < actors.size(); ++i) {
            const auto &a = actors[i];
            if (!impl->actorAssets.count(a.model)) continue;
            impl->worldActors.push_back(a);
            if (rows && !rows->apply(i, impl->worldActors.back())) {
                error = "No se pudo aplicar la paleta de actor";
                return false;
            }
        }
    }
    impl->guide.bones.clear();
    if (impl->flight || (impl->guideViewport.w > 0 && impl->speech)) {
        const auto found = impl->actorAssets.find("guardian");
        if (found != impl->actorAssets.end()) {
            const auto &asset = found->second->data;
            const auto *clip = actorClip(asset, "guardian", "Tutorial_Idle");
            auto *rig = found->second->voiceRig.get();
            if (clip && rig && impl->speech) {
                const auto &s = *impl->speech;
                auto &out = impl->flight ? impl->pointingPalette : impl->guide.bones;
                rig->pose.sample(out, impl->flight ? impl->flight->time : impl->guide.time,
                                 s.clip, s.gestureTime, s.gestureWeight, false, true, s.explanation);
            }
            if (impl->flight && clip && asset.pointing && impl->flight->scale > 0 &&
                std::isfinite(impl->flight->time) && impl->flight->time >= 0) {
                const auto &f = *impl->flight;
                const float c = std::cos(f.yaw), s = std::sin(f.yaw);
                const float dx = f.targetX - f.x, dz = f.targetZ - f.z;
                const GuardianRig::Vec aim{(dx * c - dz * s) / f.scale, (f.targetY - f.y) / f.scale,
                                           (dx * s + dz * c) / f.scale};
                const float phase = float(std::fmod(f.time * clip->rate, double(clip->frames)));
                // The pointing arm has priority over the speech gesture.
                if (rig && impl->speech)
                    asset.pointing->point(impl->pointingPalette.data(), aim, std::clamp(f.weight, 0.f, 1.f));
                else
                    asset.pointing->sample(impl->pointingPalette, clip->bones.size(), phase, aim, f.weight);
                impl->worldActors.push_back({"tutorial-guide", "guardian", "Tutorial_Idle", f.x, f.y, f.z,
                                             f.yaw, f.time, f.scale, 0, std::move(impl->pointingPalette)});
            }
        }
    }
    impl->night = night;
    error.clear();
    return true;
}
bool WorldRenderer::Impl::prepareLiveBones(SDL_GPUCommandBuffer *cmd, const wild::motion::PaletteBatch *poses) {
    liveBonesOffsets.assign(worldActors.size(), 0);
    bool external = false;
    for (size_t i = 0; i < worldActors.size(); ++i) {
        const auto &a = worldActors[i];
        if (!a.motionId) continue;
        const auto found = actorAssets.find(a.model);
        if (found == actorAssets.end()) continue;
        const auto &clips = found->second->data.clips;
        std::uint32_t offset = 0;
        if (clips.empty() || !wild::motion::resolveRenderPalette(a, poses, clips.front().bones.size(), offset))
            return SDL_SetError("Paleta externa de animal inválida");
        liveBonesOffsets[i] = offset;
        external = true;
    }
    if (external && (!poses || poses->used() > 1024ull * 1024))
        return SDL_SetError("Paletas físicas demasiado grandes");
    uint64_t total = external ? uint64_t(poses->used()) * 16 : 0;
    for (size_t i = 0; i < worldActors.size(); ++i) {
        if (!worldActors[i].motionId) liveBonesOffsets[i] = Uint32(total / 4);
        total += worldActors[i].bones.size();
    }
    portraitOffset = Uint32(total / 4);
    total += guide.bones.size();
    if (!total)
        return true;
    if (total > 16ull * 1024 * 1024)
        return SDL_SetError("Paletas físicas demasiado grandes");
    const Uint32 bytes = Uint32(total * sizeof(float));
    if (bytes > liveBonesCapacity) {
        SDL_GPUBufferCreateInfo b{};
        b.usage = SDL_GPU_BUFFERUSAGE_GRAPHICS_STORAGE_READ;
        b.size = bytes;
        auto *next = SDL_CreateGPUBuffer(gpu, &b);
        if (!next)
            return false;
        SDL_GPUTransferBufferCreateInfo t{};
        t.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        t.size = bytes;
        auto *transfer = SDL_CreateGPUTransferBuffer(gpu, &t);
        if (!transfer) {
            SDL_ReleaseGPUBuffer(gpu, next);
            return false;
        }
        if (liveBones)
            SDL_ReleaseGPUBuffer(gpu, liveBones);
        if (liveBonesTransfer)
            SDL_ReleaseGPUTransferBuffer(gpu, liveBonesTransfer);
        liveBones = next;
        liveBonesTransfer = transfer;
        liveBonesCapacity = bytes;
    }
    auto *mapped = static_cast<float *>(SDL_MapGPUTransferBuffer(gpu, liveBonesTransfer, true));
    if (!mapped)
        return false;
    size_t at = 0;
    if (external) {
        std::memcpy(mapped, poses->data(), poses->used() * sizeof(wild::motion::JointMatrix));
        at = poses->used() * 16;
    }
    for (const auto &a : worldActors) {
        if (!a.bones.empty()) {
            std::memcpy(mapped + at, a.bones.data(), a.bones.size() * sizeof(float));
            at += a.bones.size();
        }
    }
    if (!guide.bones.empty())
        std::memcpy(mapped + at, guide.bones.data(), guide.bones.size() * sizeof(float));
    SDL_UnmapGPUTransferBuffer(gpu, liveBonesTransfer);
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy)
        return false;
    SDL_GPUTransferBufferLocation src{liveBonesTransfer, 0};
    SDL_GPUBufferRegion dst{liveBones, 0, bytes};
    SDL_UploadToGPUBuffer(copy, &src, &dst, true);
    SDL_EndGPUCopyPass(copy);
    return true;
}
bool WorldRenderer::Impl::updateSun(SDL_GPUCommandBuffer *cmd) {
    std::vector<Instance> all;
    std::vector<Batch> draw;
    for (size_t i = 0; i < groups.size(); ++i) {
        const Uint32 first = Uint32(all.size());
        all.insert(all.end(), groups[i].begin(), groups[i].end());
        if (!groups[i].empty())
            draw.push_back({i, first, Uint32(groups[i].size())});
    }
    if (!all.empty()) {
        void *mapped = SDL_MapGPUTransferBuffer(gpu, instanceTransfer, true);
        if (!mapped)
            return false;
        std::memcpy(mapped, all.data(), all.size() * sizeof(Instance));
        SDL_UnmapGPUTransferBuffer(gpu, instanceTransfer);
        SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy)
            return false;
        SDL_GPUTransferBufferLocation src{instanceTransfer, 0};
        SDL_GPUBufferRegion dst{instances, 0, Uint32(all.size() * sizeof(Instance))};
        SDL_UploadToGPUBuffer(copy, &src, &dst, true);
        SDL_EndGPUCopyPass(copy);
    }
    SDL_GPUDepthStencilTargetInfo target{};
    target.texture = sunDepth;
    target.clear_depth = 1;
    target.load_op = SDL_GPU_LOADOP_CLEAR;
    target.store_op = SDL_GPU_STOREOP_STORE;
    target.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
    target.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
    SDL_GPURenderPass *pass = SDL_BeginGPURenderPass(cmd, nullptr, 0, &target);
    if (!pass)
        return false;
    SDL_PushGPUVertexUniformData(cmd, 0, &sunVP, sizeof(sunVP));
    SDL_BindGPUGraphicsPipeline(pass, sunPipeline);
    for (const auto &batch : draw) {
        const auto &m = meshes[batch.mesh];
        SDL_GPUBufferBinding vb[] = {{vertices, m.voffset},
                                     {instances, batch.first * Uint32(sizeof(Instance))}};
        SDL_GPUBufferBinding ib{indices, m.ioffset};
        SDL_GPUTextureSamplerBinding tex{textures[m.texture].gpu, clampSampler};
        SDL_BindGPUVertexBuffers(pass, 0, vb, 2);
        SDL_BindGPUIndexBuffer(pass, &ib, SDL_GPU_INDEXELEMENTSIZE_32BIT);
        SDL_BindGPUFragmentSamplers(pass, 0, &tex, 1);
        SDL_DrawGPUIndexedPrimitives(pass, m.icount, batch.count, 0, 0, 0);
    }
    SDL_EndGPURenderPass(pass);
    sunDirty = false;
    return true;
}
void WorldRenderer::Impl::drawActors(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, bool portrait, float renderScale) {
    if (portrait) {
        auto loaded = actorAssets.find(guide.model);
        if(guideViewport.w<=0 || loaded==actorAssets.end() ||
           !actorClip(loaded->second->data,guide.model,guide.clip)) return;
        const SDL_GPUViewport viewport{guideViewport.x*renderScale,guideViewport.y*renderScale,
                                       guideViewport.w*renderScale,guideViewport.h*renderScale,0.f,.0001f};
        SDL_SetGPUViewport(pass,&viewport);
    } else if (worldActors.empty())
        return;
    struct Pose {
        float bind[16], neckPivot[4];
        Uint32 lookJoints[4];
        float placement[4], timing[4];
        Uint32 offsets[4], offsets2[4];
        Uint32 upperBody, lowerSpine;
        float torsoTurn, torsoTilt;
        Uint32 faceTraits;
        float mouthY, invFaceHeight;
        Uint32 faceJoints;
        float eye[3], mouth;
        float gaze[2], smile, pad;
    };
    struct Material {
        float color[4], surface[4], pbr[4];
    };
    for (int transparent = 0; transparent < 2; ++transparent) {
        SDL_BindGPUGraphicsPipeline(pass, transparent ? actorBlend : actorOpaque);
        const size_t count = portrait ? 1 : visibleActors.size();
        for(size_t i=0;i<count;++i) {
            const size_t actorIndex = portrait ? 0 : visibleActors[i];
            const auto &entity = portrait ? guide : worldActors[actorIndex];
            auto &asset = *actorAssets.at(entity.model);
            const bool live = entity.motionId || !entity.bones.empty();
            const auto *clip = live ? &asset.data.clips.front() : actorClip(asset.data, entity.model, entity.clip);
            const bool person = entity.model == "olderMale" || entity.model == "olderFemale" ||
                                entity.model == "youngMale" || entity.model == "youngFemale";
            double time = entity.clip == "idle" && !person ? 0 : double(entity.time);
            time = clip->loop ? std::fmod(time, clip->duration) : std::min(time, clip->times.back());
            if (clip->name == "Idle" && entity.recoveryExit > 0) {
                const double x = entity.recoveryExit;
                time *= 1 - x * x * (3 - 2 * x);
            }
            auto next = std::upper_bound(clip->times.begin(), clip->times.end(), time);
            size_t a = next == clip->times.begin()
                           ? 0
                           : std::min<size_t>(size_t(next - clip->times.begin() - 1), clip->frames - 2);
            size_t b = a + 1;
            const double span = clip->times[b] - clip->times[a];
            const float fraction = float(std::clamp((time - clip->times[a]) / span, 0.0, 1.0));
            const Uint32 stride = Uint32((clip->bones.size() + clip->attachments.size()) * 4);
            SDL_GPUBuffer *palette = live ? liveBones : asset.matrices;
#ifdef WILD_GUARDIAN_FACE_BANK
            const auto cast = entity.castActing && asset.face && !portrait && !live &&
                              entity.id=="summoned-guardian" && entity.model=="guardian" ?
                              wild::acting::castExpression(entity.clip,entity.time) : wild::acting::CastExpression{};
            const bool talking = bool(cast) ||
                                 (facialSample && asset.face && (portrait || entity.id == "tutorial-guide"));
            if (talking) {
                SDL_BindGPUGraphicsPipeline(pass, speaking[transparent]);
                SDL_GPUBuffer *buffers[]{palette, asset.deltas};
                SDL_BindGPUVertexStorageBuffers(pass, 0, buffers, 2);
            } else
#endif
                SDL_BindGPUVertexStorageBuffers(pass, 0, &palette, 1);
            const float attention = std::clamp(std::abs(entity.glance)*3.f + std::abs(entity.lift)*5.f, 0.f, 1.f);
            const float turn = entity.glance + (1-attention)*entity.restTurn;
            const float tilt = entity.lift + (1-attention)*entity.restTilt;
            for (const auto &mesh : asset.data.meshes) {
                const auto &mat = asset.data.materials[mesh.material];
                if ((mat.alpha == 2) != bool(transparent))
                    continue;
                Uint32 attachment = 0;
                if (!mesh.rigged) {
                    if (live)
                        continue; // la paleta física de animales no incluye accesorios
                    auto found =
                        std::find(clip->attachments.begin(), clip->attachments.end(), mesh.attachment);
                    if (found == clip->attachments.end())
                        continue;
                    attachment = Uint32(clip->bones.size() + size_t(found - clip->attachments.begin()));
                }
                Pose pose{};
                std::copy(mesh.bind.begin(), mesh.bind.end(), pose.bind);
                pose.placement[0] = entity.x;
                pose.placement[1] = entity.y + (person ? .025f : 0);
                pose.placement[2] = entity.z;
                pose.placement[3] = entity.scale;
                const float layer = entity.recoveryExit * float(clip->layers - 1);
                const Uint32 lo = Uint32(std::floor(layer)), hi = std::min(lo + 1, clip->layers - 1);
                pose.timing[3] = portrait ? 1.f : 0.f;
                if (person && !live && entity.clip == "idle" && !portrait && mesh.rigged &&
                    (turn || tilt) && asset.data.neckPivot[3]) {
                    std::copy(asset.data.neckPivot.begin(), asset.data.neckPivot.end(), pose.neckPivot);
                    std::copy(asset.data.lookJoints.begin(), asset.data.lookJoints.end(), pose.lookJoints);
                    std::memcpy(&pose.offsets2[2], &turn, sizeof(float));
                    std::memcpy(&pose.offsets2[3], &tilt, sizeof(float));
                    pose.upperBody = asset.data.upperBody;
                    pose.lowerSpine = asset.data.lowerSpine;
                    pose.torsoTurn = entity.torsoTurn + (1-attention)*entity.restTurn*.24f;
                    pose.torsoTilt = entity.torsoTilt + (1-attention)*entity.restTilt*.32f;
                }
                if (int(mesh.material) == asset.lashSkin || int(mesh.material) == asset.lashLids) {
                    const float blink = live || portrait ? 0.f : std::clamp(entity.blink, 0.f, 1.f);
                    pose.pad = (1.f + blink) * (int(mesh.material) == asset.lashLids ? -1.f : 1.f);
                }
                pose.timing[0] = entity.yaw;
                pose.timing[1] = fraction;
                pose.timing[2] = layer - float(lo);
                pose.offsets[0] = clip->baseFloat4 + (lo * clip->frames + Uint32(a)) * stride;
                pose.offsets[1] = clip->baseFloat4 + (lo * clip->frames + Uint32(b)) * stride;
                pose.offsets[2] = mesh.rigged ? 0 : 1;
                pose.offsets[3] = attachment;
                const float spanY = asset.data.eyeY - asset.data.mouthY;
                if (person && mesh.rigged && entity.faceTraits && asset.data.mouthY > 0 &&
                    spanY > .09f && spanY < .3f) {
                    pose.faceTraits = entity.faceTraits;
                    for (const Uint32 joint : asset.data.lookJoints)
                        if (joint < 32) pose.faceJoints |= 1u << joint;
                    pose.mouthY = asset.data.mouthY;
                    pose.invFaceHeight = 1.f/spanY;
                    if (!live && !mesh.blinkOffset) {
                        const auto &eye = asset.data.eyeCentre;
                        std::copy(eye.begin(),eye.end(),pose.eye);
                        pose.gaze[0] = entity.gazeX*(1-entity.blink);
                        pose.gaze[1] = entity.gazeY*(1-entity.blink);
                        pose.smile = entity.smile;
                        if (mesh.mouthOffset && entity.mouth > 0) {
                            pose.offsets[3] = mesh.mouthOffset;
                            pose.mouth = std::min(entity.mouth,.6f);
                        }
                    }
                }
                // Rigged meshes use neither the rigid attachment index nor the portrait flag.
                if (person && mesh.rigged && mesh.blinkOffset && !live && !portrait && entity.blink > 0) {
                    pose.offsets[3] = mesh.blinkOffset;
                    pose.timing[3] = -std::min(1.f,entity.blink);
                }
                pose.offsets2[0] = clip->baseFloat4 + (hi * clip->frames + Uint32(a)) * stride;
                pose.offsets2[1] = clip->baseFloat4 + (hi * clip->frames + Uint32(b)) * stride;
                if (live) {
                    pose.timing[1] = pose.timing[2] = 0;
                    const auto offset = portrait ? portraitOffset : liveBonesOffsets[actorIndex];
                    pose.offsets[0] = pose.offsets[1] = offset;
                    pose.offsets2[0] = pose.offsets2[1] = offset;
                }
                Material material{};
                std::copy(mat.color.begin(), mat.color.end(), material.color);
                material.surface[0] = mat.doubleSided ? 1.f : 0.f;
                material.surface[1] = mat.normalScale;
                material.surface[2] = float(mat.alpha);
                material.surface[3] = mat.cutoff;
                material.pbr[0] = mat.metallic;
                material.pbr[1] = mat.roughness;
                material.pbr[3] = person ? 1.f : 0.f;
                if (entity.model == "guardian") {
                    material.pbr[0] = entity.time;
                    material.pbr[1] = entity.y;
                    material.pbr[3] = portrait                         ? 6.f
                                      : entity.clip == "Tutorial_Idle" ? 7.f
                                      : entity.clip == "Spell_Attack"  ? 2.f
                                      : entity.clip == "Spell_Shield"  ? 3.f
                                      : entity.clip == "Spell_Grow"    ? 4.f
                                                                       : 5.f;
                }
                material.pbr[2] = (format != SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM_SRGB &&
                                   format != SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM_SRGB)
                                      ? 1.f
                                      : 0.f;
#ifdef WILD_GUARDIAN_FACE_BANK
                if (talking) {
                    // Nine visemes, one expression and up to two shells per eyelid.
                    struct Target { Uint32 offset; float weight; Uint32 pad[2]; };
                    struct { Uint32 count, pad[3]; Target targets[16]; } face{};
                    static_assert(sizeof(face) == 17 * 16);
                    for (const auto &part : asset.face->meshes) {
                        if (part.name != mesh.name)
                            continue;
                        for (const auto &target : part.targets) {
                            const float w = cast ? cast.weight(target.name) :
                                float(GuardianFaceBank::weight(*facialSample, part, target.name));
                            if (w > 0 && face.count < 16)
                                face.targets[face.count++] = {Uint32(target.offset), w, {}};
                        }
                        break;
                    }
                    SDL_PushGPUVertexUniformData(cmd, 2, &face, sizeof(face));
                }
#endif
                SDL_PushGPUVertexUniformData(cmd, 1, &pose, sizeof(pose));
                SDL_PushGPUFragmentUniformData(cmd, 1, &material, sizeof(material));
                SDL_GPUBufferBinding vb{asset.vertices, mesh.vertexOffset},
                    ib{asset.indices, mesh.indexOffset};
                SDL_BindGPUVertexBuffers(pass, 0, &vb, 1);
                SDL_BindGPUIndexBuffer(pass, &ib, SDL_GPU_INDEXELEMENTSIZE_32BIT);
                SDL_GPUTextureSamplerBinding textures[] = {
                    {asset.images[size_t(mat.albedo)].srgb, clampSampler},
                    {sunDepth, sunSampler},
                    {this->textures[daySky].gpu, skySampler},
                    {this->textures[nightSky].gpu, skySampler},
                    {asset.images[size_t(mat.normal)].linear, clampSampler},
                    {asset.images[size_t(mat.metallicRoughness)].linear, clampSampler}};
                SDL_BindGPUFragmentSamplers(pass, 0, textures, 6);
                SDL_DrawGPUIndexedPrimitives(pass, mesh.indices, 1, 0, 0, 0);
            }
#ifdef WILD_GUARDIAN_FACE_BANK
            if (talking)
                SDL_BindGPUGraphicsPipeline(pass, transparent ? actorBlend : actorOpaque);
#endif
        }
    }
}
void WorldRenderer::close() {
    if (impl && (impl->worldUpload || impl->worldCreate)) {
        cancelLoad();
        return; // caller keeps polling until the transfer/final fences retire
    }
    if (impl && impl->incrementalMode && !worldActorRetired(impl->loading)) {
        impl->cancelled = true;
        // Withdraw the scene now. Keep the staging owner alive until the job retires.
        impl->loaded = impl->prepared = false;
        impl->pending = 0;
        impl->unavailable = false;
        impl->actorCleanupPending = true;
        impl->loadStatus = LoadStatus::Cancelling;
        return;
    }
    if (impl) {
        impl->clearScene();
        impl->actorCleanupPending = false;
        impl->incrementalMode = false;
        impl->loadStatus = LoadStatus::Idle;
    }
}
void WorldRenderer::release() {
    if (impl) {
        impl->destroy();
        impl.reset();
    }
}

bool WorldRenderer::prepare(SDL_GPUCommandBuffer *cmd, const WorldCamera &cam, int w, int h, float elapsed,
                            const wild::motion::PaletteBatch *poses) {
    if (!impl || !impl->loaded || !cmd || w <= 0 || h <= 0 || !finite(elapsed) || !finite(cam.x) ||
        !finite(cam.y) || !finite(cam.z) || !finite(cam.yaw) || !finite(cam.pitch) || !finite(cam.distance) ||
        cam.distance <= 0) {
        error = "Cámara o mundo no válidos";
        return false;
    }
    auto &p = *impl;
    const int displayWidth = w, displayHeight = h;
    // Supersample the fine geometry of the blades, roof trim and characters.
    // Resolve through the existing linear composite before drawing the HUD.
    if (w <= 1440 && h <= 1440 && uint64_t(w) * h <= 1050000) {
        w *= 2;
        h *= 2;
    }
    if (!p.resize(Uint32(w), Uint32(h))) {
        error = SDL_GetError();
        return false;
    }
    if (p.sunDirty && !p.updateSun(cmd)) {
        error = SDL_GetError();
        return false;
    }
    if (!p.defensePrepare(cmd, cam.distance) || !p.prepareLiveBones(cmd, poses)) {
        error = SDL_GetError();
        return false;
    }
    V3 eye, forward;
    Matrix vp = cameraMatrix(cam, float(w) / h, eye, forward);
    auto &visible = p.visibleInstances;
    visible.clear();
    visible.reserve(p.instanceCapacity);
    p.batches.clear();
    // Keep a fixed budget for simultaneous, non-overlapping agricultural areas.
    const WorldEffect *pulses[4]{};
    size_t pulseCount = 0;
    for (const auto &e : p.defenseEffects)
        if ((e.kind == "growth" || e.kind == "multiply") && e.age >= 0 && e.age < 1.75f &&
            e.radius > 0 && e.age < e.duration) {
            if (pulseCount < 4) pulses[pulseCount++] = &e;
            else {
                auto oldest = std::max_element(pulses, pulses+4, [](auto a, auto b){return a->age < b->age;});
                if (e.age < (*oldest)->age) *oldest = &e;
            }
        }
    for (size_t id = 0; id < p.groups.size(); id++) {
        const bool crop = pulseCount && p.meshes[id].name.rfind("crop:", 0) == 0;
        Uint32 first = Uint32(visible.size());
        for (const auto &item : p.groups[id]) {
            const V3 d = {item.x - eye.x, item.y - eye.y, item.z - eye.z};
            const float radius = std::max(.5f, item.radius);
            if (dot(d, forward) < -radius || dot(d, d) > (225 + radius) * (225 + radius))
                continue;
            visible.push_back(item);
            for (size_t i = 0; crop && i < pulseCount; ++i) {
                const auto *pulse = pulses[i];
                const float distance = std::hypot(item.x-pulse->x, item.z-pulse->z);
                if (distance <= pulse->radius) {
                    const float t = (pulse->age - .28f - .42f * distance / pulse->radius) / .95f;
                    if (t > 0 && t < 1) {
                        const float wave = std::sin(3.14159265f*t);
                        // Negative instance tags: Grow [-1,0), Multiply [-3,-2).
                        visible.back().pad = pulse->kind == "growth" ? -wave : -2.f-wave;
                    }
                    break;
                }
            }
        }
        const Uint32 count = Uint32(visible.size()) - first;
        if (count)
            p.batches.push_back({id, first, count});
    }
    // Los actores conservan el contacto local sin regenerar el mapa solar.
    const auto contactStart = visible.size();
    p.visibleActors.clear();
    for (size_t actorIndex = 0; actorIndex < p.worldActors.size(); ++actorIndex) {
        const auto &a = p.worldActors[actorIndex];
        const V3 d = {a.x - eye.x, a.y - eye.y, a.z - eye.z};
        const float reach = std::max(3.f, 5 * a.scale);
        if (dot(d, forward) < -reach || dot(d, d) > (225 + reach) * (225 + reach))
            continue;
        p.visibleActors.push_back(actorIndex);
        if (a.model == "guardian")
            continue; // Floating above the terrain.
        const bool person = a.model == "olderMale" || a.model == "olderFemale" || a.model == "youngMale" ||
                            a.model == "youngFemale";
        const float radius = person                 ? .45f
                             : a.model == "warthog" ? 1.1f
                             : a.model == "hyena"   ? .9f
                             : a.model == "buffalo" ? .97f
                             : a.model == "lion"    ? .85f
                                                    : 1.55f;
        visible.push_back({a.x, a.y, a.z, 1, a.yaw, radius * a.scale, 1, 0});
    }
    // Los materiales transparentes se emiten detrás de los opacos. Ordenar
    // actores por distancia reduce solapes sin ordenar mallas en cada píxel.
    std::stable_sort(p.visibleActors.begin(), p.visibleActors.end(), [&](size_t a, size_t b) {
        const auto &x = p.worldActors[a], &y = p.worldActors[b];
        return dot(sub({x.x, x.y, x.z}, eye), sub({x.x, x.y, x.z}, eye)) >
               dot(sub({y.x, y.y, y.z}, eye), sub({y.x, y.y, y.z}, eye));
    });
    const auto contacts = Uint32(visible.size());
    p.meadow.gather(visible, p.batches, p.worldItems, eye, forward, elapsed);
    p.visibleCount = Uint32(visible.size());
    if (p.visibleCount > p.instanceCapacity && !p.ensureInstanceCapacity((p.visibleCount + 4095u) & ~4095u)) {
        error = SDL_GetError();
        return false;
    }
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
    // Keep the contact pass on the original instance stream. Main geometry
    // consumes the GPU-compacted stream and its per-material indirect ranges.
    p.dispatches.clear();
    p.dispatches.push_back({p.groundClusters, {}});
    for (const auto &batch : p.batches) {
        const auto &m = p.meshes[batch.mesh];
        const bool grass = batch.first >= contacts;
        const float displacement = grass ? 3.f : (pulseCount && m.name.rfind("crop:", 0) == 0 ? 1.f : 0.f);
        p.dispatches.push_back({m.clusters, {batch.first, batch.count}, displacement});
    }
    const auto view = wild::geometry::View::perspective(vp.x, eye.x, eye.y, eye.z,
                                                       .5f * h / std::tan(worldHalfFov), .5f);
    if (!p.selection.record(cmd, view, p.clusterBuffer, p.instances, p.dispatches, 128ull << 20)) {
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
    const float palettes[6][3] = {{.74f, .72f, .60f}, {.67f, .75f, .69f}, {.65f, .73f, .68f},
                                  {.57f, .55f, .53f}, {.75f, .64f, .52f}, {.81f, .73f, .61f}};
    struct Scene {
        float eyeNight[4], visual[4], fog[4], bounds[4], lamps[48], sunVP[16], footprints[12][4];
        float viewForward[4], viewRight[4], viewUp[4], fluidOffset[4];
    } scene{};
    const V3 right = unit(cross(forward, {0, 1, 0})), up = cross(right, forward);
    auto axis = [](float *dst, V3 v, float scale) {
        dst[0] = v.x * scale;
        dst[1] = v.y * scale;
        dst[2] = v.z * scale;
    };
    axis(scene.viewForward, forward, 1);
    axis(scene.viewRight, right, std::tan(worldHalfFov) * float(w) / h);
    axis(scene.viewUp, up, std::tan(worldHalfFov));
    // world-atmosphere.js waterSeed, before conversion to float.
    scene.fluidOffset[0] = (p.waterSeed % 1031u) * .031f;
    scene.fluidOffset[1] = ((p.waterSeed >> 12) % 937u) * .037f;
    scene.fluidOffset[2] = p.bedLow;
    scene.fluidOffset[3] = p.bedSpan;
    // Los contactos de actores están al final de la lista, antes de la pradera.
    // Limitar las sombras sobre hojas para acotar el coste en oleadas grandes.
    const size_t actorCount = contacts - contactStart;
    for (size_t i = 0; i < std::min<size_t>(actorCount, 12); ++i) {
        const auto &a = visible[contacts - actorCount + i];
        scene.footprints[i][0] = a.x;
        scene.footprints[i][1] = a.z;
        scene.footprints[i][2] = a.radius;
        scene.footprints[i][3] = a.radius < .6f ? 1.52f : a.radius * 1.8f;
    }
    std::copy_n(p.lamps, 48, scene.lamps);
    // Stagger entrances during dusk/dawn using stable positions, even after a reload.
    if (p.night > 0 && p.night < 1) {
        for (int i = 0; i < 48; i += 4) {
            float *lamp = scene.lamps + i;
            const float threshold = .28f + .25f * std::sin(lamp[0]*.71f + lamp[2]*.43f);
            const float u = std::clamp((p.night-threshold)/.38f, 0.f, 1.f);
            lamp[3] *= u*u*(3-2*u);
        }
    }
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
    SDL_GPUTextureSamplerBinding ground[] = {{p.textures[p.groundTexture].gpu, p.repeatSampler},
                                             {p.sunDepth, p.sunSampler},
                                             {p.textures[p.daySky].gpu, p.skySampler},
                                             {p.textures[p.nightSky].gpu, p.skySampler}};
    SDL_BindGPUFragmentSamplers(pass, 0, ground, 4);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
    SDL_PushGPUVertexUniformData(cmd, 0, &vp, sizeof(vp));
    SDL_BindGPUGraphicsPipeline(pass, p.terrain);
    SDL_GPUBufferBinding terrainV{p.terrainVertices, 0}, terrainI{p.terrainIndices, 0};
    SDL_BindGPUVertexBuffers(pass, 0, &terrainV, 1);
    SDL_BindGPUIndexBuffer(pass, &terrainI, SDL_GPU_INDEXELEMENTSIZE_32BIT);
    SDL_BindGPUFragmentSamplers(pass, 0, ground, 4);
    p.selection.draw(pass, p.dispatches.front());
    if (p.visibleCount) {
        SDL_BindGPUGraphicsPipeline(pass, p.shadows);
        SDL_GPUBufferBinding all{p.instances, 0};
        SDL_BindGPUVertexBuffers(pass, 0, &all, 1);
        if (contacts)
            SDL_DrawGPUPrimitives(pass, 6, contacts, 0, 0);
        SDL_BindGPUGraphicsPipeline(pass, p.props);
        SDL_BindGPUVertexStorageBuffers(pass, 0, &p.instances, 1);
        size_t dispatch = 1;
        for (const auto &batch : p.batches) {
            const auto &m = p.meshes[batch.mesh];
            SDL_GPUBufferBinding bindings[] = {{p.vertices, m.voffset},
                                               {p.selection.instanceIndices(), 0}};
            SDL_GPUBufferBinding index{p.indices, m.ioffset};
            SDL_GPUTextureSamplerBinding tex[] = {
                {p.textures[m.texture].gpu, m.texture == p.groundTexture ? p.repeatSampler : p.clampSampler},
                ground[1],
                ground[2],
                ground[3]};
            SDL_BindGPUVertexBuffers(pass, 0, bindings, 2);
            SDL_BindGPUIndexBuffer(pass, &index, SDL_GPU_INDEXELEMENTSIZE_32BIT);
            SDL_BindGPUFragmentSamplers(pass, 0, tex, 4);
            p.selection.draw(pass, p.dispatches[dispatch++]);
        }
    }
    p.drawActors(cmd, pass);
    // Composite the shore over the opaque scene without hiding submerged geometry.
    if (p.waterCount) {
        SDL_BindGPUGraphicsPipeline(pass, p.water);
        SDL_GPUTextureSamplerBinding water[] = {{p.textures[p.slopeTexture].gpu, p.repeatSampler},
                                                ground[1],
                                                ground[2],
                                                ground[3],
                                                {p.textures[p.dayEnvironment].gpu, p.skySampler},
                                                {p.textures[p.nightEnvironment].gpu, p.skySampler},
                                                {p.textures[p.bedTexture].gpu, p.clampSampler}};
        SDL_BindGPUFragmentSamplers(pass, 0, water, 7);
        SDL_GPUBufferBinding waterV{p.waterVertices, 0};
        SDL_BindGPUVertexBuffers(pass, 0, &waterV, 1);
        SDL_DrawGPUPrimitives(pass, p.waterCount, 1, 0, 0);
    }
    if (p.defenseCount) {
        SDL_BindGPUGraphicsPipeline(pass, p.defensePipeline);
        SDL_PushGPUVertexUniformData(cmd, 0, &vp, sizeof(vp));
        SDL_PushGPUFragmentUniformData(cmd, 0, &scene, sizeof(scene));
        SDL_GPUBufferBinding vb{p.defenseBuffer, 0};
        SDL_BindGPUVertexBuffers(pass, 0, &vb, 1);
        SDL_DrawGPUPrimitives(pass, p.defenseCount, 1, 0, 0);
    }
    auto drawVortex = [&](const WorldActor &a, bool portrait) {
        const bool continuous = a.clip == "Tutorial_Idle";
        if (!continuous && a.time >= 2.2f)
            return;
        const float span = portrait ? .96f : .95166f * a.scale;
        const float radius = portrait ? .32f : continuous ? a.scale / 4.08f : 1.f;
        const float width = portrait ? p.guideViewport.w : float(displayWidth);
        const float height = portrait ? p.guideViewport.h : float(displayHeight);
        struct Vortex {
            Matrix matrix;
            float origin[4], tint[4], dimensions[4], pixel[4];
        };
        Vortex u{vp,
                 {a.x, a.y, a.z, a.time},
                 {.479f, .847f, .617f, continuous ? .7f : a.time},
                 {span, -span * .5f, radius, portrait ? 1.f : 0.f},
                 {1.f / width, 1.f / height, portrait ? std::min(1.f, width / 235.f) : 1.f, 0}};
        if (!continuous) {
            V3 tint = a.clip == "Spell_Attack"   ? V3{1, .624f, .191f}
                      : a.clip == "Spell_Shield" ? V3{.258f, .807f, .839f}
                      : a.clip == "Spell_Grow"   ? V3{.392f, .847f, .258f}
                                                 : V3{.784f, .456f, 1};
            u.tint[0] = tint.x;
            u.tint[1] = tint.y;
            u.tint[2] = tint.z;
        }
        SDL_BindGPUGraphicsPipeline(pass, p.vortexPipeline);
        SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
        SDL_DrawGPUPrimitives(pass, (3 * 48 + 96) * 6, 1, 0, 0);
    };
    for (auto i : p.visibleActors)
        if (p.worldActors[i].model == "guardian")
            drawVortex(p.worldActors[i], false);
    // Keep the portrait's orthographic viewport and near depth range for the glow.
    if (p.guideViewport.w > 0 && p.actorAssets.count("guardian") &&
        actorClip(p.actorAssets.at("guardian")->data, "guardian", p.guide.clip)) {
        p.drawActors(cmd, pass, true, float(w) / displayWidth);
        drawVortex(p.guide, true);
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
