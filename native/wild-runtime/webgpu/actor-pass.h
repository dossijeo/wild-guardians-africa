#pragma once
#include "actor-catalog.h"
#include "../actor-assets.h"
#include "../terrain-pipeline.h"
#include "../actor-uniform.h"
#include "../actor-composition.h"
#include "../actor-pipeline.h"
#include "../world-composition.h"
#include "pipeline.h"
#include "pass-resources.h"
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <vector>
namespace wild::webgpu {
using ActorContact = wild::render::WorldInstance;
using ActorDraw = wild::render::ActorDraw;
class ActorPass {
    struct Image {
        WGPUTexture tex = nullptr;
        WGPUTextureView view = nullptr;
    };
    struct Model {
        WGPUBuffer vb = nullptr, ib = nullptr, palette = nullptr;
        WGPUBindGroup paletteGroup[2]{}, facePalette[2]{};
        WGPUBuffer deltas = nullptr;
        size_t deltaBytes = 0;
        std::vector<std::array<WGPUBindGroup, 2>> faceMaterials;
        std::vector<Image> images;
        std::vector<std::array<WGPUBindGroup, 2>> materialGroups;
        struct Mesh {
            unsigned vo, io, vertices, indices, material, maxJoint;
        };
        std::vector<Mesh> meshes;
        ~Model() {
            for (auto &g : faceMaterials)
                for (auto x : g)
                    if (x)
                        wgpuBindGroupRelease(x);
            for (auto g : facePalette)
                if (g)
                    wgpuBindGroupRelease(g);
            if (deltas)
                wgpuBufferRelease(deltas);
            for (auto &g : materialGroups)
                for (auto x : g)
                    if (x)
                        wgpuBindGroupRelease(x);
            for (auto g : paletteGroup)
                if (g)
                    wgpuBindGroupRelease(g);
            for (auto &i : images) {
                if (i.view)
                    wgpuTextureViewRelease(i.view);
                if (i.tex)
                    wgpuTextureRelease(i.tex);
            }
            if (vb)
                wgpuBufferRelease(vb);
            if (ib)
                wgpuBufferRelease(ib);
            if (palette)
                wgpuBufferRelease(palette);
        }
    };
    struct DrawSlot {

