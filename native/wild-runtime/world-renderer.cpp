#include "resolution.h"
#include "world-sun.h"
#include <optional>
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "world-renderer.h"
#include "background-job.h"
#include "slot-photo.h"
#include "resources/sdl-root.h"
#include "sky-pipeline.h"
#include "world-camera.h"
#include "prop-pipeline.h"
#include "world-terrain-geometry.h"
#include "world-sector-plan.h"
#include "motion/sample-rows.h"
#include "motion/render-palette.h"
#include "defense-effects.h"
#include "world-effects.h"
#include "world-composition.h"
#include "world-instances.h"
#include "world-meadow.h"
#include "defense-pipeline.h"
#include "actor-assets.h"
#include "actor-catalog.h"
#include "actor-prepare.h"
#include "block-texture-sdl.h"
#include "actor-sample.h"
#include "actor-pipeline.h"
#include "actor-composition.h"
#include "tutorial-guardian-gestures.h"
#include "guide-palette.h"
#include "upload-stager-sdl.h"
#include "world-upload-finish-sdl.h"
#include "world-upload-sources.h"
#include "world-create-plan.h"
#include "world-retirement.h"
#include "shader-library.h"
#include "gpu-options.h"
#include "geometry/selection.h"
#include "geometry/stream.h"
#include "world-geometry-plan.h"
#include "world-visible-plan.h"
#include "world-geometry-pack.h"
#include "world-mesh-pack.h"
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
using wild::sun::V3;
using wild::sun::Matrix;
using wild::sun::unit;
using wild::sun::cross;
using wild::sun::dot;
using wild::sun::sub;
using wild::worldHalfFov;
SDL_GPUShader *createShader(SDL_GPUDevice *gpu, const char *entry, SDL_GPUShaderStage stage,
                       Uint32 uniforms, Uint32 samplers, Uint32 storageBuffers = 0,
                       const char *module = "world") {
    return wild::shaders::create(gpu, module, entry,
                                 stage, uniforms, samplers, storageBuffers);
}
bool readSection(std::istream &file, uint8_t *dst, size_t bytes, const std::atomic_bool *cancelled) {
    while (bytes) {
        if (cancelled && cancelled->load(std::memory_order_relaxed)) return false;
        const size_t count = std::min<size_t>(1024 * 1024, bytes);
        if (!file.read(reinterpret_cast<char *>(dst), std::streamsize(count))) return false;
        dst += count;
        bytes -= count;
    }
    return true;
}
bool readBytes(const std::filesystem::path &path, std::vector<uint8_t> &out, size_t maximum,
               const std::atomic_bool *cancelled) {
    LoadReadScope timing(path);
    auto f = wild::resource::locate(path).stream(true);
    if (!f)
        return false;
    const auto len = f.tellg();
    if (len < 0 || static_cast<uint64_t>(len) > maximum) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Invalid size for %s (%lld, maximum %zu)",
                     path.filename().u8string().c_str(), static_cast<long long>(len), maximum);
        return false;
    }
    f.seekg(0);
    if (cancelled && cancelled->load(std::memory_order_relaxed)) return false;
    out.resize(static_cast<size_t>(len));
    return readSection(f, out.data(), out.size(), cancelled);
}
// A single actor copy can be in flight. The loader owns this slot until
// its future completes, and it can only be reused after the copy fence.
struct UploadSlot {
    SDL_GPUTransferBuffer *buffer = nullptr;
    Uint32 capacity = 0;
    static constexpr Uint32 limit = 64u << 20;
    void release(SDL_GPUDevice *gpu) {
        if (buffer)
            SDL_ReleaseGPUTransferBuffer(gpu, buffer);
        buffer = nullptr;
        capacity = 0;
    }
};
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
    static Uint32 blockPitch(wild::texture::Level level) {
        return Uint32((level.row() + 255) & ~size_t(255));
    }
    Uint32 blocks(const uint8_t *pixels, wild::texture::Level level) {
        const auto offset = (size + 511) & ~uint64_t(511);
        const size_t pitch = blockPitch(level);
        spans.push_back({pixels, level.row(), pitch, level.rows(), size_t(offset)});
        size = offset + pitch * uint64_t(level.rows());
        return Uint32(offset);
    }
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
    SDL_GPUTransferBuffer *stage(SDL_GPUDevice *gpu, UploadSlot *slot = nullptr) const {
        if (!size || size > 512ull * 1024 * 1024) {
            SDL_SetError("Invalid GPU upload size");
            return nullptr;
        }
        SDL_GPUTransferBufferCreateInfo ti{};
        ti.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        ti.size = Uint32(size);
        if (slot && slot->capacity < size) {
            slot->release(gpu);
            constexpr Uint32 step = 8u << 20;
            if (size <= UploadSlot::limit)
                ti.size = (ti.size + step - 1) & ~(step - 1);
        }
        auto *transfer = slot && slot->buffer ? slot->buffer : SDL_CreateGPUTransferBuffer(gpu, &ti);
        // A tight device budget may still accommodate the exact payload.
        if (!transfer && ti.size > size) {
            ti.size = Uint32(size);
            transfer = SDL_CreateGPUTransferBuffer(gpu, &ti);
        }
        if (!transfer)
            return nullptr;
        auto *mapped = static_cast<uint8_t *>(SDL_MapGPUTransferBuffer(gpu, transfer, false));
        if (!mapped) {
            if (!slot || !slot->buffer)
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
        if (slot && !slot->buffer)
            *slot = {transfer, ti.size};
        return transfer;
    }
};
using wild::GroundVertex;
using Instance = wild::render::WorldInstance;
SDL_GPUIndexElementSize indexSize(size_t vertices) {
    return world_pack::narrowIndices(vertices) ? SDL_GPU_INDEXELEMENTSIZE_16BIT : SDL_GPU_INDEXELEMENTSIZE_32BIT;
}
using wild::render::geometry_plan::Sector;
using wild::render::geometry_plan::Mesh;
struct Texture {
    Uint32 w = 0, h = 0, levels = 1;
    std::vector<uint8_t> pixels;
    SDL_GPUTexture *gpu = nullptr;
    bool panorama = false, bc7 = false;
    Uint32 astc = 0;
    bool compressed() const { return bc7 || astc; }
    wild::texture::Level surface() const { return {w, h, astc ? astc : 4}; }
};
using Batch = wild::render::InstanceBatch;
using wild::render::Meadow;
struct ActorGpuImage {
    SDL_GPUTexture *srgb = nullptr, *linear = nullptr;
    Uint32 levels = 1;
};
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
    SDL_GPUFence *uploadFence = nullptr;
#ifdef WILD_VALIDATION_PROFILE_ONLY
    SDL_GPUFence *firstFence = nullptr;
