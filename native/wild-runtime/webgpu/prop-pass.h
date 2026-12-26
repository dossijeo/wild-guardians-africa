#pragma once
#include "../world-scene.h"
#include "../prop-pipeline.h"
#include "pipeline.h"
#include "pass-resources.h"
#include "prop-pack.h"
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
        unsigned indexCount = 0, texture = 0, first = 0, count = 0;
    };
    struct Texture {
        WGPUTexture tex = nullptr;
        WGPUTextureView view = nullptr;
        WGPUBindGroup group = nullptr;
    };
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vs_ = nullptr, ps_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUBuffer instances_ = nullptr, ids_ = nullptr, camera_ = nullptr, scene_ = nullptr;
    WGPUSampler sampler_ = nullptr;
    WGPUBindGroup group0_ = nullptr, group1_ = nullptr, group3_ = nullptr;
    std::array<Mesh, 20> meshes_{};
    std::vector<Texture> textures_;
    uint64_t idBytes_ = 0;
    static constexpr uint64_t maxBuffer = 0x7ffffffcu;
    bool group(WGPUBindGroup &g, unsigned n, const WGPUBindGroupEntry *e, size_t count) {
        return resources::group(device_, pipeline_, g, n, e, count);
    }
    bool uploadTexture(const PropTexture &src, Texture &dst, std::vector<uint8_t> &scratch) {
        unsigned levels = 1;
        for (unsigned n = std::max(src.width, src.height); n > 1; n >>= 1)
            ++levels;
        dst.tex = resources::texture(device_, WGPUTextureFormat_RGBA8Unorm, src.width, src.height,
                                     WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst, levels);
        if (!dst.tex || !(dst.view = wgpuTextureCreateView(dst.tex, nullptr)))
            return false;
        // Keep the pack read-only. Only the first reduced level needs scratch.
        scratch.resize(size_t(src.width) * src.width);
        resources::uploadSquare(queue_, dst.tex, src.pixels, src.width, scratch.data());
        return true;
    }

  public:
    PropPass() = default;
    PropPass(const PropPass &) = delete;
    PropPass &operator=(const PropPass &) = delete;
    PropPass(PropPass &&) = delete;
    PropPass &operator=(PropPass &&) = delete;
    ~PropPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps, WGPUTextureView day,
              WGPUTextureView night, WGPUSampler skySampler, WGPUTextureView shadow,
              WGPUSampler shadowSampler, const std::vector<PropMesh> &meshes,
              const std::vector<PropTexture> &textures, const float *instances, unsigned count) {
        if (device_ || !dev || !vs || !*vs || !ps || !*ps || !day || !night || !skySampler || !shadow ||
            !shadowSampler || meshes.size() != 20 || textures.empty() || (!instances && count) ||
            count > 200000 ||
            (format != WGPUTextureFormat_RGBA8Unorm && format != WGPUTextureFormat_BGRA8Unorm))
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
            std::array<std::vector<std::array<float, 8>>, 20> batches;
            for (unsigned i = 0; i < count; i++) {
                const float *p = instances + size_t(i) * 7;
                for (unsigned j = 0; j < 7; j++)
                    if (!std::isfinite(p[j]))
                        return false;
                if (p[3] <= 0 || p[5] < 0 || p[6] < 0 || p[6] >= 20 || std::floor(p[6]) != p[6])
                    return false;
                batches[unsigned(p[6])].push_back({p[0], p[1], p[2], p[3], p[4], p[5], 1.f, 0.f});
            }
            std::vector<std::array<float, 8>> compact;
            compact.reserve(count);
            std::vector<uint32_t> ids;
            ids.reserve(count);
            for (unsigned i = 0; i < 20; i++) {
                meshes_[i].first = unsigned(compact.size());
                meshes_[i].count = unsigned(batches[i].size());
                for (const auto &item : batches[i]) {
                    ids.push_back(unsigned(compact.size()));
                    compact.push_back(item);
                }
            }
            device_ = dev;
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
            std::vector<uint8_t> scratch;
            textures_.resize(textures.size());
            for (size_t i = 0; i < textures.size(); i++)
                if (!uploadTexture(textures[i], textures_[i], scratch)) {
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
            auto buffer = [&](uint64_t n, WGPUBufferUsageFlags usage) {
                return resources::buffer(dev, n, usage);
            };
            uint64_t storageBytes = std::max<uint64_t>(32, uint64_t(count) * 32);
            idBytes_ = std::max<uint64_t>(4, uint64_t(count) * 4);
            instances_ = buffer(storageBytes, WGPUBufferUsage_Storage);
            ids_ = buffer(idBytes_, WGPUBufferUsage_Vertex);
            camera_ = buffer(64, WGPUBufferUsage_Uniform);
            scene_ = buffer(sizeof(wild::WorldScene), WGPUBufferUsage_Uniform);
            if (!sampler_ || !instances_ || !ids_ || !camera_ || !scene_) {
                release();
                return false;
            }
            if (count) {
                wgpuQueueWriteBuffer(queue_, instances_, 0, compact.data(), count * 32u);
                wgpuQueueWriteBuffer(queue_, ids_, 0, ids.data(), count * 4u);
            }
            for (unsigned i = 0; i < 20; i++) {
                const auto &s = meshes[i];
                auto &d = meshes_[i];
                d.vbSize = uint64_t(s.vertexCount) * 32;
                d.ibSize = uint64_t(s.indexCount) * 4;
                d.indexCount = s.indexCount;
                d.texture = s.texture;
                d.vb = buffer(d.vbSize, WGPUBufferUsage_Vertex);
                d.ib = buffer(d.ibSize, WGPUBufferUsage_Index);
                if (!d.vb || !d.ib) {
                    release();
                    return false;
                }
                wgpuQueueWriteBuffer(queue_, d.vb, 0, s.vertices, size_t(d.vbSize));
                wgpuQueueWriteBuffer(queue_, d.ib, 0, s.indices, size_t(d.ibSize));
            }
            WGPUBindGroupEntry e0{};
            e0.binding = 0;
            e0.buffer = instances_;
            e0.size = storageBytes;
            WGPUBindGroupEntry e1{};
            e1.binding = 0;
            e1.buffer = camera_;
            e1.size = 64;
            WGPUBindGroupEntry e3{};
            e3.binding = 0;
            e3.buffer = scene_;
            e3.size = sizeof(wild::WorldScene);
            if (!group(group0_, 0, &e0, 1) || !group(group1_, 1, &e1, 1) || !group(group3_, 3, &e3, 1)) {
                release();
                return false;
            }
            for (auto &t : textures_) {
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
                    release();
                    return false;
                }
            }
            return true;
        } catch (...) {
            release();
            return false;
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
        wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
        wgpuRenderPassEncoderSetBindGroup(pass, 0, group0_, 0, nullptr);
        wgpuRenderPassEncoderSetBindGroup(pass, 1, group1_, 0, nullptr);
        wgpuRenderPassEncoderSetBindGroup(pass, 3, group3_, 0, nullptr);
        wgpuRenderPassEncoderSetVertexBuffer(pass, 1, ids_, 0, idBytes_);
        for (const auto &m : meshes_)
            if (m.count) {
                wgpuRenderPassEncoderSetBindGroup(pass, 2, textures_[m.texture].group, 0, nullptr);
                wgpuRenderPassEncoderSetVertexBuffer(pass, 0, m.vb, 0, m.vbSize);
                wgpuRenderPassEncoderSetIndexBuffer(pass, m.ib, WGPUIndexFormat_Uint32, 0, m.ibSize);
                wgpuRenderPassEncoderDrawIndexed(pass, m.indexCount, m.count, 0, 0, m.first);
            }
        return true;
    }
    void release() noexcept {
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
        if (group0_)
            wgpuBindGroupRelease(group0_);
        if (group1_)
            wgpuBindGroupRelease(group1_);
        if (group3_)
            wgpuBindGroupRelease(group3_);
        if (instances_)
            wgpuBufferRelease(instances_);
        if (ids_)
            wgpuBufferRelease(ids_);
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
        instances_ = ids_ = camera_ = scene_ = nullptr;
        sampler_ = nullptr;
        group0_ = group1_ = group3_ = nullptr;
        idBytes_ = 0;
    }
};
} // namespace wild::webgpu
