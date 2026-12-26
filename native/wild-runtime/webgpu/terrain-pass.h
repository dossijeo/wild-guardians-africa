#pragma once
#include "../world-scene.h"
#include "../terrain-pipeline.h"
#include "pipeline.h"
#include <webgpu/webgpu.h>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>

namespace wild::webgpu {
// Single render-thread owner. Device, render pass and sky bindings are borrowed.
class TerrainPass {
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vertex_ = nullptr, fragment_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUTexture ground_ = nullptr, shadow_ = nullptr;
    WGPUTextureView groundView_ = nullptr, shadowView_ = nullptr;
    WGPUSampler groundSampler_ = nullptr, shadowSampler_ = nullptr;
    WGPUBuffer vertices_ = nullptr, indices_ = nullptr, camera_ = nullptr, scene_ = nullptr;
    WGPUBindGroup groups_[4]{};
    std::uint64_t vertexBytes_ = 0, indexBytes_ = 0;
    std::uint32_t indexCount_ = 0;
    static constexpr std::uint64_t maxBuffer = 0x7ffffffcu;
    static bool error(const char *text) noexcept {
        std::fprintf(stderr, "WebGPU terrain: %s\n", text);
        return false;
    }
    static WGPUShaderModule shader(WGPUDevice dev, const char *text) {
        WGPUShaderModuleWGSLDescriptor source{};
        source.chain.sType = WGPUSType_ShaderModuleWGSLDescriptor;
        source.code = text;
        WGPUShaderModuleDescriptor desc{};
        desc.nextInChain = &source.chain;
        return wgpuDeviceCreateShaderModule(dev, &desc);
    }
    static WGPUTexture texture(WGPUDevice dev, WGPUTextureFormat fmt, unsigned w, unsigned h,
                               WGPUTextureUsageFlags usage, unsigned levels = 1) {
        WGPUTextureDescriptor d{};
        d.size = {w, h, 1};
        d.dimension = WGPUTextureDimension_2D;
        d.format = fmt;
        d.mipLevelCount = levels;
        d.sampleCount = 1;
        d.usage = usage;
        return wgpuDeviceCreateTexture(dev, &d);
    }
    WGPUBuffer buffer(std::uint64_t size, WGPUBufferUsageFlags usage) const {
        WGPUBufferDescriptor d{};
        d.size = size;
        d.usage = usage | WGPUBufferUsage_CopyDst;
        return wgpuDeviceCreateBuffer(device_, &d);
    }
    bool group(unsigned index, const WGPUBindGroupEntry *entries, std::size_t count) {
        auto layout = wgpuRenderPipelineGetBindGroupLayout(pipeline_, index);
        if (!layout)
            return false;
        WGPUBindGroupDescriptor d{};
        d.layout = layout;
        d.entries = entries;
        d.entryCount = count;
        groups_[index] = wgpuDeviceCreateBindGroup(device_, &d);
        wgpuBindGroupLayoutRelease(layout);
        return groups_[index] != nullptr;
    }
    bool clearShadow() {
        auto encoder = wgpuDeviceCreateCommandEncoder(device_, nullptr);
        if (!encoder)
            return false;
        WGPURenderPassDepthStencilAttachment depth{};
        depth.view = shadowView_;
        depth.depthLoadOp = WGPULoadOp_Clear;
        depth.depthStoreOp = WGPUStoreOp_Store;
        depth.depthClearValue = 1.f;
        WGPURenderPassDescriptor desc{};
        desc.depthStencilAttachment = &depth;
        auto pass = wgpuCommandEncoderBeginRenderPass(encoder, &desc);
        if (!pass) {
            wgpuCommandEncoderRelease(encoder);
            return false;
        }
        wgpuRenderPassEncoderEnd(pass);
        wgpuRenderPassEncoderRelease(pass);
        auto commands = wgpuCommandEncoderFinish(encoder, nullptr);
        wgpuCommandEncoderRelease(encoder);
        if (!commands)
            return false;
        wgpuQueueSubmit(queue_, 1, &commands);
        wgpuCommandBufferRelease(commands);
        return true;
    }

