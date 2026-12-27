#pragma once
#include "../world-scene.h"
#include "../world-prop-instances.h"
#include "../world-shadow-policy.h"
#include "../world-terrain-geometry.h"
#include "../geometry/page-reader.h"
#include "geometry-selection.h"
#include "../prop-pipeline.h"
#include "pipeline.h"
#include "pass-resources.h"
#include "prop-pack.h"
#include <memory>
#include <array>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>
#include <vector>
namespace wild::webgpu {
class PropPass {
    struct Mesh {
        WGPUBuffer vb = nullptr, ib = nullptr;
        uint64_t vbSize = 0, ibSize = 0;
        bool castsSun = true;
        WGPUIndexFormat indexFormat = WGPUIndexFormat_Uint32;
        std::vector<geometry::Range> shadow;
        size_t job = SIZE_MAX;
        unsigned indexCount = 0, texture = 0, first = 0, count = 0;
    };
    struct Texture {
        WGPUTexture tex = nullptr;
        WGPUTextureView view = nullptr;
        WGPUBindGroup group = nullptr, sunGroup = nullptr;
    };

    // Geometry and texture lifetimes follow each resident page. Pipelines,
    // samplers and per-view uploads are shared across all pages.
    struct Batch {
        std::vector<Mesh> meshes_;
        std::vector<Texture> textures_;
        WGPUBuffer instances_ = nullptr, ids_ = nullptr;
        WGPUBindGroup group0_ = nullptr, sunGroup0_ = nullptr;
        uint64_t storageBytes_ = 0, idBytes_ = 0, selectionBytes_ = 0;
        bool virtual_ = false;
        WGPUBuffer clusters_ = nullptr;
        WGPURenderBundle bundle_ = nullptr;
        GeometrySelection selection_;
        Batch() = default;
        Batch(const Batch &) = delete;
        Batch &operator=(const Batch &) = delete;
        void releaseSun() {
            for (auto &t : textures_) {
                if (t.sunGroup)
                    wgpuBindGroupRelease(t.sunGroup);
                t.sunGroup = nullptr;
            }
            if (sunGroup0_)
                wgpuBindGroupRelease(sunGroup0_);

            sunGroup0_ = nullptr;
        }
        ~Batch() {
            if (bundle_)
                wgpuRenderBundleRelease(bundle_);
            selection_.release();
            if (clusters_)
                wgpuBufferRelease(clusters_);
            releaseSun();
            for (auto &t : textures_) {
                if (t.group)
                    wgpuBindGroupRelease(t.group);
                if (t.view)
                    wgpuTextureViewRelease(t.view);
                if (t.tex)
                    wgpuTextureRelease(t.tex);
            }
            textures_.clear();
            for (auto &m : meshes_) {
                if (m.vb)
                    wgpuBufferRelease(m.vb);
                if (m.ib)
                    wgpuBufferRelease(m.ib);
                m = {};
            }
            meshes_.clear();
            if (group0_)
                wgpuBindGroupRelease(group0_);
            if (instances_)
                wgpuBufferRelease(instances_);
            if (ids_)
                wgpuBufferRelease(ids_);
        }
        void draw(WGPURenderPassEncoder pass, bool sun) const {
            wgpuRenderPassEncoderSetBindGroup(pass, 0, sun ? sunGroup0_ : group0_, 0, nullptr);
            wgpuRenderPassEncoderSetVertexBuffer(pass, 1, ids_, 0, idBytes_);
            for (const auto &m : meshes_)
                if (m.count && (!sun || m.castsSun)) {
                    wgpuRenderPassEncoderSetBindGroup(
                        pass, 2, sun ? textures_[m.texture].sunGroup : textures_[m.texture].group, 0,
                        nullptr);
                    wgpuRenderPassEncoderSetVertexBuffer(pass, 0, m.vb, 0, m.vbSize);
                    wgpuRenderPassEncoderSetIndexBuffer(pass, m.ib, m.indexFormat, 0, m.ibSize);
                    if (virtual_ && sun) {
                        for (const auto &range : m.shadow)
                            wgpuRenderPassEncoderDrawIndexed(pass, range.count, m.count, range.first, 0,
                                                             m.first);
                    } else
                        wgpuRenderPassEncoderDrawIndexed(pass, m.indexCount, m.count, 0, 0, m.first);
                }
        }
    };
    std::vector<std::unique_ptr<Batch>> pages_;
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vs_ = nullptr, ps_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUBuffer camera_ = nullptr, scene_ = nullptr;
    WGPUSampler sampler_ = nullptr;
    WGPUBindGroup group1_ = nullptr, group3_ = nullptr;
    WGPUTextureFormat format_ = WGPUTextureFormat_Undefined;
    WGPURenderPipeline sunPipeline_ = nullptr;
    WGPUShaderModule sunShader_ = nullptr;
    WGPUBuffer sunCamera_ = nullptr;
    WGPUBindGroup sunGroup1_ = nullptr;
    static constexpr uint64_t maxBuffer = 0x7ffffffcu;
    uint64_t selectionBytes_ = 0;
    bool group(WGPUBindGroup &g, unsigned n, const WGPUBindGroupEntry *e, size_t count) {
        return resources::group(device_, pipeline_, g, n, e, count);
    }