        WGPUBindGroup viewGroup[2]{}, sceneGroup[2]{};
        WGPUBuffer faceBuffer = nullptr;
        WGPUBindGroup faceView[2]{}, faceScene[2]{};
        ~DrawSlot() {
            for (auto x : faceView)
                if (x)
                    wgpuBindGroupRelease(x);
            for (auto x : faceScene)
                if (x)
                    wgpuBindGroupRelease(x);
            if (faceBuffer)
                wgpuBufferRelease(faceBuffer);
            for (auto x : viewGroup)
                if (x)
                    wgpuBindGroupRelease(x);
            for (auto x : sceneGroup)
                if (x)
                    wgpuBindGroupRelease(x);
        }
    };
    // Fixed pages keep bind groups valid when new actors appear. Both uniforms
    // use the portable 256-byte alignment, with one upload per changed page.
    static constexpr size_t pageSize = 64, stride = 512;
    using Page = std::array<unsigned char, pageSize * stride>;
    Page staging_{};
    std::vector<WGPUBuffer> pages_;
    WGPURenderPipeline contact_ = nullptr;
    WGPUBindGroup empty_ = nullptr, contactCamera_ = nullptr;
    WGPUBuffer disks_ = nullptr;
    size_t diskCapacity_ = 0;
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vs_ = nullptr, ps_ = nullptr;
    WGPURenderPipeline pipes_[2]{}, facePipes_[2]{};
    WGPUShaderModule speaking_ = nullptr;
    std::string speakingSource_;
    WGPUTextureFormat format_ = WGPUTextureFormat_Undefined;
    WGPUBindGroup liveFaceGroups_[2]{};
    WGPUBuffer camera_ = nullptr, scene_ = nullptr;
    WGPUSampler sampler_ = nullptr;
    WGPUTextureView day_ = nullptr, night_ = nullptr, shadow_ = nullptr;
    WGPUSampler sky_ = nullptr, shadowSampler_ = nullptr;
    std::array<std::unique_ptr<Model>, std::size(actorNames)> models_{};
    std::vector<std::unique_ptr<DrawSlot>> slots_;
    WGPUBuffer liveBones_ = nullptr;
    WGPUBindGroup liveGroups_[2]{};
    size_t liveCapacity_ = 0, liveSize_ = 0;
    bool stream(WGPUBuffer buffer, const ActorStream &s) {
        size_t off = 0;
        for (auto a : s.slices) {
            if (!a.data || !a.length || (a.length & 3) || off > s.bytes || a.length > s.bytes - off)
                return false;
            wgpuQueueWriteBuffer(queue_, buffer, off, a.data, a.length);
            off += a.length;
        }
        return off == s.bytes;
    }
    bool texture(Image &out, ActorImage i, bool srgb, bool supportsBC) {
        if (!i.pixels || !i.width || !i.height || i.width > 4096 || i.height > 4096)
            return false;
        std::vector<uint8_t> scratch;
        if (i.needsExpansion(supportsBC))
            i = i.expanded(scratch);
        const unsigned levels = i.bc7 ? i.mipLevels() : 1;
        WGPUTextureFormat fmt = srgb ? WGPUTextureFormat_RGBA8UnormSrgb : WGPUTextureFormat_RGBA8Unorm;
        if (i.bc7)
            fmt = srgb ? WGPUTextureFormat_BC7RGBAUnormSrgb : WGPUTextureFormat_BC7RGBAUnorm;
        out.tex = resources::texture(device_, fmt, i.width, i.height,
                                     WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst, levels);
        if (!out.tex || !(out.view = wgpuTextureCreateView(out.tex, nullptr)))
            return false;
        WGPUImageCopyTexture dst{};
        dst.texture = out.tex;
        dst.aspect = WGPUTextureAspect_All;
        WGPUTextureDataLayout layout{};
        wild::texture::Level level{i.width, i.height};
        if (i.bc7) {
            auto *data = i.pixels;
            for (unsigned mip = 0; mip < levels; ++mip, level = level.next()) {
                dst.mipLevel = mip;
                layout.bytesPerRow = uint32_t(level.row());
                layout.rowsPerImage = level.rows();
                // WebGPU copies use the physical block extent, including 2x2 and 1x1.
                WGPUExtent3D size{(level.width + 3u) & ~3u, level.rows() * 4, 1};
                wgpuQueueWriteTexture(queue_, &dst, data, level.bytes(), &layout, &size);
                data += level.bytes();
            }
        } else {
            layout.bytesPerRow = i.width * 4;
            layout.rowsPerImage = i.height;
            WGPUExtent3D size{i.width, i.height, 1};
            wgpuQueueWriteTexture(queue_, &dst, i.pixels,
                                  size_t(i.width) * i.height * 4, &layout, &size);
        }
        return true;
    }
    bool prepareLive(const std::vector<float> &bones) {
        constexpr size_t limit = 128u * 1024u * 1024u / sizeof(float);
        if (bones.empty() || (bones.size() % 4) || bones.size() > limit)
            return false;
        for (float v : bones)
            if (!std::isfinite(v))
                return false;
        if (bones.size() > liveCapacity_) {
            size_t capacity = 4;
            while (capacity < bones.size())
                capacity *= 2;
            WGPUBuffer data = resources::buffer(device_, capacity * sizeof(float), WGPUBufferUsage_Storage);
            WGPUBindGroup groups[2]{};
            WGPUBindGroupEntry e{};
            e.binding = 0;
            e.buffer = data;
            e.size = capacity * sizeof(float);
            bool ok = data && resources::group(device_, pipes_[0], groups[0], 0, &e, 1) &&
                      resources::group(device_, pipes_[1], groups[1], 0, &e, 1);
            if (!ok) {
                for (auto g : groups)
                    if (g)
                        wgpuBindGroupRelease(g);
                if (data)
                    wgpuBufferRelease(data);
                return false;
            }
            wgpuQueueWriteBuffer(queue_, data, 0, bones.data(), bones.size() * sizeof(float));
            for (auto &g : liveFaceGroups_) {
                if (g)
                    wgpuBindGroupRelease(g);
                g = nullptr;
            }
            for (auto g : liveGroups_)
                if (g)
                    wgpuBindGroupRelease(g);
            if (liveBones_)
                wgpuBufferRelease(liveBones_);
            liveBones_ = data;
            liveGroups_[0] = groups[0];
            liveGroups_[1] = groups[1];
            liveCapacity_ = capacity;
        } else
            wgpuQueueWriteBuffer(queue_, liveBones_, 0, bones.data(), bones.size() * sizeof(float));
        liveSize_ = bones.size();
        return true;
    }
    bool validLive(const ActorDraw &d, size_t floats) const {
        const auto &m = models_[d.model]->meshes[d.mesh];
        const auto &p = d.pose;
        if (!std::isfinite(p.timing[2]) || !std::isfinite(p.timing[3]) || !std::isfinite(p.mouth))
            return false;
        const uint64_t index = p.offsets[2] == 1u ? p.offsets[3] : m.maxJoint;
        auto fits = [&](uint32_t base) { return (uint64_t(base) + index * 4 + 4) * 4 <= floats; };
        if (!fits(p.offsets[0]) || !fits(p.offsets[1]) ||
            (p.timing[2] > 0 && (!fits(p.offsets2[0]) || !fits(p.offsets2[1]))))
            return false;
        const uint64_t bytes = uint64_t(floats) * 4;
        if (p.mouth > 0 && uint64_t(p.offsets[3]) + uint64_t(m.vertices) * 24 > bytes)
            return false;
        if (p.timing[3] < 0 && uint64_t(p.offsets[3]) + uint64_t(m.vertices) * 96 > bytes)
            return false;
        return true;
    }
    bool ensureFacePipelines() {
        if (facePipes_[0] && facePipes_[1])
            return true;
        if (!speaking_)
            speaking_ = resources::shader(device_, speakingSource_.c_str());
        if (!speaking_)
            return false;
        for (unsigned i = 0; i < 2; i++) {
            auto d = wild::actors::description(format_ == WGPUTextureFormat_BGRA8Unorm
                                                   ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                   : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM,
                                               i != 0);
            facePipes_[i] = createPipeline(device_, d.info, speaking_, "speakingVS", ps_, "actorPS");
            if (!facePipes_[i]) {
                for (auto &p : facePipes_) {
                    if (p)
                        wgpuRenderPipelineRelease(p);
                    p = nullptr;
                }
                return false;
            }
        }
        return true;
    }
    bool faceSlot(size_t i) {
        auto &slot = *slots_[i];
        if (slot.faceBuffer)
            return true;
        WGPUBuffer data = resources::buffer(device_, sizeof(GuardianFacialPose), WGPUBufferUsage_Uniform);
        WGPUBindGroup view[2]{}, scene[2]{};
        bool ok = !!data;
        const size_t page = i / pageSize, offset = (i % pageSize) * stride;
        for (unsigned p = 0; ok && p < 2; p++) {
            WGPUBindGroupEntry v[3]{};
            v[0].binding = 0;
            v[0].buffer = camera_;
            v[0].size = 64;
            v[1].binding = 1;
            v[1].buffer = pages_[page];
            v[1].offset = offset;
            v[1].size = sizeof(wild::actors::Pose);
            v[2].binding = 2;
            v[2].buffer = data;
            v[2].size = sizeof(GuardianFacialPose);
            WGPUBindGroupEntry f[2]{};
            f[0].binding = 0;
            f[0].buffer = scene_;
            f[0].size = sizeof(wild::WorldScene);
            f[1].binding = 1;
            f[1].buffer = pages_[page];
            f[1].offset = offset + 256;
            f[1].size = sizeof(wild::actors::Material);
            ok = resources::group(device_, facePipes_[p], view[p], 1, v, 3) &&
                 resources::group(device_, facePipes_[p], scene[p], 3, f, 2);
        }
        if (!ok) {
            for (auto x : view)
                if (x)
                    wgpuBindGroupRelease(x);
            for (auto x : scene)
                if (x)
                    wgpuBindGroupRelease(x);
            if (data)
                wgpuBufferRelease(data);
            return false;
        }
        slot.faceBuffer = data;
        for (unsigned p = 0; p < 2; p++) {
            slot.faceView[p] = view[p];
            slot.faceScene[p] = scene[p];
        }
        return true;
    }
    bool faceLive() {
        if (liveFaceGroups_[0] && liveFaceGroups_[1])
            return true;
        const auto &m = *models_[guardianId];
        WGPUBindGroup groups[2]{};
        WGPUBindGroupEntry e[2]{};
        e[0].binding = 0;
        e[0].buffer = liveBones_;
        e[0].size = liveCapacity_ * sizeof(float);
        e[1].binding = 1;
        e[1].buffer = m.deltas;
        e[1].size = m.deltaBytes;
        bool ok = liveBones_ && m.deltas;
        for (unsigned i = 0; ok && i < 2; i++)
            ok = resources::group(device_, facePipes_[i], groups[i], 0, e, 2);
        if (!ok) {
            for (auto g : groups)
                if (g)
                    wgpuBindGroupRelease(g);
            return false;
        }
        liveFaceGroups_[0] = groups[0];
        liveFaceGroups_[1] = groups[1];
        return true;
    }
    bool slot() {
        auto s = std::make_unique<DrawSlot>();
        const auto page = slots_.size() / pageSize, offset = (slots_.size() % pageSize) * stride;
        if (page == pages_.size()) {
            pages_.reserve(page + 1);
            auto buffer = resources::buffer(device_, sizeof(Page), WGPUBufferUsage_Uniform);
            if (!buffer)
                return false;
            pages_.push_back(buffer);
        }
        for (unsigned i = 0; i < 2; i++) {
            WGPUBindGroupEntry view[2]{};
            view[0].binding = 0;
            view[0].buffer = camera_;
            view[0].size = 64;
            view[1].binding = 1;
            view[1].buffer = pages_[page];
            view[1].offset = offset;
            view[1].size = sizeof(wild::actors::Pose);
            WGPUBindGroupEntry scene[2]{};
            scene[0].binding = 0;
            scene[0].buffer = scene_;
            scene[0].size = sizeof(wild::WorldScene);
            scene[1].binding = 1;
            scene[1].buffer = pages_[page];
            scene[1].offset = offset + 256;
            scene[1].size = sizeof(wild::actors::Material);
            if (!resources::group(device_, pipes_[i], s->viewGroup[i], 1, view, 2) ||
                !resources::group(device_, pipes_[i], s->sceneGroup[i], 3, scene, 2))
                return false;
        }
        slots_.push_back(std::move(s));
        return true;
    }