  public:
    TerrainPass() = default;
    TerrainPass(const TerrainPass &) = delete;
    TerrainPass &operator=(const TerrainPass &) = delete;
    TerrainPass(TerrainPass &&) = delete;
    TerrainPass &operator=(TerrainPass &&) = delete;
    ~TerrainPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps, WGPUTextureView day,
              WGPUTextureView night, WGPUSampler skySampler, std::uint8_t *ground, unsigned width,
              unsigned height, const void *vertices, unsigned vertexCount, const std::uint32_t *indices,
              unsigned indexCount) {
        if (device_)
            return error("already initialized");
        if (!dev || !vs || !*vs || !ps || !*ps || !day || !night || !skySampler || !ground || !vertices ||
            !indices || !width || width != height || (width & (width - 1)) || width > 8192 || height > 8192 ||
            !vertexCount || !indexCount || indexCount % 3 ||
            (format != WGPUTextureFormat_BGRA8Unorm && format != WGPUTextureFormat_RGBA8Unorm))
            return error("invalid initialization arguments");
        static_assert(sizeof(wild::WorldScene) == 576, "WorldScene must match Scene WGSL uniform");
        const std::uint64_t vertexBytes = std::uint64_t(vertexCount) * 52u,
                            indexBytes = std::uint64_t(indexCount) * 4u;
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
        shadow_ = texture(device_, WGPUTextureFormat_Depth32Float, 1, 1,
                          WGPUTextureUsage_TextureBinding | WGPUTextureUsage_RenderAttachment);
        if (ground_)
            groundView_ = wgpuTextureCreateView(ground_, nullptr);
        if (shadow_)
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
        shadowSampler_ = wgpuDeviceCreateSampler(device_, &shadowDesc);
        vertices_ = buffer(vertexBytes, WGPUBufferUsage_Vertex);
        indices_ = buffer(indexBytes, WGPUBufferUsage_Index);
        camera_ = buffer(16 * sizeof(float), WGPUBufferUsage_Uniform);
        scene_ = buffer(sizeof(wild::WorldScene), WGPUBufferUsage_Uniform);
        if (!ground_ || !shadow_ || !groundView_ || !shadowView_ || !groundSampler_ || !shadowSampler_ ||
            !vertices_ || !indices_ || !camera_ || !scene_) {
            release();
            return error("terrain resource creation failed");
        }
        WGPUImageCopyTexture dest{};
        dest.texture = ground_;
        dest.aspect = WGPUTextureAspect_All;
        WGPUTextureDataLayout layout{};
        // writeTexture snapshots its input. Reuse the consumed RGBA8 staging
        // area for each smaller level, with no additional download or readback.
        for (unsigned side = width; side; side >>= 1) {
            layout.bytesPerRow = side * 4;
            layout.rowsPerImage = side;
            const WGPUExtent3D size{side, side, 1};
            wgpuQueueWriteTexture(queue_, &dest, ground, side * side * 4, &layout, &size);
            ++dest.mipLevel;
            unsigned dst = 0;
            for (unsigned y = 0; y + 1 < side; y += 2)
                for (unsigned x = 0; x + 1 < side; x += 2) {
                    auto src = ground + 4 * (y * side + x);
                    for (unsigned c = 0; c < 4; ++c)
                        ground[dst++] = uint8_t(
                            (src[c] + src[c + 4] + src[c + side * 4] + src[c + side * 4 + 4] + 2) / 4);
                }
        }
        wgpuQueueWriteBuffer(queue_, vertices_, 0, vertices, static_cast<std::size_t>(vertexBytes));
        wgpuQueueWriteBuffer(queue_, indices_, 0, indices, static_cast<std::size_t>(indexBytes));
        if (!clearShadow()) {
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
        vertexBytes_ = vertexBytes;
        indexBytes_ = indexBytes;
        indexCount_ = indexCount;
        return true;
    }
    // Submit the enclosing encoder before the next encode: uniform buffers are reused.
    bool encode(WGPURenderPassEncoder pass, const wild::WorldScene &scene, const float *vp) {
        if (!device_ || !pass || !vp)
            return error("invalid encode arguments");
        for (unsigned i = 0; i < 16; ++i)
            if (!std::isfinite(vp[i]))
                return error("invalid camera matrix");
        // Force homogeneous sun coordinates x/w=4, safely outside the shadow map.
        wild::WorldScene unshadowed = scene;
        for (float &v : unshadowed.sunVP)
            v = 0;
        unshadowed.sunVP[12] = 4.f;
        unshadowed.sunVP[15] = 1.f;
        for (std::size_t i = 0; i < sizeof(unshadowed); i += sizeof(float)) {
            float value;
            std::memcpy(&value, reinterpret_cast<const unsigned char *>(&unshadowed) + i, sizeof(value));
            if (!std::isfinite(value))
                return error("invalid scene uniform");
        }
        wgpuQueueWriteBuffer(queue_, camera_, 0, vp, 16 * sizeof(float));
        wgpuQueueWriteBuffer(queue_, scene_, 0, &unshadowed, sizeof(unshadowed));
        wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
        for (unsigned i = 0; i < 4; i++)
            wgpuRenderPassEncoderSetBindGroup(pass, i, groups_[i], 0, nullptr);
        wgpuRenderPassEncoderSetVertexBuffer(pass, 0, vertices_, 0, vertexBytes_);
        wgpuRenderPassEncoderSetIndexBuffer(pass, indices_, WGPUIndexFormat_Uint32, 0, indexBytes_);
        wgpuRenderPassEncoderDrawIndexed(pass, indexCount_, 1, 0, 0, 0);
        return true;
    }
    void release() noexcept {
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
        vertexBytes_ = indexBytes_ = 0;
        indexCount_ = 0;
    }
};
} // namespace wild::webgpu