    // Preserve mesh order in a single reusable staging span, including unused slots.
    std::vector<render::WorldInstance> compact_;
    using Counts = std::array<unsigned, 256>;
    bool compactInstances(const float *instances, unsigned count, size_t slots,
                          Counts &counts, const float *tags = nullptr) {
        constexpr unsigned stride = 8;
        for (unsigned i = 0; i < count; ++i) {
            const auto *p = instances + size_t(i) * stride;
            for (unsigned j = 0; j < stride; ++j)
                if (!std::isfinite(p[j]))
                    return false;
            if (p[3] <= 0 || p[5] < 0 || p[6] < 0 || p[6] >= float(slots) || std::floor(p[6]) != p[6] ||
                p[7] <= 0)
                return false;
            ++counts[unsigned(p[6])];
        }
        Counts cursor{};
        for (size_t i = 1; i < slots; ++i)
            cursor[i] = cursor[i - 1] + counts[i - 1];
        compact_.resize(count);
        for (unsigned i = 0; i < count; ++i) {
            const auto *p = instances + size_t(i) * stride;
            compact_[cursor[unsigned(p[6])]++] = {
                p[0], p[1], p[2], p[3], p[4], p[5], p[7], tags ? tags[i] : 0.f};
        }
        return true;
    }
    static void setRanges(Batch &batch, const Counts &counts) {
        unsigned first = 0;
        for (size_t i = 0; i < batch.meshes_.size(); ++i) {
            batch.meshes_[i].first = first;
            batch.meshes_[i].count = counts[i];
            first += counts[i];
        }
    }
    bool bindSun(Batch &batch) {
        WGPUBindGroupEntry e0{};
        e0.binding = 0;
        e0.buffer = batch.instances_;
        e0.size = batch.storageBytes_;
        if (!resources::group(device_, sunPipeline_, batch.sunGroup0_, 0, &e0, 1))
            return false;
        for (auto &t : batch.textures_) {
            WGPUBindGroupEntry entries[2]{};
            entries[0].binding = 0;
            entries[0].textureView = t.view;
            entries[1].binding = 1;
            entries[1].sampler = sampler_;
            if (!resources::group(device_, sunPipeline_, t.sunGroup, 2, entries, 2))
                return false;
        }
        return true;
    }
    void releaseSun() noexcept {

        for (auto &page : pages_)
            page->releaseSun();
        if (sunGroup1_)
            wgpuBindGroupRelease(sunGroup1_);
        if (sunCamera_)
            wgpuBufferRelease(sunCamera_);
        if (sunPipeline_)
            wgpuRenderPipelineRelease(sunPipeline_);
        if (sunShader_)
            wgpuShaderModuleRelease(sunShader_);
        sunGroup1_ = nullptr;
        sunCamera_ = nullptr;
        sunPipeline_ = nullptr;
        sunShader_ = nullptr;
    }
    bool uploadTexture(const PropTexture &src, Texture &dst, std::vector<uint8_t> &scratch) {
        const texture::Level level{src.width, src.height};
        const auto levels = level.levels();
        const bool blocks =
            src.bc7 &&
            level.supportsBlocks(wgpuDeviceHasFeature(device_, WGPUFeatureName_TextureCompressionBC));
        const auto format = blocks ? WGPUTextureFormat_BC7RGBAUnorm : WGPUTextureFormat_RGBA8Unorm;
        dst.tex = resources::texture(device_, format, src.width, src.height,
                                     WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst, levels);
        if (!dst.tex || !(dst.view = wgpuTextureCreateView(dst.tex, nullptr)))
            return false;
        if (blocks) {
            resources::uploadBlocks(queue_, dst.tex, src.pixels, level);
        } else if (src.bc7) {
            auto pixels = texture::expand(src.pixels, level);
            resources::uploadSquare(queue_, dst.tex, pixels.data(), src.width, pixels.data());
        } else {
            scratch.resize(size_t(src.width) * src.width);
            resources::uploadSquare(queue_, dst.tex, src.pixels, src.width, scratch.data());
        }
        return true;
    }

