#pragma once
#include "../world-scene.h"
#include "../world-instances.h"
#include "../world-shadow-policy.h"
#include "../world-terrain-geometry.h"
#include "../world-geometry-plan.h"
#include "geometry-selection.h"
#include "../prop-pipeline.h"
#include "../terrain-pipeline.h"
#include "shaders.h"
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
    struct Mesh : render::geometry_plan::PlacedDraw {
        WGPUBuffer vb = nullptr, ib = nullptr;
        uint64_t vbSize = 0, ibSize = 0;
        WGPUIndexFormat indexFormat = WGPUIndexFormat_Uint32;
        unsigned texture = 0;
        std::shared_ptr<const std::vector<geometry::Meshlet>> fixedRecords;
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
        WGPUBindGroup group0_ = nullptr, contactGroup0_ = nullptr, sunGroup0_ = nullptr;
        uint64_t storageBytes_ = 0, idBytes_ = 0, selectionBytes_ = 0;
        bool fixed = false;
        unsigned capacity = 0;
        WGPUBuffer clusters_ = nullptr;
        WGPURenderBundle bundle_ = nullptr;
        GeometrySelection selection_;
        render::VisiblePage visible;
        render::ContactSelection contacts;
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
            if (contactGroup0_) wgpuBindGroupRelease(contactGroup0_);
            if (group0_)
                wgpuBindGroupRelease(group0_);
            if (instances_)
                wgpuBufferRelease(instances_);
            if (ids_)
                wgpuBufferRelease(ids_);
        }
        void drawSun(WGPURenderPassEncoder pass, const std::vector<render::InstanceBatch> &draw) const {
            wgpuRenderPassEncoderSetBindGroup(pass, 0, sunGroup0_, 0, nullptr);
            wgpuRenderPassEncoderSetVertexBuffer(pass, 1, ids_, 0, idBytes_);
            render::geometry_plan::drawCasters(meshes_, draw, [&](const Mesh &m, const auto &) {
                wgpuRenderPassEncoderSetBindGroup(pass, 2, textures_[m.texture].sunGroup, 0, nullptr);
                wgpuRenderPassEncoderSetVertexBuffer(pass, 0, m.vb, 0, m.vbSize);
                wgpuRenderPassEncoderSetIndexBuffer(pass, m.ib, m.indexFormat, 0, m.ibSize);
            }, [&](const auto &range, const auto &batch) {
                wgpuRenderPassEncoderDrawIndexed(pass, range.count, batch.count, range.first, 0, batch.first);
            });
        }
    };
    std::vector<std::unique_ptr<Batch>> pages_;
    std::unique_ptr<Batch> moving_;
    bool movingVisible_ = false;
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vs_ = nullptr, ps_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr, contactPipeline_ = nullptr;
    WGPUBindGroup contactGroup1_ = nullptr;
    WGPUBuffer camera_ = nullptr, scene_ = nullptr;
    WGPUSampler sampler_ = nullptr;
    WGPUBindGroup group1_ = nullptr, group3_ = nullptr;
    WGPUTextureFormat format_ = WGPUTextureFormat_Undefined;
    WGPURenderPipeline sunPipeline_ = nullptr;
    WGPUShaderModule sunShader_ = nullptr;
    WGPURenderPipeline resetSun_ = nullptr;
    std::vector<uint32_t> sunIds_;
    std::vector<render::InstanceBatch> sunBatches_;
    geometry::ShadowRegion pendingSun_{};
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
    static void setRanges(Batch &batch, const Counts &counts) {
        unsigned first = 0;
        for (size_t i = 0; i < batch.meshes_.size(); ++i) {
            batch.meshes_[i].first = first;
            batch.meshes_[i].count = counts[i];
            first += counts[i];
        }
    }
    bool bindDraws(Batch &batch, WGPUComputePipeline selector,
                   std::vector<geometry::SelectionBatch<void>> jobs) {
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
        return batch.bundle_ != nullptr;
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
        if (resetSun_)
            wgpuRenderPipelineRelease(resetSun_);
        resetSun_ = nullptr;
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
        geometry::ShadowProjection sun;
        WGPUComputePipeline selector;
    };
    static bool fixedDraws(Batch &batch, const BiomePage &page,
                           std::vector<geometry::SelectionBatch<void>> &jobs) {
        return render::geometry_plan::residentDraws(batch.meshes_, jobs, [&](size_t i, Mesh &m) {
            if (!m.fixedRecords || page.first+i >= 20) return false;
            render::shadowRanges(*m.fixedRecords,
                render::shadowTolerance(page.sun,page.props.maxScale(page.first+i)),m.shadow);
            return !m.shadow.empty();
        });
    }
    // A window owns only transformed instances, contacts and selection.
    // Share mesh buffers, texture views and material bindings across windows.
    struct FixedPages {
        std::vector<std::unique_ptr<Batch>> pages;
    };
    void exchange(FixedPages &set) {
        for (size_t i=0;i<set.pages.size();++i) {
            selectionBytes_-=pages_[i]->selectionBytes_;
            pages_[i].swap(set.pages[i]);
            selectionBytes_+=pages_[i]->selectionBytes_;
        }
    }
    bool build(FixedPages &set,const render::BiomeProps &props,
               const geometry::ShadowProjection &sun,WGPUComputePipeline selector) {
        unsigned first=0;
        uint64_t extra=0;
        for (const auto &old : pages_) {
            if (!old->fixed) break;
            auto next=std::make_unique<Batch>();
            auto &b=*next;
            Counts counts{};
            const unsigned n=unsigned(old->meshes_.size());
            if (!props.page(first,n,compact_,counts)) return false;
            b.fixed=true;
            b.meshes_.resize(n);
            setRanges(b,counts);
            geometry::ShadowRegion ignored{};
            for (unsigned i=0;i<n;++i) {
                const auto &src=old->meshes_[i];
                auto &m=b.meshes_[i];
                m.clusters=src.clusters;
                m.fixedRecords=src.fixedRecords;
                m.texture=src.texture;
                m.vbSize=src.vbSize;
                m.ibSize=src.ibSize;
                m.indexFormat=src.indexFormat;
                m.castsSun=src.castsSun;
                m.casters.reach=src.casters.reach;
                m.casters.fixed=m.count;
                m.casters.project(sun,compact_,m.first,m.count,true,false,ignored);
                wgpuBufferReference(m.vb=src.vb);
                wgpuBufferReference(m.ib=src.ib);
            }
            b.textures_.resize(old->textures_.size());
            for (size_t i=0;i<b.textures_.size();++i) {
                wgpuTextureViewReference(b.textures_[i].view=old->textures_[i].view);
                wgpuBindGroupReference(b.textures_[i].group=old->textures_[i].group);
            }
            wgpuBufferReference(b.clusters_=old->clusters_);
            b.contacts.fixed(compact_);
            b.storageBytes_=32*std::max<size_t>(1,compact_.size());
            b.idBytes_=4*std::max<size_t>(1,compact_.size());
            b.instances_=resources::buffer(device_,b.storageBytes_,WGPUBufferUsage_Storage);
            b.ids_=resources::buffer(device_,2*b.idBytes_,WGPUBufferUsage_Vertex);
            if (!b.instances_ || !b.ids_) return false;
            if (!compact_.empty()) wgpuQueueWriteBuffer(queue_,b.instances_,0,compact_.data(),b.storageBytes_);
            WGPUBindGroupEntry e{};
            e.buffer=b.instances_;
            e.size=b.storageBytes_;
            if (!group(b.group0_,0,&e,1) ||
                !resources::group(device_,contactPipeline_,b.contactGroup0_,0,&e,1) ||
                (sunPipeline_ && !bindSun(b))) return false;
            std::vector<geometry::SelectionBatch<void>> jobs;
            if (!fixedDraws(b,{props,first,sun,selector},jobs) ||
                (!jobs.empty() && !bindDraws(b,selector,std::move(jobs)))) return false;
            extra+=b.selectionBytes_;
            if (extra+selectionBytes_>render::selectionBudget) return false;
            set.pages.push_back(std::move(next));
            first+=n;
        }
        return first==20;
    }
    struct MovingPage {
        WGPUTextureView atlas;
        WGPUSampler sampler;
    };
    bool append(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps, WGPUTextureView day,
                WGPUTextureView night, WGPUSampler skySampler, WGPUTextureView shadow,
                WGPUSampler shadowSampler, const std::vector<PropMesh> &meshes,
                const std::vector<PropTexture> &textures, const std::vector<geometry::Payload> &geometryData,
                const BiomePage *page = nullptr,
                const MovingPage *moving = nullptr, size_t sharedAtlas = SIZE_MAX) {
        if (geometryData.size() != meshes.size() ||
            (moving && (moving_ || page || !moving->atlas || !moving->sampler || textures.size() != 1)))
            return false;
        if ((device_ && (dev != device_ || format != format_)) || !dev || !vs || !*vs || !ps || !*ps ||
            !day || !night || !skySampler || !shadow || !shadowSampler ||
            (meshes.empty() || meshes.size() > 256) || textures.empty() ||
            (format != WGPUTextureFormat_RGBA8Unorm && format != WGPUTextureFormat_BGRA8Unorm) ||
            (page && !page->selector))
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
            auto owned = std::make_unique<Batch>();
            Batch &batch = *owned;
            batch.meshes_.resize(meshes.size());
            batch.fixed = page != nullptr;
            setRanges(batch, counts);
            std::vector<geometry::Meshlet> allRecords;
            std::vector<geometry::SelectionBatch<void>> jobs;
            // An empty slot in the first view can be occupied in another tile.
            if (!render::geometry_plan::packPage(geometryData, batch.meshes_, allRecords, true))
                return false;
            if (page) {
                for (size_t i=0;i<meshes.size();++i)
                    batch.meshes_[i].fixedRecords =
                        std::make_shared<const std::vector<geometry::Meshlet>>(geometryData[i].records);
                if (!fixedDraws(batch,*page,jobs)) return false;
            }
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
                auto disks = wild::terrain::description(desc.info.target_info.color_target_descriptions[0].format);
                wild::terrain::contacts(disks, true);
                auto vertex = resources::shader(dev, residentContactVertex);
                auto fragment = resources::shader(dev, contactFragment);
                if (vertex && fragment)
                    contactPipeline_ = createPipeline(dev, disks.info, vertex, "residentShadowVS", fragment, "shadowPS");
                if (vertex) wgpuShaderModuleRelease(vertex);
                if (fragment) wgpuShaderModuleRelease(fragment);
                if (!pipeline_ || !contactPipeline_) {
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
                if (!group(group1_, 1, &e1, 1) || !group(group3_, 3, &e3, 1) ||
                    !resources::group(device_, contactPipeline_, contactGroup1_, 1, &e1, 1)) {
                    release();
                    return false;
                }
            }
            std::vector<uint8_t> scratch;
            batch.textures_.resize(textures.size());
            if (moving) {
                wgpuTextureViewReference(moving->atlas);
                batch.textures_[0].view = moving->atlas;
            } else if (sharedAtlas != SIZE_MAX) {
                if (sharedAtlas >= pages_.size() || textures.size()!=1 ||
                    pages_[sharedAtlas]->textures_.size()!=1) return false;
                const auto view = pages_[sharedAtlas]->textures_.front().view;
                wgpuTextureViewReference(view);
                batch.textures_[0].view = view;
            } else {
                for (size_t i = 0; i < textures.size(); i++)
                    if (!uploadTexture(textures[i], batch.textures_[i], scratch)) return false;
            }
            auto buffer = [&](uint64_t n, WGPUBufferUsageFlags usage) {
                return resources::buffer(dev, n, usage);
            };
            if (!moving) {
                uint64_t storageBytes = std::max<uint64_t>(32, uint64_t(count) * 32);
                batch.storageBytes_ = storageBytes;
                batch.idBytes_ = std::max<uint64_t>(4, uint64_t(count) * 4);
                if (page) {
                    batch.contacts.fixed(compact_);
                    batch.visible.ids.reserve(count);
                }
                // Independent halves for light and camera in the same submission.
                batch.instances_ = buffer(storageBytes, WGPUBufferUsage_Storage);
                batch.ids_ = buffer(2 * batch.idBytes_, WGPUBufferUsage_Vertex);

                if (!batch.instances_ || !batch.ids_)
                    return false;
                if (count) {
                    wgpuQueueWriteBuffer(queue_, batch.instances_, 0, compact_.data(), count * 32u);
                }
            }
            for (unsigned i = 0; i < meshes.size(); i++) {
                const auto &s = meshes[i];
                auto &d = batch.meshes_[i];
                d.vbSize = uint64_t(s.vertexCount) * 32;
                const auto &payload = geometryData[i];
                d.ibSize = payload.indexSize();
                d.indexFormat = world_pack::narrowIndices(s.vertexCount)
                                    ? WGPUIndexFormat_Uint16
                                    : WGPUIndexFormat_Uint32;
                d.castsSun = s.castsSun;
                if (d.castsSun && !moving) {
                    d.casters.reach = s.reach;
                    if (page) {
                        d.casters.fixed = d.count;
                        d.casters.project(page->sun, compact_, d.first, d.count, true, false, pendingSun_);
                    } else d.shadowRecords = payload.records;
                }
                d.texture = s.texture;
                const size_t width = d.indexFormat == WGPUIndexFormat_Uint16 ? 2 : 4;
                if (payload.records.empty() || !d.ibSize || d.ibSize > maxBuffer || d.ibSize % 4)
                    return false;
                for (const auto &r : payload.records)
                    if (!r.indexCount || uint64_t(r.firstIndex) + r.indexCount > d.ibSize / width)
                        return false;
                d.vb = buffer(d.vbSize, WGPUBufferUsage_Vertex);
                d.ib = buffer(d.ibSize, WGPUBufferUsage_Index);
                if (!d.vb || !d.ib) {
                    return false;
                }
                wgpuQueueWriteBuffer(queue_, d.vb, 0, s.vertices, size_t(d.vbSize));
                wgpuQueueWriteBuffer(queue_, d.ib, 0,
                                     payload.indexData(),
                                     size_t(d.ibSize));
            }
            WGPUBindGroupEntry e0{};
            e0.binding = 0;
            e0.buffer = batch.instances_;
            e0.size = batch.storageBytes_;

            if (!moving && (!group(batch.group0_, 0, &e0, 1) ||
                            !resources::group(device_, contactPipeline_, batch.contactGroup0_, 0, &e0, 1)))
                return false;
            for (auto &t : batch.textures_) {
                WGPUBindGroupEntry e[8]{};
                for (unsigned i = 0; i < 8; i++)
                    e[i].binding = i;
                e[0].textureView = t.view;
                e[1].sampler = moving ? moving->sampler : sampler_;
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

            if (!moving && sunPipeline_ && !bindSun(batch))
                return false;
            {
                if (selectionBytes_ > render::selectionBudget)
                    return false;
                const uint64_t clusterBytes = uint64_t(allRecords.size()) * sizeof(geometry::Meshlet);
                batch.clusters_ = buffer(clusterBytes, WGPUBufferUsage_Storage);
                if (!batch.clusters_)
                    return false;
                wgpuQueueWriteBuffer(queue_, batch.clusters_, 0, allRecords.data(), size_t(clusterBytes));
                if (moving) {
                    moving_ = std::move(owned);
                    return true;
                }
                if (page && count && !bindDraws(batch, page->selector, std::move(jobs))) return false;
            }
            const auto used = batch.selectionBytes_;
            sunBatches_.reserve(batch.meshes_.size());
            pages_.push_back(std::move(owned));
            selectionBytes_ += used;
            return true;
        } catch (...) {
            return false;
        }
    }
    size_t batchCount() const noexcept { return pages_.size(); }
    // Submit commands using this page before updating its buffers.
    bool update(size_t batchIndex, const render::GroupedInstances &grouped,
                const geometry::ShadowProjection &sun, WGPUComputePipeline selector) {
        const auto count = grouped.size();
        if (!device_ || batchIndex >= pages_.size() ||
            count > 200000)
            return false;
        auto &batch = *pages_[batchIndex];
        if (batch.fixed)
            return false;
        try {
            Counts counts{};
            if (!grouped.page(batch.meshes_.size(), compact_, counts)) return false;
            if (uint64_t(count) * 32 > batch.storageBytes_) {
                unsigned capacity = 1;
                while (capacity < count)
                    capacity *= 2;
                const uint64_t storageBytes = uint64_t(capacity) * 32, idBytes = uint64_t(capacity) * 4;
                WGPUBuffer data = resources::buffer(device_, storageBytes, WGPUBufferUsage_Storage);
                WGPUBuffer id = resources::buffer(device_, 2 * idBytes, WGPUBufferUsage_Vertex);
                WGPUBindGroup mainGroup = nullptr, sunGroup = nullptr, contacts = nullptr;
                WGPUBindGroupEntry e{};
                e.binding = 0;
                e.buffer = data;
                e.size = storageBytes;
                bool ok = data && id && resources::group(device_, pipeline_, mainGroup, 0, &e, 1) &&
                          resources::group(device_, contactPipeline_, contacts, 0, &e, 1);
                if (ok && sunPipeline_)
                    ok = resources::group(device_, sunPipeline_, sunGroup, 0, &e, 1);
                if (!ok) {
                    if (contacts) wgpuBindGroupRelease(contacts);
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
                if (batch.contactGroup0_) wgpuBindGroupRelease(batch.contactGroup0_);
                batch.contactGroup0_ = contacts;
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
                batch.visible.ids.clear();
                batch.group0_ = mainGroup;
                batch.sunGroup0_ = sunGroup;
                batch.storageBytes_ = storageBytes;
                batch.idBytes_ = idBytes;
            } else if (count) {
                wgpuQueueWriteBuffer(queue_, batch.instances_, 0, compact_.data(), size_t(count) * 32);
            }
            bool repartition;
            std::vector<geometry::SelectionBatch<void>> jobs;
            if (!render::geometry_plan::preparePlacement(sun, compact_, counts, batch.meshes_, pendingSun_,
                                                          repartition, jobs)) return false;
            if (repartition) {
                if (batch.bundle_) wgpuRenderBundleRelease(batch.bundle_);
                batch.bundle_ = nullptr;
                batch.selection_.release();
                selectionBytes_ -= batch.selectionBytes_;
                batch.selectionBytes_ = 0;
                if (!jobs.empty() && !bindDraws(batch, selector, std::move(jobs))) return false;
                selectionBytes_ += batch.selectionBytes_;
            }
            return true;
        } catch (...) {
            return false;
        }
    }
    bool selectPlacement(size_t slot, const WorldScene &scene, const render::CropPulses &pulses,
                         render::GroupedInstances &grouped, const std::vector<std::string> &names) {
        if (slot >= pages_.size()) return false;
        auto &batch = *pages_[slot];
        if (batch.fixed || batch.meshes_.size() != names.size() ||
            grouped.size() * sizeof(render::WorldInstance) > batch.storageBytes_) return false;
        if (batch.bundle_) batch.selection_.updateMargins(batch.meshes_, names, pulses);
        auto &visible = batch.visible;
        if (!grouped.select(scene, names, pulses, visible, [&](size_t first, const auto *rows, size_t count) {
                wgpuQueueWriteBuffer(queue_, batch.instances_, first * sizeof(*rows), rows, count * sizeof(*rows));
            })) return false;
        if (visible.changed)
            wgpuQueueWriteBuffer(queue_, batch.ids_, batch.idBytes_, visible.ids.data(),
                                 visible.ids.size() * sizeof(uint32_t));
        return true;
    }
    // Reuse storage between frames. Each mesh may use any subrange of
    // the same compact upload, including an empty one after a camera cut.
    bool updateMoving(WGPUComputePipeline selector, const std::vector<render::WorldInstance> &rows,
                      const std::vector<render::InstanceBatch> &ranges) {
        movingVisible_ = false;
        if (!moving_ || !selector || rows.size() > 200000) return false;
        if (rows.empty()) return ranges.empty();
        auto &batch = *moving_;
        if (rows.size() > batch.capacity) {
            unsigned capacity = 256;
            while (capacity < rows.size()) capacity *= 2;
            std::vector<geometry::SelectionBatch<void>> jobs(batch.meshes_.size());
            for (size_t i = 0; i < jobs.size(); ++i) jobs[i].clusters = batch.meshes_[i].clusters;
            const uint64_t bytes = uint64_t(capacity) * sizeof(rows.front());
            auto data = resources::buffer(device_, bytes, WGPUBufferUsage_Storage);
            if (!data) return false;
            WGPUBindGroup group0 = nullptr;
            WGPUBindGroupEntry e{};
            e.buffer = data;
            e.size = bytes;
            if (!group(group0, 0, &e, 1)) {
                wgpuBufferRelease(data);
                return false;
            }
            batch.selection_.release();
            batch.capacity = 0;
            selectionBytes_ -= batch.selectionBytes_;
            batch.selectionBytes_ = 0;
            if (!batch.selection_.initProps(device_, selector, batch.clusters_, data, std::move(jobs),
                                            render::selectionBudget - selectionBytes_, capacity)) {
                wgpuBindGroupRelease(group0);
                wgpuBufferRelease(data);
                return false;
            }
            if (batch.group0_) wgpuBindGroupRelease(batch.group0_);
            if (batch.instances_) wgpuBufferRelease(batch.instances_);
            batch.instances_ = data;
            batch.group0_ = group0;
            batch.capacity = capacity;
            batch.selectionBytes_ = batch.selection_.scratch();
            selectionBytes_ += batch.selectionBytes_;
        }
        if (!batch.selection_.updateCover(batch.meshes_, ranges, uint32_t(rows.size()))) return false;
        wgpuQueueWriteBuffer(queue_, batch.instances_, 0, rows.data(), rows.size() * sizeof(rows.front()));
        movingVisible_ = true;
        return true;
    }
    bool select(WGPUCommandEncoder encoder, const geometry::View &view) {
        if (!device_ || !encoder)
            return false;
        for (auto &page : pages_)
            if (page->bundle_ && !page->selection_.record(encoder, queue_, view))
                return false;
        return !movingVisible_ || moving_->selection_.record(encoder, queue_, view);
    }
    // Mutable pages already uploaded their camera IDs during placement.
    void contacts(WGPURenderPassEncoder pass, const WorldScene &scene) {
        const render::InstanceView view(scene);
        bool bound = false;
        for (auto &page : pages_) {
            auto &visible = page->visible;
            if (page->fixed) page->contacts.select(view, visible);
            if (visible.ids.empty()) continue;
            if (page->fixed && visible.changed)
                wgpuQueueWriteBuffer(queue_, page->ids_, page->idBytes_, visible.ids.data(),
                                     visible.ids.size() * sizeof(uint32_t));
            if (!bound) {
                wgpuRenderPassEncoderSetPipeline(pass, contactPipeline_);
                wgpuRenderPassEncoderSetBindGroup(pass, 1, contactGroup1_, 0, nullptr);
                bound = true;
            }
            wgpuRenderPassEncoderSetBindGroup(pass, 0, page->contactGroup0_, 0, nullptr);
            wgpuRenderPassEncoderSetVertexBuffer(pass, 0, page->ids_, page->idBytes_, page->idBytes_);
            wgpuRenderPassEncoderDraw(pass, 6, uint32_t(visible.ids.size()), 0, 0);
        }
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
        for (auto &page : pages_)
            if (page->bundle_) wgpuRenderPassEncoderExecuteBundles(pass, 1, &page->bundle_);
        if (movingVisible_) {
            const auto &batch = *moving_;
            wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
            wgpuRenderPassEncoderSetBindGroup(pass, 0, batch.group0_, 0, nullptr);
            wgpuRenderPassEncoderSetBindGroup(pass, 1, group1_, 0, nullptr);
            wgpuRenderPassEncoderSetBindGroup(pass, 2, batch.textures_[0].group, 0, nullptr);
            wgpuRenderPassEncoderSetBindGroup(pass, 3, group3_, 0, nullptr);
            for (size_t i = 0; i < batch.meshes_.size(); ++i) {
                const auto &m = batch.meshes_[i];
                if (m.job == SIZE_MAX) continue;
                wgpuRenderPassEncoderSetVertexBuffer(pass, 0, m.vb, 0, m.vbSize);
                wgpuRenderPassEncoderSetIndexBuffer(pass, m.ib, m.indexFormat, 0, m.ibSize);
                if (!batch.selection_.encodeProps(pass, m.job)) return false;
            }
        }
        return true;
    }
    // The enclosing command buffer must be submitted before changing sunVP again.
    geometry::ShadowRegion pendingSun() const { return pendingSun_; }
    void sunSubmitted() { pendingSun_ = {}; }
    bool prepareSun(const char *sunFragment, const float *sunVP, const char *screenVS, const char *resetPS) {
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
        desc.info.vertex_input_state = {};
        desc.info.depth_stencil_state.compare_op = SDL_GPU_COMPAREOP_ALWAYS;
        const auto vertex = resources::shader(device_, screenVS);
        const auto fragment = resources::shader(device_, resetPS);
        if (vertex && fragment)
            resetSun_ = createPipeline(device_, desc.info, vertex, "screenVS", fragment, "resetSunPS");
        if (vertex) wgpuShaderModuleRelease(vertex);
        if (fragment) wgpuShaderModuleRelease(fragment);
        if (!sunPipeline_ || !resetSun_) {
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
    bool encodeSun(WGPURenderPassEncoder pass, const render::ShadowPass &plan) {
        if (!device_ || !sunPipeline_ || !pass || plan.empty())
            return false;
        if (!plan.clear) {
            wgpuRenderPassEncoderSetScissorRect(pass, plan.region.left, plan.region.top, plan.width(), plan.height());
            wgpuRenderPassEncoderSetPipeline(pass, resetSun_);
            wgpuRenderPassEncoderDraw(pass, 3, 1, 0, 0);
        }
        wgpuRenderPassEncoderSetPipeline(pass, sunPipeline_);
        wgpuRenderPassEncoderSetBindGroup(pass, 1, sunGroup1_, 0, nullptr);
        for (auto &page : pages_) {
            render::geometry_plan::residentCasters(page->meshes_, plan, sunIds_, sunBatches_);
            if (sunIds_.empty()) continue;
            const size_t bytes = sunIds_.size() * sizeof(uint32_t);
            if (bytes > page->idBytes_) return false;
            wgpuQueueWriteBuffer(queue_, page->ids_, 0, sunIds_.data(), bytes);
            page->drawSun(pass, sunBatches_);
        }
        return true;
    }
    void release() noexcept {
        releaseSun();

        pendingSun_ = {};
        moving_.reset();
        movingVisible_ = false;
        pages_.clear();
        selectionBytes_ = 0;
        if (contactGroup1_) wgpuBindGroupRelease(contactGroup1_);
        if (contactPipeline_) wgpuRenderPipelineRelease(contactPipeline_);
        contactGroup1_ = nullptr;
        contactPipeline_ = nullptr;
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
