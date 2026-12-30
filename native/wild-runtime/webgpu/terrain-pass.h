#pragma once
#include "../world-terrain-geometry.h"
#include "../world-shadow-policy.h"
#include "geometry-selection.h"
#include "../terrain-pipeline.h"
#include "pipeline.h"
#include "pass-resources.h"
#include <webgpu/webgpu.h>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>
#include <memory>

namespace wild::webgpu {
// Single render-thread owner. Device, render pass and sky bindings are borrowed.
class TerrainPass {
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vertex_ = nullptr, fragment_ = nullptr;
    WGPURenderPipeline contact_ = nullptr;
    WGPUBindGroup empty_ = nullptr, contactCamera_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUTexture ground_ = nullptr, shadow_ = nullptr;
    WGPUTextureView groundView_ = nullptr, shadowView_ = nullptr;
    WGPUSampler groundSampler_ = nullptr, shadowSampler_ = nullptr;
    WGPUBuffer vertices_ = nullptr, indices_ = nullptr, camera_ = nullptr, scene_ = nullptr;
    WGPUBindGroup groups_[4]{};
    std::unique_ptr<GeometrySelection> selection_ = std::make_unique<GeometrySelection>();
    WGPURenderBundle bundle_ = nullptr;
    static constexpr std::uint64_t maxBuffer = 0x7ffffffcu;
    static bool error(const char *text) noexcept {
        std::fprintf(stderr, "WebGPU terrain: %s\n", text);
        return false;
    }
    static WGPUShaderModule shader(WGPUDevice dev, const char *text) { return resources::shader(dev, text); }
    static WGPUTexture texture(WGPUDevice dev, WGPUTextureFormat fmt, unsigned w, unsigned h,
                               WGPUTextureUsageFlags usage, unsigned levels = 1) {
        return resources::texture(dev, fmt, w, h, usage, levels);
    }
    WGPUBuffer buffer(std::uint64_t size, WGPUBufferUsageFlags usage) const {
        return resources::buffer(device_, size, usage);
    }
    bool group(unsigned index, const WGPUBindGroupEntry *entries, std::size_t count) {
        return resources::group(device_, pipeline_, groups_[index], index, entries, count);
    }

  public:
    template <class Draw> bool renderShadow(const render::ShadowPass &plan, Draw draw) {
        if (plan.empty()) return true;
        auto encoder = wgpuDeviceCreateCommandEncoder(device_, nullptr);
        if (!encoder)
            return false;
        WGPURenderPassDepthStencilAttachment depth{};
        depth.view = shadowView_;
        depth.depthLoadOp = plan.clear ? WGPULoadOp_Clear : WGPULoadOp_Load;
        depth.depthStoreOp = WGPUStoreOp_Store;
        depth.depthClearValue = 1.f;
        WGPURenderPassDescriptor desc{};
        desc.depthStencilAttachment = &depth;
        auto pass = wgpuCommandEncoderBeginRenderPass(encoder, &desc);
        if (!pass) {
            wgpuCommandEncoderRelease(encoder);
            return false;
        }
        const bool ok = draw(pass);
        wgpuRenderPassEncoderEnd(pass);
        wgpuRenderPassEncoderRelease(pass);
        auto commands = wgpuCommandEncoderFinish(encoder, nullptr);
        wgpuCommandEncoderRelease(encoder);
        if (!commands)
            return false;
        if (ok)
            wgpuQueueSubmit(queue_, 1, &commands);
        wgpuCommandBufferRelease(commands);
        return ok;
    }