#endif
    Uint64 lastSeen = 0;
    ActorPackage data;
    const ActorPackage &swimAsset() const { return data; }
    wild::acting::WorkerPoses poses;
    SDL_GPUBuffer *vertices = nullptr, *indices = nullptr, *matrices = nullptr;
    std::vector<ActorGpuImage> images;
    int lashSkin = -1, lashLids = -1;
};
ActorGpu::~ActorGpu() {
    if (uploadFence) SDL_ReleaseGPUFence(gpu, uploadFence);
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (firstFence) SDL_ReleaseGPUFence(gpu, firstFence);
#endif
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
using wild::actors::actorClip;
bool finite(float v) { return std::isfinite(v); }

// Appends one validated WGL1 package; the scene owns the resulting arrays.
bool appendWGL(const std::filesystem::path &path, const std::filesystem::path &packs,
               const std::unordered_map<std::string,float> &casters,
               std::vector<wild::geometry::Meshlet> &clusters,
               std::vector<Mesh> &meshes, std::vector<Texture> &textures,
               std::unordered_map<std::string, size_t> &byName, std::vector<uint8_t> &verts,
               std::vector<uint8_t> &inds, const std::atomic_bool *cancelled) {
    // The WGL directory is small. Read each image into its final staging
    // span instead of keeping a second copy of every atlas in the package.
    auto input = wild::resource::locate(path).stream(true);
    const auto fileSize = input.tellg();
    if (fileSize < 24 || fileSize > 256 * 1024 * 1024)
        return SDL_SetError("Invalid WGL package size");
    const auto size = uint64_t(fileSize);
    auto readAt = [&](uint32_t offset, std::vector<uint8_t> &out, size_t start, size_t bytes) {
        LoadReadScope timing(path);
        if (cancelled && cancelled->load(std::memory_order_relaxed)) return false;
        out.resize(start + bytes);
        return input.seekg(offset) && readSection(input, out.data() + start, bytes, cancelled);
    };
    std::vector<uint8_t> data, sourceIndices;
    if (!readAt(0, data, 0, 24))
        return SDL_SetError("No se pudo leer recurso WGL del mundo");
    const auto file = packs / (path.stem().u8string() + ".wvg");
    const auto location = wild::resource::locate(file);
    auto baked = location.stream(true);
    const auto length = baked.tellg();
    if (length <= 0 || length > 256*1024*1024)
        return SDL_SetError("Invalid geometry package for %s", path.filename().u8string().c_str());
    world_pack::Reader reader(baked, uint64_t(length));
    wild::wgl::Directory table;
    if (!table.inspect(data.data(), size) || textures.size() + table.textures > 512)
        return SDL_SetError("Cabecera WGL del mundo inválida");
    if (!readAt(24, data, 24, table.header - 24))
        return SDL_SetError("Truncated WGL directory");
    const auto textureBase = textures.size();
    std::vector<uint8_t> tag;
    for (Uint32 i = 0; i < table.textures; ++i) {
        wild::wgl::ImageSpan image;
        if (!table.image(data.data(), i, image, [&](Uint32 off) {
                return readAt(off, tag, 0, 4) ? tag.data() : nullptr;
            }))
            return SDL_SetError("Invalid WGL image span");
        Texture t;
        t.w = image.w;
        t.h = image.h;
        t.bc7 = image.bc7;
        t.astc = image.astc;
        if (!readAt(image.offset, t.pixels, 0, image.bytes))
            return SDL_SetError("Truncated WGL texture");
        textures.push_back(std::move(t));
    }
    for (Uint32 i = 0; i < table.meshes; ++i) {
        wild::wgl::MeshSpan row;
        if (!table.mesh(data.data(), i, row)) return SDL_SetError("Malla WGL inválida");
        Mesh m;
        m.name = row.name;
        if (byName.count(m.name)) return SDL_SetError("Malla WGL duplicada");
        m.vcount = row.vertices;
        m.icount = row.indices;
        if (verts.size() + uint64_t(m.vcount) * 32 > UINT32_MAX)
            return SDL_SetError("Geometría WGL demasiado grande");
        m.texture = Uint32(textureBase + row.texture);
        m.voffset = Uint32(verts.size());
        m.ioffset = Uint32(inds.size());
        if (!readAt(row.vertexOffset, verts, m.voffset, size_t(m.vcount) * 32) ||
            !readAt(row.indexOffset, sourceIndices, 0, size_t(m.icount) * 4))
            return SDL_SetError("Truncated WGL mesh");
        try {
            const auto caster = casters.find(m.name);
            auto mesh = reader.initial(verts.data() + m.voffset, m.vcount, sourceIndices.data(), m.icount,
                                       caster == casters.end() ? 0.f : caster->second);
            m.source = std::move(mesh.source);
            m.source.path = location.path;
            m.source.region = baked.region();
            m.base = mesh.pages;
            const auto &d = m.source.directory;
            const auto &root = mesh.payload;
            if (clusters.size() + root.records.size() > UINT32_MAX/sizeof(wild::geometry::Meshlet) ||
                inds.size() + root.indexSize() > UINT32_MAX)
                throw std::length_error("Geometry pool overflow");
            m.clusters = {uint32_t(clusters.size()), uint32_t(root.records.size())};
            clusters.insert(clusters.end(), root.records.begin(), root.records.end());
            inds.insert(inds.end(), root.indexData(), root.indexData()+root.indexSize());
            m.reach = wild::render::geometry_plan::meshReach(d.records);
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
    std::vector<uint8_t> indices;
    std::vector<wild::geometry::Meshlet> meshlets;
    std::vector<Sector> sectors;
    Meadow meadow;
    wild::GroundExtent extent;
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
    out.meadow.layout(frame);
    for (const auto &chunk : frame.chunks) {
        if (isCancelled())
            return SDL_SetError("Carga cancelada");
        if (auto error = wild::render::sector_plan::append(chunk, out.extent, unsigned(frame.biome),
                                                           out.terrain, out.water, [](const auto &) {}))
            return SDL_SetError("%s", error);
    }
    const wild::render::TerrainTopology topology;
    constexpr size_t grid = topology.grid;
    std::vector<wild::geometry::Hierarchy> chunks(frame.chunks.size());
    // Each worker writes only its chunk's material attributes and plant beds.
    // Keep the original iteration order when publishing the finished cells.
    std::vector<Meadow> vegetation(chunks.size(), out.meadow);
    std::atomic_size_t next{0};
    auto prepare = [&] {
        while (!isCancelled()) {
            const size_t i = next.fetch_add(1, std::memory_order_relaxed);
            if (i >= chunks.size()) break;
            chunks[i] = wild::render::sector_plan::build(topology, out.terrain.data() + grid * i,
                                                         frame.chunks[i], vegetation[i], isCancelled);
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
    out.sectors.resize(chunks.size());
    for (size_t i = 0; i < chunks.size(); ++i) {
        if (isCancelled()) return SDL_SetError("Carga cancelada");
        wild::render::sector_plan::mergeBeds(out.meadow, vegetation[i]);
        if (!wild::render::sector_plan::publish(std::move(chunks[i]), out.terrain.data() + grid * i,
                                                 i, out.sectors[i], out.meshlets, out.indices))
            return SDL_SetError("Invalid terrain page index");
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
    wild::render::BiomeProps biomeProps;
    std::unique_ptr<PreparedGeometry> geometry;
    uint64_t geometryNanoseconds = 0, readNanoseconds = 0;
    size_t daySky = 0, nightSky = 0, dayEnvironment = 0, nightEnvironment = 0, slopeTexture = 0;
    bool prepare(const WorldFrame &frame, const std::filesystem::path &dir, const std::atomic_bool *cancelled) {
        biome = frame.biome;
        culture = frame.culture;
        water = std::any_of(frame.chunks.begin(), frame.chunks.end(), [](const WorldChunk &c) { return !c.water.empty(); });
        geometry = std::make_unique<PreparedGeometry>();
        // The procedural data depends only on the frame. Overlap its CPU work
        // with package reads without creating GPU objects on a worker thread.
        // The future joins on every exit before the caller can release frame.
        auto terrain = std::async(std::launch::async | std::launch::deferred, [&]() -> std::string {
            const auto start = LoadTrace::Clock::now();
            if (!prepareWorldGeometry(frame, *geometry, cancelled))
                return SDL_GetError();
            geometryNanoseconds = LoadTrace::ns(start, LoadTrace::Clock::now());
            return {};
        });
        const auto readStart = LoadTrace::Clock::now();
        const auto packs = dir / "world" / "geometry";
        std::unordered_map<std::string,float> casters;
        if (!biomeProps.assignChunks(frame.chunks)) return SDL_SetError("Instancia de bioma inválida");
        for (size_t slot = 0; slot < 20; ++slot)
            if (!biomeProps.slot(slot).empty()) casters["prop:" + std::to_string(slot)] = biomeProps.maxScale(slot);
        for (const auto &item : frame.items) {
            auto &scale = casters[item.mesh];
            scale = std::max(scale, item.scale * std::max(1.f, item.scaleX));
        }
        if (!appendWGL(dir / "wild-labs.wgl", packs, casters, clusters, meshes, textures, byName, vertexData, indexData, cancelled) ||
            !appendWGL(dir / "world" / ("biome" + std::to_string(frame.biome) + ".wgl"), packs, casters, clusters, meshes, textures, byName,
                       vertexData, indexData, cancelled) ||
            !appendWGL(dir / "world" / ("village" + std::to_string(frame.culture) + ".wgl"), packs, casters, clusters, meshes, textures,
                       byName, vertexData, indexData, cancelled))
            return false;
        const auto loadTexture = [&](const char *name, size_t &id, Uint32 width, Uint32 height,
                                     bool panorama = false) {
            Texture t;
            t.w = width;
            t.h = height;
            t.panorama = panorama;
#ifdef WILD_ASTC_TEXTURES
            t.astc = 6;
            const size_t bytes = panorama ? t.surface().bytes() : t.surface().chain();
#else
            const size_t bytes = size_t(t.w) * t.h * 4;
#endif
            if (!readBytes(dir / "world" / name, t.pixels, bytes, cancelled) || t.pixels.size() != bytes)
                return SDL_SetError("Invalid world texture: %s (read %zu, expected %zu)", name, t.pixels.size(), bytes);
            id = textures.size();
            textures.push_back(std::move(t));
            return true;
        };
        if (!loadTexture("sky-day.rgba", daySky, 2048, 1024, true) ||
            !loadTexture("sky-night.rgba", nightSky, 2048, 1024, true))
            return false;
        // Even an initially dry camera can reach water in another sector.
        if ((!loadTexture("environment-day.rgba", dayEnvironment, 256, 128) ||
                                   !loadTexture("environment-night.rgba", nightEnvironment, 256, 128) ||
                                   !loadTexture("water-slope.rgba", slopeTexture, 256, 256)))
            return false;
        readNanoseconds = LoadTrace::ns(readStart, LoadTrace::Clock::now());
        const auto failure = terrain.get();
        if (!failure.empty())
            return SDL_SetError("%s", failure.c_str());
        return true;
    }
};

struct CameraGeometry {
    PreparedGeometry ground;
    wild::render::BiomeProps props;
};

struct CameraBuffers {
    SDL_GPUDevice *gpu;
    SDL_GPUBuffer *land = nullptr, *indices = nullptr, *water = nullptr, *clusters = nullptr;
    Uint32 waterCount = 0;
    Texture bed;
    float low = 0, span = 0, bounds[4]{};
    Matrix sun{};
    std::vector<Sector> sectors;
    Meadow meadow;
    DefenseTerrain defense;
    std::array<std::vector<Instance>,20> props;
    size_t fixed = 0;
    std::unique_ptr<wild::geometry::Stream> pages;
    explicit CameraBuffers(SDL_GPUDevice *device) : gpu(device) {}
    ~CameraBuffers() {
        pages.reset();
        for (auto *b : {land, indices, water, clusters})
            if (b) SDL_ReleaseGPUBuffer(gpu,b);
        if (bed.gpu) SDL_ReleaseGPUTexture(gpu,bed.gpu);
    }
};

struct WorldRenderer::Impl {
    wild::render::ActorProjection actorProjection;
    wild::geometry::Selection selection;
    uint64_t geometryLimit = 64ull << 20;
    std::vector<Sector> sectors;
    std::vector<size_t> visibleSectors;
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
        std::vector<uint8_t> terrainIndex;
        std::vector<Instance> sunInstances;
        std::vector<Batch> sunBatches;
        WorldCreatePlan plan;
        bool trace = false;
        uint64_t totalNs = 0, maxNs = 0, calls = 0;
        AsyncCreate(std::vector<uint8_t> vertices, std::vector<uint8_t> indices,
                    std::vector<GroundVertex> terrain, std::vector<uint8_t> terrainIndices,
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
    wild::render::EffectMesh effectMesh;
    SDL_GPUBuffer *defenseBuffer = nullptr;
    SDL_GPUTransferBuffer *defenseTransfer = nullptr;
    SDL_GPUGraphicsPipeline *defensePipeline = nullptr;
    SDL_GPUGraphicsPipeline *vortexPipeline = nullptr;
    Uint32 defenseCapacity = 0, defenseCount = 0;
    bool defenseInit();
    bool defensePrepare(SDL_GPUCommandBuffer *, const WorldCamera &);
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
    SDL_GPUGraphicsPipeline *resetSun = nullptr;
    SDL_GPUGraphicsPipeline *spatial = nullptr;
    bool useSpatial = false;
    SDL_GPUGraphicsPipeline *sky = nullptr, *terrain = nullptr, *props = nullptr, *cropProps = nullptr, *water = nullptr,
                            *sunPipeline = nullptr, *shadows = nullptr, *screen = nullptr;
    std::vector<Mesh> meshes;
    std::unique_ptr<wild::geometry::Stream> stream = std::make_unique<wild::geometry::Stream>();
    std::unique_ptr<CameraBuffers> homeTerrain, retiringTerrain, returningTerrain;
    Uint32 staticClusters = 0;
    void swapTerrain(CameraBuffers &);
    uint64_t activeBudget() const {
        if (!homeTerrain) return geometryLimit;
        const auto &pinned = homeTerrain->pages->statistics();
        const auto used = pinned.fixedBytes + pinned.detailBytes + pinned.reservedBytes;
        return geometryLimit > used ? geometryLimit-used : 0;
    }
    std::vector<Texture> textures;
    std::unordered_map<std::string, size_t> byName;
    std::vector<std::vector<Instance>> groups;
    size_t fixedCount = 0;
    wild::geometry::ShadowRegion pendingSun{};
    std::vector<WorldItem> worldItems;
    std::vector<WorldActor> worldActors;
    wild::render::CastSource castSource;
    SDL_GPUBuffer *liveBones = nullptr;
    SDL_GPUTransferBuffer *liveBonesTransfer = nullptr;
    Uint32 liveBonesCapacity = 0;
    std::vector<Uint32> liveBonesOffsets;
    bool prepareLiveBones(SDL_GPUCommandBuffer *, const wild::motion::PaletteBatch *);
    std::vector<size_t> visibleActors;
    std::vector<wild::render::PreparedActor> actorSamples;
    WorldActor guide{"tutorial-guide", "guardian", "Tutorial_Idle", 0,0,0,0,0,1,0,{}};
    SDL_GPUViewport guideViewport{};
    wild::GuideMenuPose menuPose;
    bool portraitReady = false;
    std::optional<WorldRenderer::GuideFlight> flight;
    std::vector<float> pointingPalette;
    std::optional<GuardianGestureSample> speech;
#ifdef WILD_GUARDIAN_FACE_BANK
    std::optional<GuardianFaceFrame> facialSample;
    SDL_GPUGraphicsPipeline *speaking[2]{};
#endif
    Uint32 portraitOffset = 0;
    std::vector<Instance> visibleInstances;
    std::array<std::unique_ptr<ActorGpu>, wild::render::ActorDemand::capacity> actorAssets{};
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
    wild::render::GroupedInstances pendingObjects;
    bool prepareObjects(const std::vector<WorldItem> &, float *);
    bool setItems(const std::vector<WorldItem> &);
    bool ensureInstanceCapacity(Uint32);
    void prepareSun(bool initial);
    void drawSun(SDL_GPURenderPass *, const std::vector<Batch> &);
    bool updateSun(SDL_GPUCommandBuffer *);
    BackgroundJob<void> *uploads = nullptr, *geometryUploads = nullptr;
    std::future<void> loading;
#ifdef WILD_VALIDATION_PROFILE_ONLY
    // One worker at a time; the main thread reads only after future::get().
    struct ActorTrace {
        bool enabled = false;
        bool split = false, firstReady = false;
        unsigned pendingPolls = 0;
        Uint64 begin = 0, pipelineEnd = 0, readBegin = 0, readEnd = 0;
        Uint64 extraBegin = 0, extraEnd = 0, submitBegin = 0, submitEnd = 0;
        Uint64 readyObserved = 0, workerEnd = 0;
        Uint64 firstBegin = 0, firstEnd = 0, firstObserved = 0;
    } actorTrace;
    bool actorSplitUsed = false;
#endif
    std::atomic<bool> cancelled{false};
    std::unique_ptr<ActorGpu> staged;
    UploadSlot actorUpload;
    Uint64 uploadExpires = 0;
    std::string loadingModel, loadError;
    wild::render::ActorDemand::RetryTimes retryAt{};
    std::vector<wild::render::ThreatMarker> threatMarkers;
    size_t pending = 0;
    bool unavailable = false;
    void streamActors(const wild::render::ActorDemand &);
    bool loadActor(const std::string &, std::string &);
    bool actorPipelines();
    bool drawActors(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, bool portrait=false);
    void clearScene();
    void destroy();
};

bool WorldRenderer::Impl::recordWorldFinal(SDL_GPUCommandBuffer *cmd, const std::vector<Batch> &sunBatches) {
    for (const auto &t : textures)
        if (!t.compressed() && t.levels > 1)
            wild::texture::generateMipmaps2D(gpu, cmd, t.gpu, {t.w, t.h});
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
    drawSun(sunPass, sunBatches);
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
        info.width = info.height = wild::render::shadowResolution;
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
        if (t.panorama && t.astc) info.format = wild::texture::blockFormat(t.astc, true);
        if (!t.panorama) {
            if (t.compressed())
                info.format = wild::texture::blockFormat(t.astc);
            else
                info.usage |= SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
            t.levels = wild::texture::Level{t.w, t.h}.levels();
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
            addWorldTexture(payloads, std::move(t.pixels), t.w, t.h, t.gpu, t.compressed(), t.surface().block, t.panorama);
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
    effectMesh.invalidate();
    const char *base = wild::resource::basePath();
    if (!base)
        return false;
    const auto dir = std::filesystem::u8path(base);
    // A changed prop set can require different caster pages as well as new instances.
    if (!assets || !assets->biomeProps.matches(frame.chunks)) {
        assets.reset();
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
    staticClusters = Uint32(clusterData.size());
    const auto &land = assets->geometry->meshlets;
    sectors = std::move(assets->geometry->sectors);
    for (auto &tile : sectors) tile.clusters.first += Uint32(clusterData.size());
    clusterData.insert(clusterData.end(), land.begin(), land.end());
    auto waterData = std::move(assets->geometry->water);
    meadow = std::move(assets->geometry->meadow);
    std::copy_n(assets->geometry->extent.bounds, 4, bounds);
    sunVP = assets->geometry->extent.sunProjection();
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
    bedTexture = textures.size();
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
    if (!meadow.bind(byName, meshes))
        return SDL_SetError("Missing village vegetation");
    groups.resize(meshes.size());
    for (size_t slot = 0; slot < 20; ++slot) {
        const auto &instances = assets->biomeProps.slot(slot);
        if (instances.empty()) continue;
        auto m = byName.find("prop:" + std::to_string(slot));
        if (m == byName.end()) return SDL_SetError("Falta malla del bioma");
        auto &target = groups[m->second];
        target.insert(target.end(), instances.begin(), instances.end());
    }
    fixedCount = 0;
    for (size_t i = 0; i < groups.size(); ++i) {
        meshes[i].fixed = groups[i].size();
        fixedCount += groups[i].size();
    }
    worldItems = frame.items;
    if (!prepareObjects(frame.items, lamps)) return false;
    pendingObjects.publish(groups, meshes);
    uint64_t totalInstances = 0;
    for (const auto &g : groups)
        totalInstances += g.size();
    if (totalInstances > 200000)
        return SDL_SetError("Demasiadas instancias de mundo");
    instanceCapacity = Uint32(std::max<uint64_t>(1, totalInstances));
    std::vector<Instance> sunInstances;
    sunInstances.reserve(size_t(totalInstances));
    std::vector<Batch> sunBatches;
    wild::render::geometry_plan::casters(meshes, groups, wild::render::ShadowPass(wild::render::fullShadow),
                                         sunInstances, sunBatches);
    waterCount = Uint32(waterData.size());
    biome = frame.biome;
    night = frame.night;
    // Scene GPU upload follows below; all geometry stays owned until close().
    const uint64_t groundBytes = uint64_t(terrainData.size()) * sizeof(GroundVertex),
                   groundIndexBytes = terrainIndex.size();
    const uint64_t waterBytes = uint64_t(waterData.size()) * sizeof(GroundVertex);
    const uint64_t clusterBytes = clusterData.size() * sizeof(wild::geometry::Meshlet);
    uint64_t total = vertexData.size() + indexData.size() + groundBytes + groundIndexBytes + waterBytes + clusterBytes +
                     sunInstances.size() * sizeof(Instance);
    const bool bc7 = wild::gpu::supportsSampler(gpu, SDL_GPU_TEXTUREFORMAT_BC7_RGBA_UNORM);
    for (auto &t : textures) {
#ifdef WILD_ASTC_TEXTURES
        if (t.astc && !wild::texture::canSampleAstc(gpu, t.astc, t.panorama)) {
            if (total + size_t(t.w) * t.h * 4 > 512ull * 1024 * 1024)
                return SDL_SetError("World texture expansion exceeds upload limit");
            t.pixels = wild::texture::expandAstc(t.pixels.data(), t.surface());
            t.astc = 0;
        }
#endif
        if (t.bc7 && !wild::texture::Level{t.w, t.h}.supportsBlocks(bc7)) {
            if (total + size_t(t.w) * t.h * 4 > 512ull * 1024 * 1024)
                return SDL_SetError("World texture expansion exceeds upload limit");
            t.pixels = wild::texture::expand(t.pixels.data(), {t.w, t.h});
            t.bc7 = false;
        }
        total += t.pixels.size();
    }
    if (!total || total > 512ull * 1024 * 1024 || groundBytes > UINT32_MAX || groundIndexBytes > UINT32_MAX ||
        waterBytes > UINT32_MAX)
        return SDL_SetError("Recursos del mundo demasiado grandes");
    try {
        stream->open(gpu, meshes, sectors, vertexData.size() + indexData.size() + groundBytes + groundIndexBytes +
                    waterBytes + clusterBytes, geometryUploads);
        prepareSun(true);
    } catch (const std::exception &e) {
        return SDL_SetError("Geometry streaming unavailable: %s", e.what());
    }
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
    for (const auto &t : textures) {
        if (!t.compressed()) {
            textureOffsets.push_back(upload.rgba(t.pixels.data(), t.pixels.size(), t.w, t.h));
            continue;
        }
        auto *data = t.pixels.data();
        for (wild::texture::Level level = t.surface();; level = level.next()) {
            textureOffsets.push_back(upload.blocks(data, level));
            if (t.panorama || level.last()) break;
            data += level.bytes();
        }
    }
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
    const bool physicalBlocks = wild::texture::physicalBlockExtent(gpu);
    size_t cursor = 0;
    for (const auto &t : textures) {
        wild::texture::Level level = t.surface();
        for (Uint32 mip = 0; mip < (t.compressed() ? t.levels : 1u); ++mip, level = level.next()) {
            SDL_GPUTextureTransferInfo src{};
            src.transfer_buffer = transfer;
            src.offset = textureOffsets[cursor++];
            src.pixels_per_row = t.compressed() ? UploadLayout::blockPitch(level) / 16 * level.block : UploadLayout::rowPixels(level.width);
            src.rows_per_layer = t.compressed() ? level.rows() * level.block : level.height;
            SDL_GPUTextureRegion dst{};
            dst.texture = t.gpu;
            dst.mip_level = mip;
            dst.w = wild::texture::copyExtent(level.width, t.bc7 && physicalBlocks);
            dst.h = wild::texture::copyExtent(level.height, t.bc7 && physicalBlocks);
            dst.d = 1;
            SDL_UploadToGPUTexture(copy, &src, &dst, false);
        }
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
    if (!selection.init(gpu, wild::shaders::format, code, size, "selectCS"))
        return false;
    SDL_GPUShader *fullVS = createShader(gpu, "screenVS", SDL_GPU_SHADERSTAGE_VERTEX, 0, 0),
                  *skyPS = createShader(gpu, "skyPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 4),
                  *terrainVS = createShader(gpu, "terrainVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *terrainPS = createShader(gpu, "terrainPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 4),
                  *propVS = createShader(gpu, "propVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *sceneryVS = createShader(gpu, "virtualSceneryVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0, 1),
                  *virtualVS = createShader(gpu, "virtualPropVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0, 1),
                  *propPS = createShader(gpu, "propPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 4),
                  *cropPS = createShader(gpu, "cropPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 4),
                  *waterPS = createShader(gpu, "waterPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 7),
                  *sunPS = createShader(gpu, "sunPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1),
                  *resetPS = createShader(gpu, "resetSunPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0),
                  *shadowVS = createShader(gpu, "shadowVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0),
                  *shadowPS = createShader(gpu, "shadowPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0),
                  *screenPS = createShader(gpu, "screenPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 1);
    if (fullVS && skyPS && terrainVS && terrainPS && propVS && sceneryVS && virtualVS && propPS && cropPS &&
        waterPS && sunPS && shadowVS &&
        shadowPS && screenPS && resetPS) {
        auto backdrop = wild::sky::description(format);
        backdrop.info.vertex_shader = fullVS;
        backdrop.info.fragment_shader = skyPS;
        sky = wild::gpu::createPipeline(gpu, &backdrop.info);
        auto surface = wild::terrain::description(format);
        auto &out = surface.color;
        auto &p = surface.info;
        p.rasterizer_state.enable_depth_clip = false; // Preserve terrain and object state.
        p.vertex_shader = terrainVS;
        p.fragment_shader = terrainPS;
        terrain = wild::gpu::createPipeline(gpu, &p);
        wild::terrain::water(surface);
        p.fragment_shader = waterPS;
        water = wild::gpu::createPipeline(gpu, &p);
        static_assert(sizeof(Instance) == 32);
        wild::terrain::contacts(surface);
        p.vertex_shader = shadowVS;
        p.fragment_shader = shadowPS;
        shadows = wild::gpu::createPipeline(gpu, &p);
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
        auto objects = wild::props::description(format);
        objects.info.rasterizer_state.enable_depth_clip = false;
        objects.info.vertex_shader = sceneryVS;
        objects.info.fragment_shader = propPS;
        props = wild::gpu::createPipeline(gpu, &objects.info);
        objects.info.vertex_shader = virtualVS;
        objects.info.fragment_shader = cropPS;
        cropProps = wild::gpu::createPipeline(gpu, &objects.info);
        p.depth_stencil_state.enable_depth_write = true;
        out.blend_state = {};
        p.vertex_shader = propVS;
        p.vertex_input_state = {pv, 2, pa, 5};
        p.fragment_shader = sunPS;
        p.target_info.num_color_targets = 0;
        p.target_info.color_target_descriptions = nullptr;
        sunPipeline = wild::gpu::createPipeline(gpu, &p);
        p.vertex_shader = fullVS;
        p.vertex_input_state = {};
        p.fragment_shader = resetPS;
        p.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_ALWAYS;
        resetSun = wild::gpu::createPipeline(gpu, &p);
        p.target_info.num_color_targets = 1;
        p.target_info.color_target_descriptions = &out;
        p.vertex_shader = fullVS;
        p.fragment_shader = screenPS;
        p.vertex_input_state = {};
        p.depth_stencil_state = {};
        wild::gpu::presentationTarget(gpu, p);
        screen = wild::gpu::createPipeline(gpu, &p);
        if (auto *filter = createShader(gpu, "spatialPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 1, 1)) {
            p.fragment_shader = filter;
            spatial = wild::gpu::createPipeline(gpu, &p);
            SDL_ReleaseGPUShader(gpu, filter);
        }
        if (!spatial)
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "World upsampling unavailable, keeping native resolution");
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
    if (sceneryVS)
        SDL_ReleaseGPUShader(gpu, sceneryVS);
    if (virtualVS)
        SDL_ReleaseGPUShader(gpu, virtualVS);
    if (cropPS)
        SDL_ReleaseGPUShader(gpu, cropPS);
    if (propPS)
        SDL_ReleaseGPUShader(gpu, propPS);
    if (waterPS)
        SDL_ReleaseGPUShader(gpu, waterPS);
    if (sunPS)
        SDL_ReleaseGPUShader(gpu, sunPS);
    if (resetPS)
        SDL_ReleaseGPUShader(gpu, resetPS);
    if (shadowVS)
        SDL_ReleaseGPUShader(gpu, shadowVS);
    if (shadowPS)
        SDL_ReleaseGPUShader(gpu, shadowPS);
    if (screenPS)
        SDL_ReleaseGPUShader(gpu, screenPS);
    if (!(sky && terrain && props && cropProps && water && sunPipeline && resetSun && shadows && screen))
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
    effectMesh = {};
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
    retiringTerrain.reset();
    returningTerrain.reset();
    homeTerrain.reset();
    stream->clear();
    sectors.clear();
    visibleSectors.clear();
    meshes.clear();
    byName.clear();
    groups.clear();
    pendingObjects = {};
    fixedCount = 0;
    pendingSun = {};
    worldItems.clear();
    meadow = Meadow{};
    worldActors.clear();
    castSource = {};
    if (liveBones)
        SDL_ReleaseGPUBuffer(gpu, liveBones);
    if (liveBonesTransfer)
        SDL_ReleaseGPUTransferBuffer(gpu, liveBonesTransfer);
    liveBones = nullptr;
    liveBonesTransfer = nullptr;
    liveBonesCapacity = 0;
    liveBonesOffsets.clear();
    visibleActors.clear();
    std::vector<wild::render::PreparedActor>().swap(actorSamples);
    guideViewport = {};
    portraitReady = false;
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
    actorUpload.release(gpu);
    retryAt.fill(0);
    threatMarkers.clear();
    unavailable = false;
    pending = 0;
    for (auto &asset : actorAssets) asset.reset();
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
    if (cropProps)
        SDL_ReleaseGPUGraphicsPipeline(gpu, cropProps);
    if (water)
        SDL_ReleaseGPUGraphicsPipeline(gpu, water);
    if (shadows)
        SDL_ReleaseGPUGraphicsPipeline(gpu, shadows);
    if (spatial)
        SDL_ReleaseGPUGraphicsPipeline(gpu, spatial);
    if (screen)
        SDL_ReleaseGPUGraphicsPipeline(gpu, screen);
    if (sunPipeline)
        SDL_ReleaseGPUGraphicsPipeline(gpu, sunPipeline);
    if (resetSun)
        SDL_ReleaseGPUGraphicsPipeline(gpu, resetSun);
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
void WorldRenderer::trimGeometry() {
    if (!impl) return;
    impl->stream->trim();
    if (impl->homeTerrain) impl->homeTerrain->pages->trim();
    // Update before the next sun pass, which precedes frame page requests.
    impl->sunDirty = true;
    impl->uploadExpires = 0;
    if (!impl->loading.valid())
        impl->actorUpload.release(impl->gpu);
}
void WorldRenderer::geometryBudget(uint64_t bytes) {
    if (impl) impl->geometryLimit = bytes;
}
wild::geometry::StreamStats WorldRenderer::geometryStats() const {
    if (!impl) return {};
    auto result = impl->stream->statistics();
    if (impl->homeTerrain) {
        const auto &other = impl->homeTerrain->pages->statistics();
        result.fixedBytes += other.fixedBytes;
        result.detailBytes += other.detailBytes;
        result.reservedBytes += other.reservedBytes;
    }
    result.pending |= impl->sunDirty;
    return result;
}
WorldRenderer::~WorldRenderer() { release(); }
bool WorldRenderer::init(SDL_GPUDevice *gpu, SDL_GPUTextureFormat format, BackgroundJob<void> *uploads,
                         BackgroundJob<void> *geometryUploads) {
    if (impl)
        return true;
    if (!gpu) {
        error = "Dispositivo gráfico no disponible";
        return false;
    }
    if (uploads && uploads == geometryUploads) {
        error = "Geometry streaming requires a dedicated thread";
        return false;
    }
    auto p = std::make_unique<Impl>();
    p->uploads = uploads;
    p->geometryUploads = geometryUploads;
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
void WorldRenderer::cameraBounds(const WorldPreparedAssets &assets, wild::CameraObstacles &out) {
    out = {};
    for (const auto &mesh : assets.meshes)
        if (mesh.vcount && mesh.voffset <= assets.vertexData.size() &&
            mesh.vcount <= (assets.vertexData.size() - mesh.voffset) / 32)
            out.add(mesh.name, assets.vertexData.data() + mesh.voffset, mesh.vcount, 32, assets.biome);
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
        std::fprintf(stderr, "WG_LOAD_PREFETCH read_decode_cpu_ms=%.3f geometry_cpu_ms=%.3f elapsed_ms=%.3f\n",
                     assets->readNanoseconds / 1e6, assets->geometryNanoseconds / 1e6,
                     LoadTrace::ns(start, LoadTrace::Clock::now()) / 1e6);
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
    if (items.size() > WorldEffect::limit) {
        static bool warned = false;
        if (!warned) {
            std::fprintf(stderr, "Aviso: máximo %zu efectos simultáneos.\n", WorldEffect::limit);
            warned = true;
        }
    }
    impl->effectMesh.publish(items);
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
    auto description = wild::defense::description(format);
    auto &p = description.info;
    p.vertex_shader = vs;
    p.fragment_shader = ps;
    defensePipeline = wild::gpu::createPipeline(gpu, &p);
    SDL_ReleaseGPUShader(gpu, vs);
    SDL_ReleaseGPUShader(gpu, ps);
    if (!defensePipeline)
        return false;
    vs = createShader(gpu, "vortexVS", SDL_GPU_SHADERSTAGE_VERTEX, 1, 0, 0, "vortex");
    ps = createShader(gpu, "vortexPS", SDL_GPU_SHADERSTAGE_FRAGMENT, 0, 0, 0, "vortex");
    if (vs && ps) {
        p.vertex_shader = vs;
        p.fragment_shader = ps;
        description.vortex();
        vortexPipeline = wild::gpu::createPipeline(gpu, &p);
    }
    if (vs)
        SDL_ReleaseGPUShader(gpu, vs);
    if (ps)
        SDL_ReleaseGPUShader(gpu, ps);
    return vortexPipeline != nullptr;
}
bool WorldRenderer::Impl::defensePrepare(SDL_GPUCommandBuffer *cmd, const WorldCamera &camera) {
    const float horizontal=camera.distance*std::cos(camera.pitch);
    castSource.faceRitual(worldActors,camera.x+horizontal*std::sin(camera.yaw),
                         camera.z+horizontal*std::cos(camera.yaw));
    const auto *guardian = castSource.get(worldActors);
    effectMesh.prepare(defenseTerrain, threatMarkers, guardian,
        guardian ? &actorAssets[wild::actors::guardianId]->data : nullptr, camera,width,height);
    // A recorded SDL copy may still be cancelled with its command buffer.
    const auto &verts = effectMesh.vertices();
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
bool WorldRenderer::Impl::prepareObjects(const std::vector<WorldItem> &items, float *lights) {
    pendingObjects.reset(meshes.size());
    const char *missing = nullptr;
    if (wild::render::prepareItems(items, lights, [&](const std::string &name, const Instance &instance) {
            auto found = byName.find(name);
            if (found == byName.end()) {
                missing = name.c_str();
                return false;
            }
            return pendingObjects.add(found->second, instance);
        })) return true;
    return missing ? SDL_SetError("Falta malla de mundo %s", missing) : SDL_SetError("Objeto de mundo inválido");
}
bool WorldRenderer::Impl::setItems(const std::vector<WorldItem> &items) {
    const auto change = wild::render::placementChange(worldItems, items);
    if (change == wild::render::PlacementChange::none)
        return true;
    if (fixedCount > 200000 || items.size() > 200000 - fixedCount)
        return SDL_SetError("Demasiadas instancias de mundo");
    float nextLamps[48]{};
    if (!prepareObjects(items, nextLamps) || !ensureInstanceCapacity(Uint32(fixedCount + items.size())))
        return false;
    // Change only the mutable suffix after all validation has succeeded.
    pendingObjects.publish(groups, meshes);
    worldItems = items;
    std::copy_n(nextLamps, 48, lamps);
    sunDirty |= change == wild::render::PlacementChange::structures;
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
    auto opaque = wild::actors::description(format, false);
    auto blend = wild::actors::description(format, true);
    for (auto *state : {&opaque.info, &blend.info}) {
        state->vertex_shader = vs;
        state->fragment_shader = ps;
        state->rasterizer_state.enable_depth_clip = false; // Preserve desktop depth clamping.
    }
    actorOpaque = wild::gpu::createPipeline(gpu, &opaque.info);
    actorBlend = wild::gpu::createPipeline(gpu, &blend.info);
#ifdef WILD_GUARDIAN_FACE_BANK
    if (actorOpaque && actorBlend) {
        auto *faceVS = createShader(gpu, "speakingVS", SDL_GPU_SHADERSTAGE_VERTEX, 3, 0, 2);
        if (faceVS) {
            opaque.info.vertex_shader = blend.info.vertex_shader = faceVS;
            speaking[1] = wild::gpu::createPipeline(gpu, &blend.info);
            speaking[0] = wild::gpu::createPipeline(gpu, &opaque.info);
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
    const char *base = wild::resource::basePath();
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
            // A tutorial asset may be a bounded region of an installed APK.
            std::vector<uint8_t> gestures, tracks;
            if (!readBytes(dir / "gestures.json", gestures, 1024u * 1024u, &cancelled) ||
                !readBytes(dir / "guardian-tracks.json", tracks, 4u * 1024u * 1024u, &cancelled)) {
                if (cancelled) return false;
                throw std::runtime_error("Cannot read Guardian speech assets");
            }
            asset->voiceRig.reset(new VoiceRig{
                GuardianGestureBank::loadMemory(gestures.data(), gestures.size()),
                GuardianVoicePose::loadMemory(tracks.data(), tracks.size(), &data.clips.front().bones)});
            SDL_LogDebug(SDL_LOG_CATEGORY_APPLICATION, "Guardian voice poses ready gestures=%zu tracks=%zu",
                         gestures.size(), tracks.size());
        } catch (const std::exception &e) {
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Guardian voice poses unavailable: %s", e.what());
        }
    }
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.extraEnd = SDL_GetTicksNS();
#endif
    wild::actors::Preparation prepared;
    prepared.prepare(model, data, source);
    asset->poses = prepared.poses;
    asset->lashSkin = prepared.lashSkin;
    asset->lashLids = prepared.lashLids;
    const auto &color = prepared.color, &normal = prepared.normal;
    // Resolve capabilities on the loader lane. Only a device without a required
    // sampling format needs CPU expansion and GPU mip generation.
    auto supports = [&](SDL_GPUTextureFormat f) {
        return wild::gpu::supportsSampler(gpu, f);
    };
    const bool linearBC = supports(SDL_GPU_TEXTUREFORMAT_BC7_RGBA_UNORM);
    const bool colorBC = supports(SDL_GPU_TEXTUREFORMAT_BC7_RGBA_UNORM_SRGB);
    std::vector<std::vector<uint8_t>> expanded;
    uint64_t total = source.vertices.bytes + source.indices.bytes + source.matrices.bytes;
    for (size_t i = 0; i < source.images.size(); ++i) {
        auto &img = source.images[i];
        const bool compatible = img.astc ?
            ((!color[i] || wild::texture::canSampleAstc(gpu, img.astc, true)) &&
             (!normal[i] || wild::texture::canSampleAstc(gpu, img.astc, false))) :
            ((!color[i] || colorBC) && (!normal[i] || linearBC));
        if (img.needsExpansion(compatible)) {
            if (total + uint64_t(img.width) * img.height * 4 > 512ull * 1024 * 1024) {
                message = "Actores demasiado grandes";
                return false;
            }
            img = img.expanded(expanded.emplace_back());
        }
        total += img.size();
    }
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
        dst.levels = img.mipLevels();
        SDL_GPUTextureCreateInfo t{};
        t.type = SDL_GPU_TEXTURETYPE_2D;
        t.width = img.width;
        t.height = img.height;
        t.layer_count_or_depth = 1;
        t.num_levels = dst.levels;
        t.sample_count = SDL_GPU_SAMPLECOUNT_1;
        t.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER;
        if (!img.compressed()) t.usage |= SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
        if (color[i]) {
            t.format = img.compressed() ? wild::texture::blockFormat(img.astc, true) : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM_SRGB;
            dst.srgb = SDL_CreateGPUTexture(gpu, &t);
            if (!dst.srgb)
                return fail();
        }
        if (normal[i]) {
            t.format = img.compressed() ? wild::texture::blockFormat(img.astc) : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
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
    for (const auto &img : source.images) {
        if (!img.compressed()) {
            imageOffsets.push_back(upload.rgba(img.pixels, img.size(), img.width, img.height));
            continue;
        }
        const uint8_t *data = img.pixels;
        for (wild::texture::Level level = img.surface();; level = level.next()) {
            imageOffsets.push_back(upload.blocks(data, level));
            data += level.bytes();
            if (level.last()) break;
        }
    }
    auto *transfer = upload.stage(gpu, &actorUpload);
    if (!transfer)
        return fail();
#ifdef WILD_GUARDIAN_FACE_BANK
    // The staging allocation now owns the deltas. Keep only the cue and offset tables.
    if (asset->face)
        std::vector<uint8_t>().swap(asset->face->bytes);
#endif
    SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(gpu);
    if (!cmd)
        return fail();
    SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
    if (!copy) {
        SDL_CancelGPUCommandBuffer(cmd);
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
    if (actorTrace.split) {
        SDL_EndGPUCopyPass(copy);
        actorTrace.firstBegin = SDL_GetTicksNS();
        asset->firstFence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
        actorTrace.firstEnd = SDL_GetTicksNS();
        if (!asset->firstFence)
            return fail();
        cmd = SDL_AcquireGPUCommandBuffer(gpu);
        if (!cmd)
            return fail();
        copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) {
            SDL_CancelGPUCommandBuffer(cmd);
            return fail();
        }
    }
#endif
    const bool physicalBlocks = wild::texture::physicalBlockExtent(gpu);
    size_t cursor = 0;
    for (size_t i = 0; i < source.images.size(); ++i) {
        const auto &img = source.images[i];
        const auto &gpuImage = asset->images[i];
        wild::texture::Level level = img.surface();
        for (Uint32 mip = 0; mip < (img.compressed() ? gpuImage.levels : 1u); ++mip, level = level.next()) {
            SDL_GPUTextureTransferInfo src{};
            src.transfer_buffer = transfer;
            src.offset = imageOffsets[cursor++];
            src.pixels_per_row = img.compressed() ? UploadLayout::blockPitch(level) / 16 * level.block : UploadLayout::rowPixels(level.width);
            src.rows_per_layer = img.compressed() ? level.rows() * level.block : level.height;
            for (SDL_GPUTexture *tex : {gpuImage.srgb, gpuImage.linear})
                if (tex) {
                    SDL_GPUTextureRegion dst{};
                    dst.texture = tex;
                    dst.mip_level = mip;
                    dst.w = wild::texture::copyExtent(level.width, img.bc7 && physicalBlocks);
                    dst.h = wild::texture::copyExtent(level.height, img.bc7 && physicalBlocks);
                    dst.d = 1;
                    SDL_UploadToGPUTexture(copy, &src, &dst, false);
                }
        }
    }
    SDL_EndGPUCopyPass(copy);
    for (size_t i = 0; i < asset->images.size(); ++i)
        if (const auto &img = asset->images[i]; img.levels > 1 && !source.images[i].compressed()) {
            if (img.srgb)
                wild::texture::generateMipmaps2D(gpu, cmd, img.srgb, source.images[i].surface());
            if (img.linear)
                wild::texture::generateMipmaps2D(gpu, cmd, img.linear, source.images[i].surface());
        }
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.submitBegin = SDL_GetTicksNS();
#endif
    asset->uploadFence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
#ifdef WILD_VALIDATION_PROFILE_ONLY
    if (actorTrace.enabled) actorTrace.submitEnd = SDL_GetTicksNS();
#endif
    if (!asset->uploadFence)
        return fail();
    source.file.reset();
    // Blocking here can hold the device submission lock across GPU work.
    // Keep ownership with the staged model until a later update observes it.
    staged = std::move(asset);
    return true;
}
// The worker owns its buffers and command list. Only the main thread touches
// the scene, the actor cache and the current presentation. Demand is rebuilt
// from this frame, so a burst never queues obsolete poses or extra file reads.
void WorldRenderer::Impl::streamActors(const wild::render::ActorDemand &demand) {
    const auto now = SDL_GetTicks();
    // The future synchronizes access to staged and the transfer slot.
    const bool finished = loading.valid() && loading.wait_for(std::chrono::seconds(0)) == std::future_status::ready;
    const bool showGuide = guideViewport.w > 0 || flight;
    const int completed = finished ? wild::actors::actorIndex(loadingModel) : -1;
    const bool wanted = demand.wants(completed, showGuide);
    const bool copying = finished && staged && !SDL_QueryGPUFence(gpu, staged->uploadFence);
#ifdef WILD_VALIDATION_PROFILE_ONLY
    // Report once even if the fence is never observed. This is diagnostic
    // only: no number of polls authorizes publication.
    if (copying && wanted && actorTrace.enabled && ++actorTrace.pendingPolls == 64)
        std::fprintf(stderr, "WG_ACTOR_PENDING model=%s polls=%u submit_end_ns=%llu observed_ns=%llu\n",
                     loadingModel.c_str(), actorTrace.pendingPolls,
                     static_cast<unsigned long long>(actorTrace.submitEnd),
                     static_cast<unsigned long long>(SDL_GetTicksNS()));
#endif
    if (finished && (!copying || !wanted)) {
        try {
            loading.get();
        } catch (const std::exception &e) {
            loadError = e.what();
            staged.reset();
        }
        // An obsolete upload must not block a replacement indefinitely.
        // SDL defers destruction. Never remap its still-in-flight transfer.
        if (copying)
            staged.reset();
        if (staged) {
            SDL_ReleaseGPUFence(gpu, staged->uploadFence);
            staged->uploadFence = nullptr;
#ifdef WILD_VALIDATION_PROFILE_ONLY
            if (actorTrace.enabled) actorTrace.readyObserved = SDL_GetTicksNS();
            if (staged->firstFence) {
                actorTrace.firstReady = SDL_QueryGPUFence(gpu, staged->firstFence);
                actorTrace.firstObserved = SDL_GetTicksNS();
                SDL_ReleaseGPUFence(gpu, staged->firstFence);
                staged->firstFence = nullptr;
                if (!actorTrace.firstReady) {
                    loadError = "La subida inicial no se confirmó tras la parte final";
                    staged.reset();
                }
            }
#endif
        }
        if (!staged || actorUpload.capacity > UploadSlot::limit)
            actorUpload.release(gpu);
#ifdef WILD_VALIDATION_PROFILE_ONLY
        bool published = false;
#endif
        if (staged && wanted) {
            actorAssets[completed] = std::move(staged);
            if (completed == wild::actors::guardianId) effectMesh.invalidate();
#ifdef WILD_VALIDATION_PROFILE_ONLY
            published = true;
#endif
        }
        else if (wanted) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Actor %s: %s", loadingModel.c_str(), loadError.c_str());
            retryAt[completed] = now + 5000;
        }
#ifdef WILD_VALIDATION_PROFILE_ONLY
        if (actorTrace.enabled) {
            const Uint64 collected = SDL_GetTicksNS();
            std::fprintf(stderr,
                "WG_ACTOR_TRACE model=%s begin_ns=%llu pipeline_end_ns=%llu read_begin_ns=%llu read_end_ns=%llu "
                "extra_begin_ns=%llu extra_end_ns=%llu submit_begin_ns=%llu submit_end_ns=%llu "
                "wait_begin_ns=0 wait_end_ns=0 worker_end_ns=%llu collected_ns=%llu wanted=%d published=%d "
                "split=%d first_submit_begin_ns=%llu first_submit_end_ns=%llu first_observed_ns=%llu first_ready=%d "
                "ready_observed_ns=%llu\n",
                loadingModel.c_str(), static_cast<unsigned long long>(actorTrace.begin),
                static_cast<unsigned long long>(actorTrace.pipelineEnd), static_cast<unsigned long long>(actorTrace.readBegin),
                static_cast<unsigned long long>(actorTrace.readEnd), static_cast<unsigned long long>(actorTrace.extraBegin),
                static_cast<unsigned long long>(actorTrace.extraEnd), static_cast<unsigned long long>(actorTrace.submitBegin),
                static_cast<unsigned long long>(actorTrace.submitEnd), static_cast<unsigned long long>(actorTrace.workerEnd),
                static_cast<unsigned long long>(collected), int(wanted), int(published), int(actorTrace.split),
                static_cast<unsigned long long>(actorTrace.firstBegin), static_cast<unsigned long long>(actorTrace.firstEnd),
                static_cast<unsigned long long>(actorTrace.firstObserved), int(actorTrace.firstReady),
                static_cast<unsigned long long>(actorTrace.readyObserved));
        }
#endif
        staged.reset();
        loadingModel.clear();
    }

    const auto request = demand.request(actorAssets, showGuide, now, &retryAt);
    pending = request.pending;
    unavailable = request.unavailable;
    const int expired = demand.expired(actorAssets, showGuide, now);
    if (expired >= 0) actorAssets[expired].reset();
    if (!loading.valid() && now >= uploadExpires)
        actorUpload.release(gpu);
    if (!loading.valid() && request.id >= 0) {
        uploadExpires = now + 5000;
        loadingModel = wild::actors::actorNames[request.id];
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
            auto load = [this] {
#ifdef WILD_VALIDATION_PROFILE_ONLY
                struct FinishActorTrace {
                    ActorTrace &trace;
                    ~FinishActorTrace() { if (trace.enabled) trace.workerEnd = SDL_GetTicksNS(); }
                } finishTrace{actorTrace};
                if (actorTrace.enabled) actorTrace.begin = SDL_GetTicksNS();
#endif
                if (!loadActor(loadingModel, loadError) || cancelled)
                    staged.reset();
            };
            loading = uploads ? uploads->dispatch(std::packaged_task<void()>(std::move(load)))
                              : std::async(std::launch::async, std::move(load));
        } catch (const std::exception &e) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Actor task %s: %s", loadingModel.c_str(), e.what());
            retryAt[request.id] = now + 5000;
            unavailable = true;
        }
    }
}
void WorldRenderer::tutorialPortrait(float x,float y,float size,float seconds,wild::GuideMenuPose menu) {
    if (!impl) return;
    impl->menuPose = menu;
    impl->portraitReady = false;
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
    const auto &actor = impl->actorAssets[wild::actors::guardianId];
    return actor && actor->voiceRig ? &actor->voiceRig->cues : nullptr;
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
    const auto &actor = impl->actorAssets[wild::actors::guardianId];
    return actor && actor->face ? &actor->face->voices : nullptr;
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
    impl->portraitReady = false;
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
                           const std::vector<WorldItem> *items, const wild::motion::SampleRows *rows, unsigned raidModels) {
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
    wild::render::ActorDemand demand;
    for (const auto &a : actors)
        if (a.id.empty() || !demand.add(wild::actors::actorIndex(a.model)) ||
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
    demand.anticipate(raidModels);
    impl->streamActors(demand);
    for (const auto &a : actors) {
        const auto &asset = impl->actorAssets[wild::actors::actorIndex(a.model)];
        if (!asset) continue;
        const auto &package = asset->data;
        const auto *selected = (a.bones.empty() && !a.motionId) ? actorClip(package, a.model, a.clip)
                                                               : &package.clips.front();
        if (!selected) {
            error = "Animación no disponible: " + a.model + "/" + a.clip;
            return false;
        }
        if (!a.bones.empty()) {
            if (!wild::render::validInlinePose(a, selected->bones.size())) {
                error = "Paleta física de animal inválida";
                return false;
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
    impl->castSource = {};
    if (!impl->worldActors.empty() && impl->worldActors.back().id == "tutorial-guide")
        impl->worldActors.back().bones.swap(impl->pointingPalette);
    auto &visible = impl->worldActors;
    size_t countVisible = 0;
    auto retain = [&](bool) {
        if (countVisible == visible.size()) visible.emplace_back();
        return &visible[countVisible];
    };
    if (!wild::render::sceneActors(actors, impl->actorAssets, rows, impl->worldItems, impl->threatMarkers,
                                   wild::render::MissingPose::bakedClip, retain,
                                   [&](size_t, int, const WorldActor &actor) {
        impl->castSource.observe(actor, countVisible++);
        return true;
    })) {
        error = "No se pudo aplicar la paleta de actor";
        return false;
    }
    visible.resize(countVisible);
    const auto &found = impl->actorAssets[wild::actors::guardianId];
    wild::render::GuidePlan plan;
    impl->portraitReady = false;
    if (!plan.begin(impl->guide, impl->guideViewport.w > 0, found ? &found->data : nullptr,
                    impl->guide.time, impl->flight ? &*impl->flight : nullptr)) {
        error = "Invalid Guardian tutorial clip or clock";
        return false;
    }
    if (plan.clip) {
        auto *rig = found->voiceRig.get();
        WorldActor *guide = &impl->guide;
        if (plan.flight) {
            visible.push_back({"tutorial-guide", "guardian", "Tutorial_Idle", 0, 0, 0,
                               0, 0, 1, 0, std::move(impl->pointingPalette)});
            guide = &visible.back();
        }
        if (!plan.prepare(*guide, rig ? &rig->pose : nullptr, impl->speech ? &*impl->speech : nullptr, impl->menuPose)) {
            error = "Invalid Guardian tutorial pose";
            return false;
        }
        impl->portraitReady = !plan.flight;
    }
    impl->night = night;
    error.clear();
    return true;
}
bool WorldRenderer::Impl::prepareLiveBones(SDL_GPUCommandBuffer *cmd, const wild::motion::PaletteBatch *poses) {
    liveBonesOffsets.assign(worldActors.size(), 0);
    wild::render::ActorPalettes palettes{{16u * 1024 * 1024}};
    if (!palettes.begin(worldActors, actorAssets, poses))
        return SDL_SetError("Paletas físicas demasiado grandes");
    for (size_t i = 0; i < worldActors.size(); ++i) {
        const auto &actor = worldActors[i];
        size_t joints = 0;
        if (actor.motionId) {
            const auto &found = actorAssets.at(wild::actors::actorIndex(actor.model));
            if (!found || found->data.clips.empty())
                return SDL_SetError("Esqueleto de animal no disponible");
            joints = found->data.clips.front().bones.size();
        }
        if (!palettes.bind(actor, joints, liveBonesOffsets[i]))
            return SDL_SetError("Paleta de actor inválida o demasiado grande");
    }
    if (!palettes.bind(guide, 0, portraitOffset))
        return SDL_SetError("Paleta de guía inválida o demasiado grande");
    const auto &layout = palettes.layout;
    if (!layout.floats) return true;
    const Uint32 bytes = layout.floats * sizeof(float);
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
    if (palettes.batch)
        std::memcpy(mapped, palettes.batch->data(), palettes.batch->used() * sizeof(wild::motion::JointMatrix));
    for (size_t i = 0; i < worldActors.size(); ++i) {
        const auto &bones = worldActors[i].bones;
        if (!bones.empty())
            std::memcpy(mapped + liveBonesOffsets[i] * 4, bones.data(), bones.size() * sizeof(float));
    }
    if (!guide.bones.empty())
        std::memcpy(mapped + portraitOffset * 4, guide.bones.data(), guide.bones.size() * sizeof(float));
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
std::shared_ptr<CameraGeometry> WorldRenderer::cameraGeometry(const WorldFrame &frame) {
    auto result = std::make_shared<CameraGeometry>();
    if (!result->props.assignChunks(frame.chunks) || !prepareWorldGeometry(frame,result->ground,nullptr))
        return {};
    return result;
}

void WorldRenderer::Impl::swapTerrain(CameraBuffers &b) {
    using std::swap;
    swap(terrainVertices,b.land);
    swap(terrainIndices,b.indices);
    swap(waterVertices,b.water);
    swap(waterCount,b.waterCount);
    swap(clusterBuffer,b.clusters);
    swap(textures[bedTexture],b.bed);
    swap(bedLow,b.low);
    swap(bedSpan,b.span);
    swap(bounds,b.bounds);
    swap(sunVP,b.sun);
    swap(meadow,b.meadow);
    swap(sectors,b.sectors);
    swap(stream,b.pages);
    swap(defenseTerrain,b.defense);
    swap(fixedCount,b.fixed);
    // Only the biome groups are fixed. Keep the current actors, buildings,
    // crop stages, gates and lights from the latest campaign publication.
    for (size_t i=0;i<b.props.size();++i) {
        const auto it=byName.find("prop:"+std::to_string(i));
        if (it==byName.end()) continue;
        swap(groups[it->second],b.props[i]);
        meshes[it->second].fixed = groups[it->second].size();
    }
    effectMesh.invalidate();
    pendingSun = wild::render::fullShadow;
    prepareSun(true);
    sunDirty = true;
}

bool WorldRenderer::cameraReady() {
    if (!impl || !impl->loaded) return false;
    for (auto *slot : {&impl->retiringTerrain,&impl->returningTerrain}) {
        if (*slot && !(*slot)->pages->idle()) return false;
        slot->reset();
    }
    return true;
}

void WorldRenderer::homeCamera() {
    if (!impl || !impl->homeTerrain) return;
    impl->swapTerrain(*impl->homeTerrain);
    impl->returningTerrain = std::move(impl->homeTerrain);
}

bool WorldRenderer::publishCamera(const WorldFrame &frame, std::shared_ptr<CameraGeometry> draft) {
    if (!draft || !cameraReady() || frame.chunks.size()!=25 || frame.biome!=impl->biome) return false;
    auto &p = *impl;
    auto &g = draft->ground;
    auto next = std::make_unique<CameraBuffers>(p.gpu);
    auto &b = *next;
    b.sectors = std::move(g.sectors);
    for (auto &s : b.sectors) s.clusters.first += p.staticClusters;
    b.meadow = std::move(g.meadow);
    if (!b.meadow.bind(p.byName,p.meshes)) return false;
    b.defense.set(frame);
    std::copy_n(g.extent.bounds,4,b.bounds);
    b.sun = g.extent.sunProjection();
    for (size_t i=0;i<b.props.size();++i) {
        b.props[i] = draft->props.slot(i);
        if (!b.props[i].empty() && !p.byName.count("prop:"+std::to_string(i))) return false;
        b.fixed += b.props[i].size();
    }
    const size_t total = std::max(b.fixed,p.fixedCount) + p.worldItems.size();
    if (total>200000 || !p.ensureInstanceCapacity(Uint32(total))) return false;
    const auto &bed = frame.bed;
    const size_t land = g.terrain.size()*sizeof(GroundVertex), indices = g.indices.size();
    const size_t water = g.water.size()*sizeof(GroundVertex);
    const size_t prefix = size_t(p.staticClusters)*sizeof(wild::geometry::Meshlet);
    const size_t clusters = g.meshlets.size()*sizeof(wild::geometry::Meshlet);
    const size_t bytes = land+indices+water+prefix+clusters;
    if (!land || !indices || !clusters || bytes>(24u<<20)) return false;
    // prepareBed returns an empty bed for a fully dry camera window.
    if (water && (bed.size<2 || bed.size>1024 || !finite(bed.low) || !finite(bed.span) ||
                  bed.span<=0 || bed.pixels.size()!=size_t(bed.size)*bed.size*4)) return false;
    b.pages = std::make_unique<wild::geometry::Stream>();
    b.pages->open(p.gpu,p.meshes,b.sectors,bytes);
    b.waterCount = Uint32(g.water.size());
    b.low = bed.low;
    b.span = bed.span;
    auto buffer = [&](SDL_GPUBufferUsageFlags usage, size_t size) {
        SDL_GPUBufferCreateInfo info{};
        info.usage = usage;
        info.size = Uint32(size);
        return SDL_CreateGPUBuffer(p.gpu,&info);
    };
    b.land = buffer(SDL_GPU_BUFFERUSAGE_VERTEX,land);
    b.indices = buffer(SDL_GPU_BUFFERUSAGE_INDEX,indices);
    b.clusters = buffer(SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ,prefix+clusters);
    UploadLayout upload;
    const auto lo = upload.buffer(g.terrain.data(),land), io = upload.buffer(g.indices.data(),indices);
    const auto co = upload.buffer(g.meshlets.data(),clusters), wo = upload.buffer(g.water.data(),water);
    Uint32 bo = 0;
    if (water) {
        b.water = buffer(SDL_GPU_BUFFERUSAGE_VERTEX,water);
        b.bed.w = b.bed.h = Uint32(bed.size);
        SDL_GPUTextureCreateInfo t{};
        t.type = SDL_GPU_TEXTURETYPE_2D;
        t.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        t.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER | SDL_GPU_TEXTUREUSAGE_COLOR_TARGET;
        t.width = t.height = b.bed.w;
        t.layer_count_or_depth = 1;
        t.num_levels = b.bed.levels = wild::texture::Level{b.bed.w,b.bed.h}.levels();
        t.sample_count = SDL_GPU_SAMPLECOUNT_1;
        b.bed.gpu = SDL_CreateGPUTexture(p.gpu,&t);
        if (!b.water || !b.bed.gpu) return false;
        bo = upload.rgba(bed.pixels.data(),bed.pixels.size(),b.bed.w,b.bed.h);
    }
    if (!b.land || !b.indices || !b.clusters) return false;
    if (p.textures.size()==p.bedTexture) p.textures.emplace_back();
    auto *transfer = upload.stage(p.gpu);
    if (!transfer) return false;
    auto *cmd = SDL_AcquireGPUCommandBuffer(p.gpu);
    auto *copy = cmd ? SDL_BeginGPUCopyPass(cmd) : nullptr;
    if (!copy) {
        if (cmd) SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(p.gpu,transfer);
        return false;
    }
    auto push = [&](SDL_GPUBuffer *buffer, Uint32 offset, size_t bytes, Uint32 dest=0) {
        SDL_GPUTransferBufferLocation src{transfer,offset};
        SDL_GPUBufferRegion dst{buffer,dest,Uint32(bytes)};
        SDL_UploadToGPUBuffer(copy,&src,&dst,false);
    };
    push(b.land,lo,land);
    push(b.indices,io,indices);
    if (prefix) {
        SDL_GPUBufferLocation src{p.clusterBuffer,0}, dst{b.clusters,0};
        SDL_CopyGPUBufferToBuffer(copy,&src,&dst,Uint32(prefix),false);
    }
    push(b.clusters,co,clusters,Uint32(prefix));
    if (water) {
        push(b.water,wo,water);
        SDL_GPUTextureTransferInfo src{transfer,bo,UploadLayout::rowPixels(b.bed.w),b.bed.h};
        SDL_GPUTextureRegion dst{};
        dst.texture=b.bed.gpu;
        dst.w=b.bed.w;
        dst.h=b.bed.h;
        dst.d=1;
        SDL_UploadToGPUTexture(copy,&src,&dst,false);
    }
    SDL_EndGPUCopyPass(copy);
    if (water && b.bed.levels>1) SDL_GenerateMipmapsForGPUTexture(cmd,b.bed.gpu);
    const bool submitted = SDL_SubmitGPUCommandBuffer(cmd);
    SDL_ReleaseGPUTransferBuffer(p.gpu,transfer);
    if (!submitted) return false;
    p.swapTerrain(b);
    if (!p.homeTerrain) p.homeTerrain = std::move(next);
    else p.retiringTerrain = std::move(next);
    return true;
}

void WorldRenderer::Impl::prepareSun(bool initial) {
    wild::render::geometry_plan::prepareSun(initial, sunVP, meshes, groups, *stream, pendingSun);
}
void WorldRenderer::Impl::drawSun(SDL_GPURenderPass *pass, const std::vector<Batch> &draw) {
    SDL_BindGPUGraphicsPipeline(pass, sunPipeline);
    uint64_t source = 0, actual = 0;
    for (size_t i = 0; i < meshes.size(); ++i)
        source += uint64_t(groups[i].size()) * meshes[i].icount;
    wild::render::geometry_plan::drawCasters(meshes, draw, [&](const Mesh &m, const Batch &batch) {
        auto *pages = stream->indices(batch.mesh);
        SDL_GPUBufferBinding vb[] = {{vertices, m.voffset},
                                     {instances, batch.first * Uint32(sizeof(Instance))}};
        SDL_GPUBufferBinding ib{pages ? pages : indices, pages ? 0u : m.ioffset};
        SDL_GPUTextureSamplerBinding tex{textures[m.texture].gpu, clampSampler};
        SDL_BindGPUVertexBuffers(pass, 0, vb, 2);
        SDL_BindGPUIndexBuffer(pass, &ib, indexSize(m.vcount));
        SDL_BindGPUFragmentSamplers(pass, 0, &tex, 1);
    }, [&](const auto &r, const Batch &batch) {
        SDL_DrawGPUIndexedPrimitives(pass, r.count, batch.count, r.first, 0, 0);
        actual += uint64_t(batch.count) * r.count;
    });
    stream->shadowWork(actual/3, source/3);
}

bool WorldRenderer::Impl::updateSun(SDL_GPUCommandBuffer *cmd) {
    prepareSun(false);
    const wild::render::ShadowPass plan(pendingSun);
    if (plan.empty()) {
        sunDirty = false;
        return true;
    }
    // The light pass finishes recording before the camera rebuilds both
    // arrays. Reuse their capacity and keep the initial async upload separate.
    auto &all = visibleInstances;
    auto &draw = batches;
    wild::render::geometry_plan::casters(meshes, groups, plan, all, draw);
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
    target.load_op = plan.clear ? SDL_GPU_LOADOP_CLEAR : SDL_GPU_LOADOP_LOAD;
    target.store_op = SDL_GPU_STOREOP_STORE;
    target.stencil_load_op = SDL_GPU_LOADOP_DONT_CARE;
    target.stencil_store_op = SDL_GPU_STOREOP_DONT_CARE;
    SDL_GPURenderPass *pass = SDL_BeginGPURenderPass(cmd, nullptr, 0, &target);
    if (!pass)
        return false;
    if (!plan.clear) {
        const SDL_Rect region{plan.region.left, plan.region.top, plan.width(), plan.height()};
        SDL_SetGPUScissor(pass, &region);
        SDL_BindGPUGraphicsPipeline(pass, resetSun);
        SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
    }
    SDL_PushGPUVertexUniformData(cmd, 0, &sunVP, sizeof(sunVP));
    drawSun(pass, draw);
    pendingSun = {};
    SDL_EndGPURenderPass(pass);
    sunDirty = false;
    return true;
}
bool WorldRenderer::Impl::drawActors(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, bool portrait) {
    if (!portrait && worldActors.empty())
        return true;
    const bool srgb = format == SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM_SRGB ||
                      format == SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM_SRGB;
    wild::render::MaterialLayers activePasses;
    const size_t count = portrait ? 1 : visibleActors.size();
    for (size_t i = 0; i < count; ++i) {
        const size_t index = portrait ? 0 : visibleActors[i];
        const auto &actor = portrait ? guide : worldActors[index];
        const auto id = wild::actors::actorIndex(actor.model);
        const auto &asset = *actorAssets.at(id);
        wild::render::ActorSurface surface{asset.lashSkin, asset.lashLids, srgb, portrait,
            portrait ? portraitOffset : liveBonesOffsets[index], nullptr, nullptr, menuPose.magic};
#ifdef WILD_GUARDIAN_FACE_BANK
        surface.face = asset.face.get();
        surface.speech = facialSample ? &*facialSample : nullptr;
#endif
        if (!actorSamples.emplace_back().prepare(id, asset.data, actor, portrait ? nullptr : &asset.poses, surface)) {
            actorSamples.clear();
            return SDL_SetError("Invalid actor pose: %s/%s", actor.model.c_str(), actor.clip.c_str());
        }
        activePasses.add(actorSamples.back().passes);
    }
    for (auto layer : wild::render::materialOrder) {
        if (!activePasses.includes(layer)) continue;
        const bool transparent = layer == wild::render::MaterialPass::blended;
        SDL_BindGPUGraphicsPipeline(pass, transparent ? actorBlend : actorOpaque);
        for (const auto &prepared : actorSamples) {
            if (!prepared.passes.includes(layer)) continue;
            const auto &asset = *actorAssets[prepared.model];
            SDL_GPUBuffer *palette = prepared.live ? liveBones : asset.matrices;
#ifdef WILD_GUARDIAN_FACE_BANK
            bool talking = false;
#endif
            SDL_BindGPUVertexStorageBuffers(pass, 0, &palette, 1);
            wild::render::actorMeshes(prepared, layer, [&](const auto &draw) {
                const auto &mesh = asset.data.meshes[draw.mesh];
                const auto &mat = asset.data.materials[mesh.material];
#ifdef WILD_GUARDIAN_FACE_BANK
                if (draw.face) {
                    if (!talking) {
                        talking = true;
                        SDL_BindGPUGraphicsPipeline(pass, speaking[transparent]);
                        SDL_GPUBuffer *buffers[]{palette, asset.deltas};
                        SDL_BindGPUVertexStorageBuffers(pass, 0, buffers, 2);
                    }
                    SDL_PushGPUVertexUniformData(cmd, 2, draw.face, sizeof(*draw.face));
                }
#endif
                SDL_PushGPUVertexUniformData(cmd, 1, &draw.pose, sizeof(draw.pose));
                SDL_PushGPUFragmentUniformData(cmd, 1, &draw.material, sizeof(draw.material));
                const auto cut = actorProjection.select({mesh.indexOffset, mesh.indices}, mesh.detail,
                                                        draw.pose.placement, portrait || draw.face);
                SDL_GPUBufferBinding vb{asset.vertices, mesh.vertexOffset},
                    ib{asset.indices, cut.offset};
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
                SDL_DrawGPUIndexedPrimitives(pass, cut.count, 1, 0, 0, 0);
            });
#ifdef WILD_GUARDIAN_FACE_BANK
            if (talking)
                SDL_BindGPUGraphicsPipeline(pass, transparent ? actorBlend : actorOpaque);
#endif
        }
    }
    actorSamples.clear(); // Release borrowed rows before publication or model retirement.
    return true;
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
                            const wild::motion::PaletteBatch *poses, int worldMode) {
    if (!impl || !impl->loaded || !cmd || w <= 0 || h <= 0 || !finite(elapsed) || !finite(cam.x) ||
        !finite(cam.y) || !finite(cam.z) || !finite(cam.yaw) || !finite(cam.pitch) || !finite(cam.distance) ||
        cam.distance <= 0) {
        error = "Cámara o mundo no válidos";
        return false;
    }
    auto &p = *impl;
    const int displayWidth = w, displayHeight = h;
    // Scale only the world targets. Keep the output viewport and HUD in display pixels.
    if (worldMode == wild::render::Wsr && !p.spatial) worldMode = wild::render::Native;
    const auto target = wild::render::worldSize(w, h, worldMode);
    const bool scaleWorld = target.w != unsigned(w) || target.h != unsigned(h);
    p.useSpatial = scaleWorld && worldMode == wild::render::Wsr;
    w = int(target.w);
    h = int(target.h);
    if (!p.resize(Uint32(w), Uint32(h))) {
        error = SDL_GetError();
        return false;
    }
    if (p.sunDirty && !p.updateSun(cmd)) {
        error = SDL_GetError();
        return false;
    }
    if (!p.defensePrepare(cmd, cam) || !p.prepareLiveBones(cmd, poses)) {
        error = SDL_GetError();
        return false;
    }
    wild::render::visible_plan::Projection projection;
    wild::WorldScene scene{};
    if (!projection.prepare(scene, cam, scaleWorld ? displayWidth : w, scaleWorld ? displayHeight : h,
                            {unsigned(p.biome), p.waterSeed, p.bedLow, p.bedSpan,
                                               p.night, elapsed, p.bounds, p.lamps, p.sunVP.x})) {
        error = "Invalid world view";
        return false;
    }
    // Keep projection and visibility at output size, but index the actual render target.
    if (scaleWorld) {
        scene.visual[2] = float(w);
        scene.visual[3] = float(h);
    }
    V3 eye{scene.eyeNight[0], scene.eyeNight[1], scene.eyeNight[2]};
    auto &visible = p.visibleInstances;
    const wild::render::CropPulses pulses(p.effectMesh.effects());
    projection.adapt(p.actorProjection, scene, scaleWorld ? displayHeight : h);
    const auto &view = projection.selection;
    wild::render::visible_plan::lightBands(scene);
    const auto &vp = projection.vp;
    const auto limits = wild::render::visible_plan::prepare(scene, view, p.meshes, p.groups, p.worldItems,
        p.worldActors, pulses, p.meadow, elapsed, p.instanceCapacity, visible, p.batches, p.visibleActors,
        [&](const WorldActor &actor, Instance &disk) {
            return wild::render::actorContact(actor, p.defenseTerrain, disk, poses);
        });
    const auto contacts = limits.contacts;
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
    p.sunDirty |= wild::render::geometry_plan::requestPages(
        view, eye, p.meshes, p.sectors, p.batches, visible, contacts,
        p.visibleSectors, *p.stream, p.activeBudget());
    wild::render::geometry_plan::prepareSelections(p.dispatches, p.visibleSectors, p.sectors, p.meshes,
                                                   p.batches, contacts, *p.stream, pulses);
    if (!p.selection.record(cmd, view, p.clusterBuffer, p.instances, p.dispatches, wild::render::selectionBudget)) {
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
    struct Commands {
        Impl &p;
        SDL_GPUCommandBuffer *cmd;
        SDL_GPURenderPass *pass;
        const Matrix &vp;
        const wild::WorldScene &scene;
        Uint32 contactCount;
        float renderScale;
        SDL_GPUTextureSamplerBinding ground[4] = {{p.textures[p.groundTexture].gpu, p.repeatSampler},
                                                 {p.sunDepth, p.sunSampler},
                                                 {p.textures[p.daySky].gpu, p.skySampler},
                                                 {p.textures[p.nightSky].gpu, p.skySampler}};
        bool sky() {
            SDL_PushGPUFragmentUniformData(cmd, 0, &scene, sizeof(scene));
            SDL_BindGPUGraphicsPipeline(pass, p.sky);
            SDL_BindGPUFragmentSamplers(pass, 0, ground, 4);
            SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
            return true;
        }
        bool terrain() {
            SDL_PushGPUVertexUniformData(cmd, 0, &vp, sizeof(vp));
            SDL_BindGPUGraphicsPipeline(pass, p.terrain);
            SDL_BindGPUFragmentSamplers(pass, 0, ground, 4);
            size_t dispatch = 0;
            for (auto i : p.visibleSectors) {
                const auto &tile = p.sectors[i];
                auto *detail = p.stream->indices(p.meshes.size()+i);
                SDL_GPUBufferBinding terrainV{p.terrainVertices, tile.voffset};
                SDL_GPUBufferBinding terrainI{detail ? detail : p.terrainIndices, detail ? 0u : tile.ioffset};
                SDL_BindGPUVertexBuffers(pass, 0, &terrainV, 1);
                SDL_BindGPUIndexBuffer(pass, &terrainI, SDL_GPU_INDEXELEMENTSIZE_16BIT);
                p.selection.draw(pass, p.dispatches[dispatch++]);
            }
            return true;
        }
        bool contacts() {
            if (!contactCount) return true;
            SDL_BindGPUGraphicsPipeline(pass, p.shadows);
            SDL_GPUBufferBinding all{p.instances, 0};
            SDL_BindGPUVertexBuffers(pass, 0, &all, 1);
            SDL_DrawGPUPrimitives(pass, 6, contactCount, 0, 0);
            return true;
        }
        bool props() {
            SDL_GPUGraphicsPipeline *bound = nullptr;
            size_t dispatch = p.visibleSectors.size();
            for (const auto &batch : p.batches) {
                const auto &m = p.meshes[batch.mesh];
                auto *pipeline = wild::render::CropPulses::isCrop(m.name) ? p.cropProps : p.props;
                if (pipeline != bound) {
                    SDL_BindGPUGraphicsPipeline(pass, pipeline);
                    SDL_BindGPUVertexStorageBuffers(pass, 0, &p.instances, 1);
                    bound = pipeline;
                }
                SDL_GPUBufferBinding bindings[] = {{p.vertices, m.voffset},
                                                   {p.selection.instanceIndices(), 0}};
                auto *pages = p.stream->indices(batch.mesh);
                SDL_GPUBufferBinding index{pages ? pages : p.indices, pages ? 0u : m.ioffset};
                SDL_GPUTextureSamplerBinding tex[] = {
                    {p.textures[m.texture].gpu, m.texture == p.groundTexture ? p.repeatSampler : p.clampSampler},
                    ground[1],
                    ground[2],
                    ground[3]};
                SDL_BindGPUVertexBuffers(pass, 0, bindings, 2);
                SDL_BindGPUIndexBuffer(pass, &index, indexSize(m.vcount));
                SDL_BindGPUFragmentSamplers(pass, 0, tex, 4);
                p.selection.draw(pass, p.dispatches[dispatch++]);
            }
            return true;
        }
        bool actors() { return p.drawActors(cmd, pass); }
        bool water() {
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
            return true;
        }
        bool effects() {
            SDL_BindGPUGraphicsPipeline(pass, p.defensePipeline);
            SDL_PushGPUVertexUniformData(cmd, 0, &vp, sizeof(vp));
            SDL_PushGPUFragmentUniformData(cmd, 0, &scene, sizeof(scene));
            SDL_GPUBufferBinding vb{p.defenseBuffer, 0};
            SDL_BindGPUVertexBuffers(pass, 0, &vb, 1);
            SDL_DrawGPUPrimitives(pass, p.defenseCount, 1, 0, 0);
            return true;
        }
        size_t actorCount() const { return p.visibleActors.size(); }
        const WorldActor *actor(size_t i) const { return &p.worldActors[p.visibleActors[i]]; }
        bool vortex(const wild::defense::GuardianVortex &u, bool) {
            SDL_BindGPUGraphicsPipeline(pass, p.vortexPipeline);
            SDL_PushGPUVertexUniformData(cmd, 0, &u, sizeof(u));
            SDL_DrawGPUPrimitives(pass, wild::defense::vortexVertices, 1, 0, 0);
            return true;
        }
        void beginPortrait() {
            const auto &r = p.guideViewport;
            const SDL_GPUViewport viewport{r.x * renderScale, r.y * renderScale, r.w * renderScale,
                                            r.h * renderScale, 0.f, .0001f};
            SDL_SetGPUViewport(pass, &viewport);
        }
        bool portrait() { return p.drawActors(cmd, pass, true); }
        void endPortrait() {} // Last draw on this offscreen pass.
    } commands{p, cmd, pass, vp, scene, contacts, float(w) / displayWidth};
    const auto *portrait = p.portraitReady ? &p.guide : nullptr;
    const wild::render::Layers layers{true, true, p.visibleCount != 0, p.waterCount != 0,
        p.defenseCount != 0, portrait, float(displayWidth), float(displayHeight),
        p.guideViewport.w, p.guideViewport.h};
    const bool encoded = wild::render::compose(commands, layers, vp.x);
    SDL_EndGPURenderPass(pass);
    if (!encoded) { error = SDL_GetError(); return false; }
    p.prepared = true;
    error.clear();
    return true;
}
bool WorldRenderer::photograph(SlotPhoto &photo) const {
    if (!impl || !impl->prepared) return false;
    const auto &p = *impl;
    const bool srgb = p.format == SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM_SRGB ||
                      p.format == SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM_SRGB;
    return photo.record(p.gpu, p.color, p.width, p.height, srgb);
}

void WorldRenderer::draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int, int) {
    if (!impl || !impl->prepared || !cmd || !pass)
        return;
    SDL_BindGPUGraphicsPipeline(pass, impl->useSpatial ? impl->spatial : impl->screen);
    if (impl->useSpatial) {
        const float extent[4] = {float(impl->width), float(impl->height), 0.f, 0.f};
        SDL_PushGPUFragmentUniformData(cmd, 0, extent, sizeof(extent));
    }
    SDL_GPUTextureSamplerBinding image{impl->color, impl->clampSampler};
    SDL_BindGPUFragmentSamplers(pass, 0, &image, 1);
    SDL_DrawGPUPrimitives(pass, 3, 1, 0, 0);
}