  public:
    PropPass() = default;
    PropPass(const PropPass &) = delete;
    PropPass &operator=(const PropPass &) = delete;
    PropPass(PropPass &&) = delete;
    PropPass &operator=(PropPass &&) = delete;
    ~PropPass() { release(); }
    struct BiomePage {
        const render::BiomeProps &props;
        unsigned first;
        const std::vector<geometry::Payload> &geometry;
        geometry::ShadowProjection sun;
        WGPUComputePipeline selector;
    };
    bool append(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps, WGPUTextureView day,
                WGPUTextureView night, WGPUSampler skySampler, WGPUTextureView shadow,
                WGPUSampler shadowSampler, const std::vector<PropMesh> &meshes,
                const std::vector<PropTexture> &textures, const BiomePage *page = nullptr) {
        const auto *geometryData = page ? &page->geometry : nullptr;
        const auto selector = page ? page->selector : nullptr;
        if ((device_ && (dev != device_ || format != format_)) || !dev || !vs || !*vs || !ps || !*ps ||
            !day || !night || !skySampler || !shadow || !shadowSampler ||
            (meshes.empty() || meshes.size() > 256) || textures.empty() ||
            (format != WGPUTextureFormat_RGBA8Unorm && format != WGPUTextureFormat_BGRA8Unorm) ||
            (page && (!selector || geometryData->size() != meshes.size())))
            return false;
        static_assert(sizeof(wild::WorldScene) == 576, "Scene WGSL layout");
        for (const auto &t : textures)
            if (!t.pixels || !t.width || !t.height || t.width != t.height || (t.width & (t.width - 1)) ||
                t.width > 2048 || uint64_t(t.width) * t.height * 4 > maxBuffer)
                return false;
        for (const auto &m : meshes) {
            if (!m.vertices || !m.indices || !m.vertexCount || !m.indexCount || m.indexCount % 3 ||
                m.texture >= textures.size() || uint64_t(m.vertexCount) * 32 > maxBuffer ||
                uint64_t(m.indexCount) * 4 > maxBuffer)
                return false;
            const auto *bytes = static_cast<const uint8_t *>(m.indices);
            for (unsigned j = 0; j < m.indexCount; j++) {
                uint32_t index;
                std::memcpy(&index, bytes + size_t(j) * 4, 4);
                if (index >= m.vertexCount)
                    return false;
            }
        }
        try {
            Counts counts{};
            if (page && !page->props.page(page->first, unsigned(meshes.size()), compact_, counts))
                return false;
            const auto count = page ? unsigned(compact_.size()) : 0u;
            if (page && !count)
                return true;
            auto owned = std::make_unique<Batch>();
            Batch &batch = *owned;
            batch.meshes_.resize(meshes.size());
            batch.virtual_ = geometryData != nullptr;
            setRanges(batch, counts);
            std::vector<uint32_t> ids(std::max(count, 1u));
            for (unsigned i = 0; i < count; ++i)
                ids[i] = i;
            if (!device_) {
                device_ = dev;
                format_ = format;
                queue_ = wgpuDeviceGetQueue(dev);
                vs_ = resources::shader(dev, vs);
                ps_ = resources::shader(dev, ps);
                if (!queue_ || !vs_ || !ps_) {
                    release();
                    return false;
                }
                auto desc = wild::props::description(format == WGPUTextureFormat_BGRA8Unorm
                                                         ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                         : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
                pipeline_ = createPipeline(dev, desc.info, vs_, "virtualPropVS", ps_, "propPS");
                if (!pipeline_) {
                    release();
                    return false;
                }
                WGPUSamplerDescriptor sd{};
                sd.addressModeU = sd.addressModeV = sd.addressModeW = WGPUAddressMode_ClampToEdge;
                sd.minFilter = sd.magFilter = WGPUFilterMode_Linear;
                sd.mipmapFilter = WGPUMipmapFilterMode_Linear;
                sd.lodMaxClamp = 16;
                sd.maxAnisotropy = 1;
                sampler_ = wgpuDeviceCreateSampler(dev, &sd);

                camera_ = resources::buffer(device_, 64, WGPUBufferUsage_Uniform);
                scene_ = resources::buffer(device_, sizeof(wild::WorldScene), WGPUBufferUsage_Uniform);
                if (!sampler_ || !camera_ || !scene_) {
                    release();
                    return false;
                }
                WGPUBindGroupEntry e1{};
                e1.binding = 0;
                e1.buffer = camera_;
                e1.size = 64;
                WGPUBindGroupEntry e3{};
                e3.binding = 0;
                e3.buffer = scene_;
                e3.size = sizeof(wild::WorldScene);
                if (!group(group1_, 1, &e1, 1) || !group(group3_, 3, &e3, 1)) {
                    release();
                    return false;
                }
            }
            std::vector<uint8_t> scratch;
            batch.textures_.resize(textures.size());
            for (size_t i = 0; i < textures.size(); i++)
                if (!uploadTexture(textures[i], batch.textures_[i], scratch)) {
                    return false;
                }
            auto buffer = [&](uint64_t n, WGPUBufferUsageFlags usage) {
                return resources::buffer(dev, n, usage);
            };
            uint64_t storageBytes = std::max<uint64_t>(32, uint64_t(count) * 32);
            batch.storageBytes_ = storageBytes;
            batch.idBytes_ = std::max<uint64_t>(4, uint64_t(count) * 4);
            batch.instances_ = buffer(storageBytes, WGPUBufferUsage_Storage);
            batch.ids_ = buffer(batch.idBytes_, WGPUBufferUsage_Vertex);

            if (!batch.instances_ || !batch.ids_)
                return false;
            if (count) {
                wgpuQueueWriteBuffer(queue_, batch.instances_, 0, compact_.data(), count * 32u);
            }
            wgpuQueueWriteBuffer(queue_, batch.ids_, 0, ids.data(), batch.idBytes_);
            std::vector<geometry::Meshlet> allRecords;
            std::vector<geometry::SelectionBatch<void>> jobs;
            for (unsigned i = 0; i < meshes.size(); i++) {
                const auto &s = meshes[i];
                auto &d = batch.meshes_[i];
                d.vbSize = uint64_t(s.vertexCount) * 32;
                d.ibSize = geometryData ? (*geometryData)[i].indices.size() : uint64_t(s.indexCount) * 4;
                d.indexFormat = geometryData && world_pack::narrowIndices(s.vertexCount)
                                    ? WGPUIndexFormat_Uint16
                                    : WGPUIndexFormat_Uint32;
                d.indexCount = s.indexCount;
                d.castsSun = s.castsSun;
                d.texture = s.texture;
                if (geometryData) {
                    const auto &payload = (*geometryData)[i];
                    const size_t width = d.indexFormat == WGPUIndexFormat_Uint16 ? 2 : 4;
                    if (payload.records.empty() || !d.ibSize || d.ibSize > maxBuffer || d.ibSize % 4)
                        return false;
                    for (const auto &r : payload.records) {
                        if (!r.indexCount || uint64_t(r.firstIndex) + r.indexCount > d.ibSize / width)
                            return false;
                    }
                    // PageSource::load checked every materialized index against the vertex count.
                    const auto scale = page->props.maxScale(page->first + i);
                    render::shadowRanges(payload.records, render::shadowTolerance(page->sun, scale), d.shadow);
                    if (d.shadow.empty() || allRecords.size() + payload.records.size() > UINT32_MAX)
                        return false;
                    if (d.count) {
                        d.job = jobs.size();
                        jobs.push_back({{uint32_t(allRecords.size()), uint32_t(payload.records.size())},
                                        {d.first, d.count}});
                    }
                    allRecords.insert(allRecords.end(), payload.records.begin(), payload.records.end());
                }
                d.vb = buffer(d.vbSize, WGPUBufferUsage_Vertex);
                d.ib = buffer(d.ibSize, WGPUBufferUsage_Index);
                if (!d.vb || !d.ib) {
                    return false;
                }
                wgpuQueueWriteBuffer(queue_, d.vb, 0, s.vertices, size_t(d.vbSize));
                wgpuQueueWriteBuffer(queue_, d.ib, 0,
                                     geometryData ? (*geometryData)[i].indices.data() : s.indices,
                                     size_t(d.ibSize));
            }
            WGPUBindGroupEntry e0{};
            e0.binding = 0;
            e0.buffer = batch.instances_;
            e0.size = storageBytes;

            if (!group(batch.group0_, 0, &e0, 1))
                return false;
            for (auto &t : batch.textures_) {
                WGPUBindGroupEntry e[8]{};
                for (unsigned i = 0; i < 8; i++)
                    e[i].binding = i;
                e[0].textureView = t.view;
                e[1].sampler = sampler_;
                e[2].textureView = shadow;
                e[3].sampler = shadowSampler;
                e[4].textureView = day;
                e[5].sampler = skySampler;
                e[6].textureView = night;
                e[7].sampler = skySampler;
                if (!group(t.group, 2, e, 8)) {
                    return false;
                }
            }

            if (sunPipeline_ && !bindSun(batch))
                return false;
            if (geometryData && !jobs.empty()) {
                if (selectionBytes_ > render::selectionBudget)
                    return false;
                const uint64_t clusterBytes = uint64_t(allRecords.size()) * sizeof(geometry::Meshlet);
                batch.clusters_ = buffer(clusterBytes, WGPUBufferUsage_Storage);
                if (!batch.clusters_)
                    return false;
                wgpuQueueWriteBuffer(queue_, batch.clusters_, 0, allRecords.data(), size_t(clusterBytes));
                if (!batch.selection_.initProps(device_, selector, batch.clusters_, batch.instances_,
                                                std::move(jobs), render::selectionBudget - selectionBytes_))
                    return false;
                batch.selectionBytes_ = batch.selection_.scratch();
                WGPURenderBundleEncoderDescriptor bd{};
                bd.colorFormatCount = 1;
                bd.colorFormats = &format_;
                bd.depthStencilFormat = WGPUTextureFormat_Depth32Float;
                bd.sampleCount = 1;
                auto encoder = wgpuDeviceCreateRenderBundleEncoder(device_, &bd);
                if (!encoder)
                    return false;
                wgpuRenderBundleEncoderSetPipeline(encoder, pipeline_);
                wgpuRenderBundleEncoderSetBindGroup(encoder, 0, batch.group0_, 0, nullptr);
                wgpuRenderBundleEncoderSetBindGroup(encoder, 1, group1_, 0, nullptr);
                wgpuRenderBundleEncoderSetBindGroup(encoder, 3, group3_, 0, nullptr);
                bool ok = true;
                for (const auto &m : batch.meshes_)
                    if (m.job != SIZE_MAX) {
                        wgpuRenderBundleEncoderSetBindGroup(encoder, 2, batch.textures_[m.texture].group, 0,
                                                            nullptr);
                        wgpuRenderBundleEncoderSetVertexBuffer(encoder, 0, m.vb, 0, m.vbSize);
                        wgpuRenderBundleEncoderSetIndexBuffer(encoder, m.ib, m.indexFormat, 0, m.ibSize);
                        if (!batch.selection_.encodeProps(encoder, m.job)) {
                            ok = false;
                            break;
                        }
                    }
                if (ok)
                    batch.bundle_ = wgpuRenderBundleEncoderFinish(encoder, nullptr);
                wgpuRenderBundleEncoderRelease(encoder);
                if (!batch.bundle_)
                    return false;
            }
            const auto used = batch.selectionBytes_;
            pages_.push_back(std::move(owned));
            selectionBytes_ += used;
            return true;
        } catch (...) {
            return false;
        }
    }
    size_t batchCount() const noexcept { return pages_.size(); }
    // Submit commands using this page before updating its buffers.
    bool update(size_t batchIndex, const float *instances, unsigned count,
                const float *tags = nullptr) {
        if (!device_ || batchIndex >= pages_.size() ||
            (!instances && count) || count > 200000)
            return false;
        auto &batch = *pages_[batchIndex];
        if (batch.virtual_)
            return false;
        try {
            Counts counts{};
            if (!compactInstances(instances, count, batch.meshes_.size(), counts, tags))
                return false;
            if (uint64_t(count) * 32 > batch.storageBytes_) {
                unsigned capacity = 1;
                while (capacity < count)
                    capacity *= 2;
                const uint64_t storageBytes = uint64_t(capacity) * 32, idBytes = uint64_t(capacity) * 4;
                std::vector<uint32_t> ids(capacity);
                for (unsigned i = 0; i < capacity; ++i)
                    ids[i] = i;
                WGPUBuffer data = resources::buffer(device_, storageBytes, WGPUBufferUsage_Storage);
                WGPUBuffer id = resources::buffer(device_, idBytes, WGPUBufferUsage_Vertex);
                WGPUBindGroup mainGroup = nullptr, sunGroup = nullptr;
                WGPUBindGroupEntry e{};
                e.binding = 0;
                e.buffer = data;
                e.size = storageBytes;
                bool ok = data && id && resources::group(device_, pipeline_, mainGroup, 0, &e, 1);
                if (ok && sunPipeline_)
                    ok = resources::group(device_, sunPipeline_, sunGroup, 0, &e, 1);
                if (!ok) {
                    if (sunGroup)
                        wgpuBindGroupRelease(sunGroup);
                    if (mainGroup)
                        wgpuBindGroupRelease(mainGroup);
                    if (data)
                        wgpuBufferRelease(data);
                    if (id)
                        wgpuBufferRelease(id);
                    return false;
                }
                wgpuQueueWriteBuffer(queue_, data, 0, compact_.data(), size_t(count) * 32);
                wgpuQueueWriteBuffer(queue_, id, 0, ids.data(), size_t(idBytes));
                if (batch.sunGroup0_)
                    wgpuBindGroupRelease(batch.sunGroup0_);
                if (batch.group0_)
                    wgpuBindGroupRelease(batch.group0_);
                if (batch.instances_)
                    wgpuBufferRelease(batch.instances_);
                if (batch.ids_)
                    wgpuBufferRelease(batch.ids_);
                batch.instances_ = data;
                batch.ids_ = id;
                batch.group0_ = mainGroup;
                batch.sunGroup0_ = sunGroup;
                batch.storageBytes_ = storageBytes;
                batch.idBytes_ = idBytes;
            } else if (count) {
                wgpuQueueWriteBuffer(queue_, batch.instances_, 0, compact_.data(), size_t(count) * 32);
            }
            setRanges(batch, counts);
            return true;
        } catch (...) {
            return false;
        }
    }
    bool select(WGPUCommandEncoder encoder, const geometry::View &view) {
        if (!device_ || !encoder)
            return false;
        for (auto &page : pages_)
            if (page->bundle_ && !page->selection_.record(encoder, queue_, view))
                return false;
        return true;
    }
    bool encode(WGPURenderPassEncoder pass, const wild::WorldScene &scene, const float *vp) {
        if (!device_ || !pass || !vp)
            return false;
        for (unsigned i = 0; i < 16; i++)
            if (!std::isfinite(vp[i]))
                return false;
        for (size_t i = 0; i < sizeof(scene); i += 4) {
            float v;
            std::memcpy(&v, reinterpret_cast<const uint8_t *>(&scene) + i, 4);
            if (!std::isfinite(v))
                return false;
        }
        wgpuQueueWriteBuffer(queue_, camera_, 0, vp, 64);
        wgpuQueueWriteBuffer(queue_, scene_, 0, &scene, sizeof(scene));
        bool bound = false;
        for (auto &page : pages_) {
            if (page->virtual_) {
                if (page->bundle_)
                    wgpuRenderPassEncoderExecuteBundles(pass, 1, &page->bundle_);
                bound = false;
            } else {
                if (!bound) {
                    wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
                    wgpuRenderPassEncoderSetBindGroup(pass, 1, group1_, 0, nullptr);
                    wgpuRenderPassEncoderSetBindGroup(pass, 3, group3_, 0, nullptr);
                    bound = true;
                }
                page->draw(pass, false);
            }
        }
        return true;
    }
    // The enclosing command buffer must be submitted before changing sunVP again.
    bool prepareSun(const char *sunFragment, const float *sunVP) {
        if (!device_ || !sunFragment || !*sunFragment || !sunVP)
            return false;
        for (unsigned i = 0; i < 16; ++i)
            if (!std::isfinite(sunVP[i]))
                return false;
        if (sunPipeline_) {
            wgpuQueueWriteBuffer(queue_, sunCamera_, 0, sunVP, 64);
            return true;
        }
        sunShader_ = resources::shader(device_, sunFragment);
        if (!sunShader_)
            return false;
        auto desc = wild::props::description(format_ == WGPUTextureFormat_BGRA8Unorm
                                                 ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                 : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
        desc.info.target_info.num_color_targets = 0;
        desc.info.target_info.color_target_descriptions = nullptr;
        sunPipeline_ = createPipeline(device_, desc.info, vs_, "virtualPropVS", sunShader_, "sunPS");
        if (!sunPipeline_) {
            releaseSun();
            return false;
        }
        sunCamera_ = resources::buffer(device_, 64, WGPUBufferUsage_Uniform);
        if (!sunCamera_) {
            releaseSun();
            return false;
        }

        WGPUBindGroupEntry e1{};
        e1.binding = 0;
        e1.buffer = sunCamera_;
        e1.size = 64;
        if (!resources::group(device_, sunPipeline_, sunGroup1_, 1, &e1, 1)) {
            releaseSun();
            return false;
        }
        for (auto &page : pages_)
            if (!bindSun(*page)) {
                releaseSun();
                return false;
            }
        wgpuQueueWriteBuffer(queue_, sunCamera_, 0, sunVP, 64);
        return true;
    }
    bool encodeSun(WGPURenderPassEncoder pass) {
        if (!device_ || !sunPipeline_ || !pass)
            return false;
        wgpuRenderPassEncoderSetPipeline(pass, sunPipeline_);
        wgpuRenderPassEncoderSetBindGroup(pass, 1, sunGroup1_, 0, nullptr);
        for (auto &page : pages_)
            page->draw(pass, true);
        return true;
    }
    void release() noexcept {
        releaseSun();

        pages_.clear();
        selectionBytes_ = 0;
        if (group1_)
            wgpuBindGroupRelease(group1_);
        if (group3_)
            wgpuBindGroupRelease(group3_);
        if (camera_)
            wgpuBufferRelease(camera_);
        if (scene_)
            wgpuBufferRelease(scene_);
        if (sampler_)
            wgpuSamplerRelease(sampler_);
        if (pipeline_)
            wgpuRenderPipelineRelease(pipeline_);
        if (vs_)
            wgpuShaderModuleRelease(vs_);
        if (ps_)
            wgpuShaderModuleRelease(ps_);
        if (queue_)
            wgpuQueueRelease(queue_);
        device_ = nullptr;
        queue_ = nullptr;
        vs_ = ps_ = nullptr;
        pipeline_ = nullptr;
        camera_ = scene_ = nullptr;
        sampler_ = nullptr;
        group1_ = group3_ = nullptr;
        format_ = WGPUTextureFormat_Undefined;
    }
};
} // namespace wild::webgpu