  public:
    WGPUSampler groundSampler() const { return groundSampler_; }
    WGPUTextureView groundView() const { return groundView_; }
    WGPUTextureView shadowView() const { return shadowView_; }
    WGPUSampler shadowSampler() const { return shadowSampler_; }
    TerrainPass() = default;
    TerrainPass(const TerrainPass &) = delete;
    TerrainPass &operator=(const TerrainPass &) = delete;
    TerrainPass(TerrainPass &&) = delete;
    TerrainPass &operator=(TerrainPass &&) = delete;
    ~TerrainPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps, WGPUTextureView day,
              WGPUTextureView night, WGPUSampler skySampler, std::uint8_t *ground, unsigned width,
              unsigned height, const std::vector<GroundVertex> &vertices, const render::ResidentGround &groundMesh,
              const char *selectCS) {
        const auto vertexCount = vertices.size();
        const auto indexCount = groundMesh.indices.size();
        const auto *indices = groundMesh.indices.data();
        if (device_)
            return error("already initialized");
        if (!dev || !vs || !*vs || !ps || !*ps || !day || !night || !skySampler || !ground || !selectCS ||
            !indices || !width || width != height || (width & (width - 1)) || width > 8192 || height > 8192 ||
            !vertexCount || !indexCount || indexCount % 2 ||
            (format != WGPUTextureFormat_BGRA8Unorm && format != WGPUTextureFormat_RGBA8Unorm))
            return error("invalid initialization arguments");
        static_assert(sizeof(wild::WorldScene) == 576, "WorldScene must match Scene WGSL uniform");
        const std::uint64_t vertexBytes = std::uint64_t(vertexCount) * sizeof(GroundVertex),
                            indexBytes = std::uint64_t(indexCount) * sizeof(uint16_t);
        const std::uint64_t texBytes = std::uint64_t(width) * height * 4u;
        if (vertexBytes > maxBuffer || indexBytes > maxBuffer ||
            texBytes > std::numeric_limits<std::size_t>::max())
            return error("resource size limit");
        for (unsigned i = 0; i < indexCount; ++i)
            if (indices[i] >= vertexCount)
                return error("index outside vertex buffer");
        device_ = dev;
        queue_ = wgpuDeviceGetQueue(device_);
        vertex_ = shader(device_, vs);
        fragment_ = shader(device_, ps);
        if (!queue_ || !vertex_ || !fragment_) {
            release();
            return error("queue or shader creation failed");
        }
        auto description = wild::terrain::description(format == WGPUTextureFormat_BGRA8Unorm
                                                          ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                          : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
        pipeline_ = wild::webgpu::createPipeline(device_, description.info, vertex_, "terrainVS", fragment_,
                                                 "terrainPS");
        if (!pipeline_) {
            release();
            return error("pipeline creation failed");
        }
        unsigned levels = 1;
        for (unsigned n = width; n > 1; n >>= 1)
            ++levels;
        ground_ = texture(device_, WGPUTextureFormat_RGBA8Unorm, width, height,
                          WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst, levels);
        if (!shadow_) shadow_ = texture(device_, WGPUTextureFormat_Depth32Float, render::shadowResolution, render::shadowResolution,
                          WGPUTextureUsage_TextureBinding | WGPUTextureUsage_RenderAttachment);
        if (ground_)
            groundView_ = wgpuTextureCreateView(ground_, nullptr);
        if (shadow_ && !shadowView_)
            shadowView_ = wgpuTextureCreateView(shadow_, nullptr);
        WGPUSamplerDescriptor groundDesc{};
        groundDesc.addressModeU = groundDesc.addressModeV = WGPUAddressMode_Repeat;
        groundDesc.addressModeW = WGPUAddressMode_ClampToEdge;
        groundDesc.minFilter = groundDesc.magFilter = WGPUFilterMode_Linear;
        groundDesc.mipmapFilter = WGPUMipmapFilterMode_Linear;
        groundDesc.lodMaxClamp = 16;
        groundDesc.maxAnisotropy = 1;
        groundSampler_ = wgpuDeviceCreateSampler(device_, &groundDesc);
        WGPUSamplerDescriptor shadowDesc{};
        shadowDesc.addressModeU = shadowDesc.addressModeV = shadowDesc.addressModeW =
            WGPUAddressMode_ClampToEdge;
        shadowDesc.minFilter = shadowDesc.magFilter = WGPUFilterMode_Linear;
        shadowDesc.mipmapFilter = WGPUMipmapFilterMode_Nearest;
        shadowDesc.compare = WGPUCompareFunction_LessEqual;
        shadowDesc.lodMaxClamp = 0;
        shadowDesc.maxAnisotropy = 1;
        if (!shadowSampler_) shadowSampler_ = wgpuDeviceCreateSampler(device_, &shadowDesc);
        vertices_ = buffer(vertexBytes, WGPUBufferUsage_Vertex);
        indices_ = buffer(indexBytes, WGPUBufferUsage_Index);
        camera_ = buffer(16 * sizeof(float), WGPUBufferUsage_Uniform);
        scene_ = buffer(sizeof(wild::WorldScene), WGPUBufferUsage_Uniform);
        if (!ground_ || !shadow_ || !groundView_ || !shadowView_ || !groundSampler_ || !shadowSampler_ ||
            !vertices_ || !indices_ || !camera_ || !scene_) {
            release();
            return error("terrain resource creation failed");
        }
        resources::uploadSquare(queue_, ground_, ground, width, ground);
        wgpuQueueWriteBuffer(queue_, vertices_, 0, vertices.data(), static_cast<std::size_t>(vertexBytes));
        wgpuQueueWriteBuffer(queue_, indices_, 0, indices, static_cast<std::size_t>(indexBytes));
        if (!renderShadow(render::ShadowPass(render::fullShadow), [](auto) { return true; })) {
            release();
            return error("shadow clear failed");
        }
        WGPUBindGroupEntry camera{};
        camera.binding = 0;
        camera.buffer = camera_;
        camera.size = 16 * sizeof(float);
        WGPUBindGroupEntry tex[8]{};
        tex[0].binding = 0;
        tex[0].textureView = groundView_;
        tex[1].binding = 1;
        tex[1].sampler = groundSampler_;
        tex[2].binding = 2;
        tex[2].textureView = shadowView_;
        tex[3].binding = 3;
        tex[3].sampler = shadowSampler_;
        tex[4].binding = 4;
        tex[4].textureView = day;
        tex[5].binding = 5;
        tex[5].sampler = skySampler;
        tex[6].binding = 6;
        tex[6].textureView = night;
        tex[7].binding = 7;
        tex[7].sampler = skySampler;
        WGPUBindGroupEntry scene{};
        scene.binding = 0;
        scene.buffer = scene_;
        scene.size = sizeof(wild::WorldScene);
        if (!group(0, nullptr, 0) || !group(1, &camera, 1) || !group(2, tex, 8) || !group(3, &scene, 1)) {
            release();
            return error("bind group creation failed");
        }
        if (!selection_->init(device_, queue_, selectCS, groundMesh, render::selectionBudget)) {
            release();
            return error("terrain selector creation failed");
        }
        WGPURenderBundleEncoderDescriptor desc{};
        desc.colorFormatCount = 1;
        desc.colorFormats = &format;
        desc.depthStencilFormat = WGPUTextureFormat_Depth32Float;
        desc.sampleCount = 1;
        auto encoder = wgpuDeviceCreateRenderBundleEncoder(device_, &desc);
        if (!encoder) {
            release();
            return error("terrain bundle encoder failed");
        }
        wgpuRenderBundleEncoderSetPipeline(encoder, pipeline_);
        for (unsigned i = 0; i < 4; ++i)
            wgpuRenderBundleEncoderSetBindGroup(encoder, i, groups_[i], 0, nullptr);
        wgpuRenderBundleEncoderSetVertexBuffer(encoder, 0, vertices_, 0, vertexBytes);
        wgpuRenderBundleEncoderSetIndexBuffer(encoder, indices_, WGPUIndexFormat_Uint16, 0, indexBytes);
        selection_->encode(encoder);
        bundle_ = wgpuRenderBundleEncoderFinish(encoder, nullptr);
        wgpuRenderBundleEncoderRelease(encoder);
        if (!bundle_) {
            release();
            return error("terrain bundle creation failed");
        }
        return true;
    }
    // Only the terrain buffers and their indirect commands travel. Keep
    // the atlas, common bind groups and shadow target bound to this pass.
    struct Surface {
        WGPUBuffer vertices = nullptr, indices = nullptr;
        std::unique_ptr<GeometrySelection> selection = std::make_unique<GeometrySelection>();
        WGPURenderBundle bundle = nullptr;
        ~Surface() {
            if (bundle) wgpuRenderBundleRelease(bundle);
            if (indices) wgpuBufferRelease(indices);
            if (vertices) wgpuBufferRelease(vertices);
        }
    };
    void exchange(Surface &s) {
        std::swap(vertices_,s.vertices);
        std::swap(indices_,s.indices);
        std::swap(selection_,s.selection);
        std::swap(bundle_,s.bundle);
    }
    bool build(Surface &s, WGPUTextureFormat format, const std::vector<GroundVertex> &vertices,
               const render::ResidentGround &mesh, const char *shaderText) {
        const auto vb = vertices.size()*sizeof(GroundVertex), ib = mesh.indices.size()*sizeof(uint16_t);
        if (!vb || !ib || ib%4 || vb+ib+mesh.meshlets.size()*sizeof(geometry::Meshlet)>(24u<<20))
            return false;
        s.vertices=buffer(vb,WGPUBufferUsage_Vertex);
        s.indices=buffer(ib,WGPUBufferUsage_Index);
        if (!s.vertices || !s.indices ||
            !s.selection->init(device_, queue_, shaderText, mesh, 16ull<<20)) return false;
        wgpuQueueWriteBuffer(queue_,s.vertices,0,vertices.data(),vb);
        wgpuQueueWriteBuffer(queue_,s.indices,0,mesh.indices.data(),ib);
        WGPURenderBundleEncoderDescriptor desc{};
        desc.colorFormatCount=1;
        desc.colorFormats=&format;
        desc.depthStencilFormat=WGPUTextureFormat_Depth32Float;
        desc.sampleCount=1;
        auto encoder=wgpuDeviceCreateRenderBundleEncoder(device_,&desc);
        if (!encoder) return false;
        wgpuRenderBundleEncoderSetPipeline(encoder,pipeline_);
        for (unsigned i=0;i<4;++i)
            wgpuRenderBundleEncoderSetBindGroup(encoder,i,groups_[i],0,nullptr);
        wgpuRenderBundleEncoderSetVertexBuffer(encoder,0,s.vertices,0,vb);
        wgpuRenderBundleEncoderSetIndexBuffer(encoder,s.indices,WGPUIndexFormat_Uint16,0,ib);
        s.selection->encode(encoder);
        s.bundle=wgpuRenderBundleEncoderFinish(encoder,nullptr);
        wgpuRenderBundleEncoderRelease(encoder);
        return s.bundle!=nullptr;
    }
    WGPUComputePipeline selector() const { return selection_->pipeline(); }
    bool select(WGPUCommandEncoder encoder, const geometry::View &view) {
        return selection_->record(encoder, queue_, view);
    }
    // Ground contacts use the view already written by terrain, including
    // frames in which no actor package has been installed yet.
    bool initContacts(WGPUTextureFormat fmt, const char *diskVS, const char *diskPS) {
        const auto dev = device_;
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
        if (!contact_ ||
            !resources::group(dev, contact_, empty_, 0, nullptr, 0) ||
            !resources::group(dev, contact_, contactCamera_, 1, &binding, 1)) return false;
        return true;
    }
    void bindContacts(WGPURenderPassEncoder pass) const {
        wgpuRenderPassEncoderSetPipeline(pass, contact_);
        wgpuRenderPassEncoderSetBindGroup(pass, 0, empty_, 0, nullptr);
        wgpuRenderPassEncoderSetBindGroup(pass, 1, contactCamera_, 0, nullptr);
    }
    // Submit the enclosing encoder before the next encode: uniform buffers are reused.
    bool encode(WGPURenderPassEncoder pass, const wild::WorldScene &scene, const float *vp) {
        if (!device_ || !pass || !vp)
            return error("invalid encode arguments");
        for (unsigned i = 0; i < 16; ++i)
            if (!std::isfinite(vp[i]))
                return error("invalid camera matrix");
        for (std::size_t i = 0; i < sizeof(scene); i += sizeof(float)) {
            float value;
            std::memcpy(&value, reinterpret_cast<const unsigned char *>(&scene) + i, sizeof(value));
            if (!std::isfinite(value))
                return error("invalid scene uniform");
        }
        wgpuQueueWriteBuffer(queue_, camera_, 0, vp, 16 * sizeof(float));
        wgpuQueueWriteBuffer(queue_, scene_, 0, &scene, sizeof(scene));
        wgpuRenderPassEncoderExecuteBundles(pass, 1, &bundle_);
        return true;
    }
    // Actor bind groups outlive a settlement. Keep the shadow target they
    // sample, then redraw its full contents with the new landscape.
    void resetLandscape() noexcept {
        auto image = shadow_;
        auto view = shadowView_;
        auto sampler = shadowSampler_;
        shadow_ = nullptr;
        shadowView_ = nullptr;
        shadowSampler_ = nullptr;
        release();
        shadow_ = image;
        shadowView_ = view;
        shadowSampler_ = sampler;
    }
    void release() noexcept {
        if (empty_)
            wgpuBindGroupRelease(empty_);
        if (contactCamera_)
            wgpuBindGroupRelease(contactCamera_);
        if (contact_)
            wgpuRenderPipelineRelease(contact_);
        contactCamera_ = empty_ = nullptr;
        contact_ = nullptr;
        if (bundle_) wgpuRenderBundleRelease(bundle_);
        bundle_ = nullptr;
        selection_->release();
        for (auto &g : groups_) {
            if (g)
                wgpuBindGroupRelease(g);
            g = nullptr;
        }
        if (vertices_)
            wgpuBufferRelease(vertices_);
        if (indices_)
            wgpuBufferRelease(indices_);
        if (camera_)
            wgpuBufferRelease(camera_);
        if (scene_)
            wgpuBufferRelease(scene_);
        if (groundSampler_)
            wgpuSamplerRelease(groundSampler_);
        if (shadowSampler_)
            wgpuSamplerRelease(shadowSampler_);
        if (groundView_)
            wgpuTextureViewRelease(groundView_);
        if (shadowView_)
            wgpuTextureViewRelease(shadowView_);
        if (ground_)
            wgpuTextureRelease(ground_);
        if (shadow_)
            wgpuTextureRelease(shadow_);
        if (pipeline_)
            wgpuRenderPipelineRelease(pipeline_);
        if (vertex_)
            wgpuShaderModuleRelease(vertex_);
        if (fragment_)
            wgpuShaderModuleRelease(fragment_);
        if (queue_)
            wgpuQueueRelease(queue_);
        device_ = nullptr;
        queue_ = nullptr;
        vertex_ = fragment_ = nullptr;
        pipeline_ = nullptr;
        ground_ = shadow_ = nullptr;
        groundView_ = shadowView_ = nullptr;
        groundSampler_ = shadowSampler_ = nullptr;
        vertices_ = indices_ = camera_ = scene_ = nullptr;
    }
};
} // namespace wild::webgpu