  public:
    ActorPass() = default;
    ActorPass(const ActorPass &) = delete;
    ActorPass &operator=(const ActorPass &) = delete;
    ActorPass(ActorPass &&) = delete;
    ActorPass &operator=(ActorPass &&) = delete;
    ~ActorPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat fmt, const char *vs, const char *ps, const char *diskVS,
              const char *diskPS, WGPUTextureView day, WGPUTextureView night, WGPUSampler sky,
              WGPUTextureView shadow, WGPUSampler shadowSampler, const char *speakingVS) {
        static_assert(sizeof(wild::actors::Pose) == 224 && sizeof(wild::actors::Material) == 48 &&
                          sizeof(wild::WorldScene) == 576,
                      "WGSL uniforms");
        if (device_ || !dev || !vs || !*vs || !ps || !*ps || !speakingVS || !*speakingVS || !day || !night ||
            !sky || !shadow || !shadowSampler ||
            (fmt != WGPUTextureFormat_BGRA8Unorm && fmt != WGPUTextureFormat_RGBA8Unorm))
            return false;
        device_ = dev;
        format_ = fmt;
        try {
            speakingSource_ = speakingVS;
        } catch (...) {
            release();
            return false;
        }
        day_ = day;
        night_ = night;
        sky_ = sky;
        shadow_ = shadow;
        shadowSampler_ = shadowSampler;
        queue_ = wgpuDeviceGetQueue(dev);
        vs_ = resources::shader(dev, vs);
        ps_ = resources::shader(dev, ps);
        if (!queue_ || !vs_ || !ps_) {
            release();
            return false;
        }
        for (unsigned i = 0; i < 2; i++) {
            auto desc = wild::actors::description(fmt == WGPUTextureFormat_BGRA8Unorm
                                                      ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                      : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM,
                                                  i != 0);
            pipes_[i] = createPipeline(dev, desc.info, vs_, "actorVS", ps_, "actorPS");
            if (!pipes_[i]) {
                release();
                return false;
            }
        }
        camera_ = resources::buffer(dev, 64, WGPUBufferUsage_Uniform);
        scene_ = resources::buffer(dev, sizeof(wild::WorldScene), WGPUBufferUsage_Uniform);
        WGPUSamplerDescriptor d{};
        d.addressModeU = d.addressModeV = d.addressModeW = WGPUAddressMode_ClampToEdge;
        d.minFilter = d.magFilter = WGPUFilterMode_Linear;
        d.mipmapFilter = WGPUMipmapFilterMode_Linear;
        d.lodMaxClamp = 16;
        d.maxAnisotropy = 1;
        sampler_ = wgpuDeviceCreateSampler(dev, &d);
        auto desc = wild::terrain::description(fmt == WGPUTextureFormat_BGRA8Unorm
                                                   ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                   : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
        wild::terrain::contacts(desc);
        auto v = resources::shader(dev, diskVS), p = resources::shader(dev, diskPS);
        if (v && p)
            contact_ = createPipeline(dev, desc.info, v, "shadowVS", p, "shadowPS");
        if (v)
            wgpuShaderModuleRelease(v);
        if (p)
            wgpuShaderModuleRelease(p);
        WGPUBindGroupEntry binding{};
        binding.buffer = camera_;
        binding.size = 64;
        if (!camera_ || !scene_ || !sampler_ || !contact_ ||
            !resources::group(dev, contact_, empty_, 0, nullptr, 0) ||
            !resources::group(dev, contact_, contactCamera_, 1, &binding, 1)) {
            release();
            return false;
        }
        return true;
    }
    bool upload(unsigned id, const ActorPackage &p, const ActorUpload &u, const uint8_t *deltas = nullptr,
                size_t deltaBytes = 0) {
        if (!device_ || id >= models_.size() || p.meshes.empty() || p.materials.empty() ||
            !u.vertices.bytes || !u.indices.bytes || !u.matrices.bytes || u.vertices.bytes > 0x7ffffffcu ||
            u.indices.bytes > 0x7ffffffcu || u.matrices.bytes > 0x7ffffffcu)
            return false;
        if ((deltas || deltaBytes) && (id != guardianId || !deltas || !deltaBytes || (deltaBytes % 4) ||
                                       deltaBytes > 128u * 1024u * 1024u))
            return false;
        try {
            auto m = std::make_unique<Model>();
            m->vb = resources::buffer(device_, u.vertices.bytes, WGPUBufferUsage_Vertex);
            m->ib = resources::buffer(device_, u.indices.bytes, WGPUBufferUsage_Index);
            m->palette = resources::buffer(device_, u.matrices.bytes, WGPUBufferUsage_Storage);
            if (!m->vb || !m->ib || !m->palette || !stream(m->vb, u.vertices) || !stream(m->ib, u.indices) ||
                !stream(m->palette, u.matrices))
                return false;
            for (const auto &mesh : p.meshes) {
                if (mesh.material >= p.materials.size() ||
                    uint64_t(mesh.vertexOffset) + uint64_t(mesh.vertices) * 60 > u.vertices.bytes ||
                    uint64_t(mesh.indexOffset) + uint64_t(mesh.indices) * 4 > u.indices.bytes)
                    return false;
                // The shared WGA reader validated every joint against this skeleton.
                // Require room for the entire palette instead of scanning vertices again.
                if (p.clips.empty() || p.clips.front().bones.empty())
                    return false;
                const auto maxJoint = unsigned(p.clips.front().bones.size() - 1);
                m->meshes.push_back({mesh.vertexOffset, mesh.indexOffset, mesh.vertices, mesh.indices,
                                     mesh.material, maxJoint});
            }
            for (const auto &mat : p.materials) {
                if (mat.alpha < 0 || mat.alpha > 2)
                    return false;
                for (int idx : {mat.albedo, mat.normal, mat.metallicRoughness})
                    if (idx < 0 || idx >= int(u.images.size()))
                        return false;
            }
            for (unsigned pipe = 0; pipe < 2; pipe++) {
                WGPUBindGroupEntry e{};
                e.binding = 0;
                e.buffer = m->palette;
                e.size = u.matrices.bytes;
                if (!resources::group(device_, pipes_[pipe], m->paletteGroup[pipe], 0, &e, 1))
                    return false;
            }
            if (deltas) {
                if (!ensureFacePipelines())
                    return false;
                m->deltas = resources::buffer(device_, deltaBytes, WGPUBufferUsage_Storage);
                m->deltaBytes = deltaBytes;
                if (!m->deltas)
                    return false;
                wgpuQueueWriteBuffer(queue_, m->deltas, 0, deltas, deltaBytes);
                for (unsigned pipe = 0; pipe < 2; pipe++) {
                    WGPUBindGroupEntry e[2]{};
                    e[0].binding = 0;
                    e[0].buffer = m->palette;
                    e[0].size = u.matrices.bytes;
                    e[1].binding = 1;
                    e[1].buffer = m->deltas;
                    e[1].size = deltaBytes;
                    if (!resources::group(device_, facePipes_[pipe], m->facePalette[pipe], 0, e, 2))
                        return false;
                }
                m->faceMaterials.resize(p.materials.size());
            }
            // Preparation has already bound the shared identity maps.
            const bool supportsBC = wgpuDeviceHasFeature(device_, WGPUFeatureName_TextureCompressionBC);
            m->materialGroups.resize(p.materials.size());
            m->images.resize(u.images.size() * 2);
            for (size_t n = 0; n < p.materials.size(); n++) {
                const auto &a = p.materials[n];
                int refs[3] = {a.albedo, a.normal, a.metallicRoughness};
                size_t imageIndex[3]{};
                for (unsigned k = 0; k < 3; k++) {
                    const size_t index = size_t(refs[k]);
                    imageIndex[k] = index * 2 + (k == 0 ? 1 : 0);
                    Image &image = m->images[imageIndex[k]];
                    if (!image.view && !texture(image, u.images[index], k == 0, supportsBC))
                        return false;
                }
                for (unsigned pipe = 0; pipe < 2; pipe++) {
                    WGPUBindGroupEntry e[12]{};
                    for (unsigned j = 0; j < 12; j++)
                        e[j].binding = j;
                    e[0].textureView = m->images[imageIndex[0]].view;
                    e[1].sampler = sampler_;
                    e[2].textureView = shadow_;
                    e[3].sampler = shadowSampler_;
                    e[4].textureView = day_;
                    e[5].sampler = sky_;
                    e[6].textureView = night_;
                    e[7].sampler = sky_;
                    e[8].textureView = m->images[imageIndex[1]].view;
                    e[9].sampler = sampler_;
                    e[10].textureView = m->images[imageIndex[2]].view;
                    e[11].sampler = sampler_;
                    if (!resources::group(device_, pipes_[pipe], m->materialGroups[n][pipe], 2, e, 12))
                        return false;
                    if (deltas &&
                        !resources::group(device_, facePipes_[pipe], m->faceMaterials[n][pipe], 2, e, 12))
                        return false;
                }
            }
            if (id == guardianId)
                for (auto &g : liveFaceGroups_) {
                    if (g)
                        wgpuBindGroupRelease(g);
                    g = nullptr;
                }
            models_[id] = std::move(m);
            return true;
        } catch (...) {
            return false;
        }
    }
    bool uploadAndDrawContacts(WGPURenderPassEncoder pass, const wild::WorldScene &scene, const float *vp,
                const std::vector<ActorDraw> &draws, const std::vector<ActorContact> &contacts,
                bool contactsChanged, bool changed,
                const std::vector<float> &bones, size_t worldCount, size_t worldBones) {
        if (worldBones > bones.size() || worldBones % 4 || worldCount > draws.size() || !device_ || !pass ||
            !vp || draws.size() > 65536)
            return false;
        for (unsigned i = 0; i < 16; i++)
            if (!std::isfinite(vp[i]))
                return false;
        for (const auto &d : draws)
            if (d.model >= models_.size() || !models_[d.model] || d.mesh >= models_[d.model]->meshes.size())
                return false;
        static_assert(sizeof(GuardianFacialPose) == 272, "FacialPose WGSL layout");
        bool facialLive = false;
        for (const auto &d : draws)
            if (d.face) {
                if (d.model != guardianId || !models_[d.model]->deltas || d.face->count > 16)
                    return false;
                const auto &m = *models_[d.model];
                const auto &mesh = m.meshes[d.mesh];
                for (unsigned t = 0; t < d.face->count; t++)
                    if (!std::isfinite(d.face->targets[t].weight) || d.face->targets[t].offset % 4 ||
                        uint64_t(d.face->targets[t].offset) + uint64_t(mesh.vertices) * 24 > m.deltaBytes)
                        return false;
                facialLive = facialLive || d.live;
            }
        bool needsLive = false;
        for (const auto &d : draws)
            if (d.live) {
                needsLive = true;
                if (!validLive(d, bones.size()))
                    return false;
            }
        // A paused world keeps its live poses in place. The independent
        // tutorial clock owns only the tail of the shared palette.
        if (needsLive) {
            if (changed || !liveBones_ || liveSize_ != bones.size()) {
                if (!prepareLive(bones))
                    return false;
            } else if (bones.size() > worldBones) {
                for (size_t i = worldBones; i < bones.size(); ++i)
                    if (!std::isfinite(bones[i]))
                        return false;
                wgpuQueueWriteBuffer(queue_, liveBones_, worldBones * sizeof(float),
                                     bones.data() + worldBones, (bones.size() - worldBones) * sizeof(float));
            }
        }
        try {
            while (slots_.size() < draws.size())
                if (!slot())
                    return false;
        } catch (...) {
            return false;
        }
        try {
            for (size_t i = 0; i < draws.size(); i++)
                if (draws[i].face && !faceSlot(i))
                    return false;
        } catch (...) {
            return false;
        }
        if (facialLive && !faceLive())
            return false;
        for (size_t i = changed ? 0 : worldCount; i < draws.size(); i++)
            if (draws[i].face)
                wgpuQueueWriteBuffer(queue_, slots_[i]->faceBuffer, 0, draws[i].face,
                                     sizeof(GuardianFacialPose));
        wgpuQueueWriteBuffer(queue_, camera_, 0, vp, 64);
        wgpuQueueWriteBuffer(queue_, scene_, 0, &scene, sizeof(scene));
        // A paused tutorial still animates. Upload only its trailing slots
        // without rewriting the world palettes or touching the contact disks.
        for (size_t first = changed ? 0 : worldCount; first < draws.size();) {
            const size_t pageOffset = first % pageSize;
            const size_t used = std::min(pageSize - pageOffset, draws.size() - first);
            for (size_t n = 0; n < used; ++n) {
                const auto &d = draws[first + n];
                auto *dst = staging_.data() + n * stride;
                std::memcpy(dst, &d.pose, sizeof(d.pose));
                std::memcpy(dst + 256, &d.material, sizeof(d.material));
            }
            wgpuQueueWriteBuffer(queue_, pages_[first / pageSize], pageOffset * stride, staging_.data(),
                                 used * stride);
            first += used;
        }
        if (contactsChanged) {
            if (contacts.size() > diskCapacity_) {
                auto count = std::max(contacts.size(), diskCapacity_ * 2 + 16);
                auto next = resources::buffer(device_, count * sizeof(ActorContact), WGPUBufferUsage_Vertex);
                if (!next)
                    return false;
                if (disks_)
                    wgpuBufferRelease(disks_);
                disks_ = next;
                diskCapacity_ = count;
            }
            if (!contacts.empty())
                wgpuQueueWriteBuffer(queue_, disks_, 0, contacts.data(),
                                     contacts.size() * sizeof(ActorContact));
        }
        if (!contacts.empty()) {
            wgpuRenderPassEncoderSetPipeline(pass, contact_);
            wgpuRenderPassEncoderSetBindGroup(pass, 0, empty_, 0, nullptr);
            wgpuRenderPassEncoderSetBindGroup(pass, 1, contactCamera_, 0, nullptr);
            wgpuRenderPassEncoderSetVertexBuffer(pass, 0, disks_, 0, contacts.size() * sizeof(ActorContact));
            wgpuRenderPassEncoderDraw(pass, 6, contacts.size(), 0, 0);
        }
        return true;
    }
    // Both ranges share the uploaded resources of this command buffer.
    bool drawRange(WGPURenderPassEncoder pass, const std::vector<ActorDraw> &draws, size_t first,
                   size_t end, const size_t *order = nullptr) {
        if (end > draws.size() || end > slots_.size() || first > end)
            return false;
        WGPURenderPipeline bound = nullptr;
        for (auto layer : wild::render::materialOrder) {
            const bool blend = layer == wild::render::MaterialPass::blended;
            for (size_t j = first; j < end; ++j) {
                const auto i = order ? order[j] : j;
                if (i >= draws.size()) return false;
                const auto &d = draws[i];
                const auto &m = *models_[d.model];
                const auto &mesh = m.meshes[d.mesh];
                if (d.blended != blend)
                    continue;
                const bool facial = d.face != nullptr;
                const auto next = facial ? facePipes_[blend] : pipes_[blend];
                if (next != bound) {
                    wgpuRenderPassEncoderSetPipeline(pass, next);
                    bound = next;
                }
                wgpuRenderPassEncoderSetBindGroup(
                    pass, 0,
                    facial ? (d.live ? liveFaceGroups_[blend] : m.facePalette[blend])
                           : (d.live ? liveGroups_[blend] : m.paletteGroup[blend]),
                    0, nullptr);
                wgpuRenderPassEncoderSetBindGroup(
                    pass, 1, facial ? slots_[i]->faceView[blend] : slots_[i]->viewGroup[blend], 0, nullptr);
                wgpuRenderPassEncoderSetBindGroup(pass, 2,
                                                  facial ? m.faceMaterials[mesh.material][blend]
                                                         : m.materialGroups[mesh.material][blend],
                                                  0, nullptr);
                wgpuRenderPassEncoderSetBindGroup(
                    pass, 3, facial ? slots_[i]->faceScene[blend] : slots_[i]->sceneGroup[blend], 0, nullptr);
                wgpuRenderPassEncoderSetVertexBuffer(pass, 0, m.vb, mesh.vo, uint64_t(mesh.vertices) * 60);
                wgpuRenderPassEncoderSetIndexBuffer(pass, m.ib, WGPUIndexFormat_Uint32, mesh.io,
                                                    uint64_t(mesh.indices) * 4);
                wgpuRenderPassEncoderDrawIndexed(pass, mesh.indices, 1, 0, 0, 0);
            }
        }
        return true;
    }
    void release() noexcept {
        slots_.clear();
        for (auto &g : liveFaceGroups_) {
            if (g)
                wgpuBindGroupRelease(g);
            g = nullptr;
        }
        for (auto &g : liveGroups_) {
            if (g)
                wgpuBindGroupRelease(g);
            g = nullptr;
        }
        if (liveBones_)
            wgpuBufferRelease(liveBones_);
        liveBones_ = nullptr;
        liveCapacity_ = liveSize_ = 0;
        for (auto page : pages_)
            wgpuBufferRelease(page);
        pages_.clear();
        if (disks_)
            wgpuBufferRelease(disks_);
        if (empty_)
            wgpuBindGroupRelease(empty_);
        if (contactCamera_)
            wgpuBindGroupRelease(contactCamera_);
        if (contact_)
            wgpuRenderPipelineRelease(contact_);
        disks_ = nullptr;
        diskCapacity_ = 0;
        contactCamera_ = empty_ = nullptr;
        contact_ = nullptr;
        for (auto &m : models_)
            m.reset();
        if (sampler_)
            wgpuSamplerRelease(sampler_);
        if (camera_)
            wgpuBufferRelease(camera_);
        if (scene_)
            wgpuBufferRelease(scene_);
        for (auto p : pipes_)
            if (p)
                wgpuRenderPipelineRelease(p);
        for (auto &p : facePipes_) {
            if (p)
                wgpuRenderPipelineRelease(p);
            p = nullptr;
        }
        if (speaking_)
            wgpuShaderModuleRelease(speaking_);
        speaking_ = nullptr;
        speakingSource_.clear();
        format_ = WGPUTextureFormat_Undefined;
        if (vs_)
            wgpuShaderModuleRelease(vs_);
        if (ps_)
            wgpuShaderModuleRelease(ps_);
        if (queue_)
            wgpuQueueRelease(queue_);
        device_ = nullptr;
        queue_ = nullptr;
        vs_ = ps_ = nullptr;
        pipes_[0] = pipes_[1] = nullptr;
        camera_ = scene_ = nullptr;
        sampler_ = nullptr;
        day_ = night_ = shadow_ = nullptr;
        sky_ = shadowSampler_ = nullptr;
    }
};
} // namespace wild::webgpu
