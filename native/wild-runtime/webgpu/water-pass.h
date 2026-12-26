#pragma once
#include "../world-scene.h"
#include "../terrain-pipeline.h"
#include "pipeline.h"
#include "pass-resources.h"
#include <webgpu/webgpu.h>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>
#include <vector>

namespace wild::webgpu {
// Single render-thread owner; device, pass, sky and shadow bindings are borrowed.
class WaterPass {
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vertex_ = nullptr, fragment_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUTexture slope_ = nullptr, dayEnv_ = nullptr, nightEnv_ = nullptr, bed_ = nullptr;
    WGPUTextureView slopeView_ = nullptr, dayEnvView_ = nullptr, nightEnvView_ = nullptr, bedView_ = nullptr;
    WGPUSampler repeat_ = nullptr, clamp_ = nullptr;
    WGPUBuffer vertices_ = nullptr, camera_ = nullptr, scene_ = nullptr;
    WGPUBindGroup groups_[4]{};
    std::uint64_t vertexBytes_ = 0;
    std::uint32_t vertexCount_ = 0;
    static constexpr std::uint64_t maxBuffer = 0x7ffffffcu;
    static bool error(const char *text) noexcept {
        std::fprintf(stderr, "WebGPU water: %s\n", text);
        return false;
    }
    static unsigned levels(unsigned w, unsigned h) noexcept {
        unsigned n = 1;
        while (w > 1 || h > 1) {
            w = std::max(1u, w / 2);
            h = std::max(1u, h / 2);
            ++n;
        }
        return n;
    }
    // QueueWriteTexture copies its source. Use private staging because input is const.
    void uploadMipmapped(WGPUTexture tex, const std::uint8_t *source, unsigned w, unsigned h) {
        std::vector<std::uint8_t> staging(source, source + std::size_t(w) * h * 4);
        WGPUImageCopyTexture dest{};
        dest.texture = tex;
        dest.aspect = WGPUTextureAspect_All;
        WGPUTextureDataLayout layout{};
        for (;;) {
            layout.bytesPerRow = w * 4;
            layout.rowsPerImage = h;
            const WGPUExtent3D size{w, h, 1};
            wgpuQueueWriteTexture(queue_, &dest, staging.data(), std::size_t(w) * h * 4, &layout, &size);
            if (w == 1 && h == 1)
                break;
            const unsigned nw = std::max(1u, w / 2), nh = std::max(1u, h / 2);
            for (unsigned y = 0; y < nh; ++y)
                for (unsigned x = 0; x < nw; ++x) {
                    const unsigned x0 = 2 * x, y0 = 2 * y, x1 = std::min(x0 + 1, w - 1),
                                   y1 = std::min(y0 + 1, h - 1);
                    for (unsigned c = 0; c < 4; ++c) {
                        const unsigned sum = unsigned(staging[(std::size_t(y0) * w + x0) * 4 + c]) +
                                             unsigned(staging[(std::size_t(y0) * w + x1) * 4 + c]) +
                                             unsigned(staging[(std::size_t(y1) * w + x0) * 4 + c]) +
                                             unsigned(staging[(std::size_t(y1) * w + x1) * 4 + c]);
                        staging[(std::size_t(y) * nw + x) * 4 + c] = std::uint8_t((sum + 2) / 4);
                    }
                }
            w = nw;
            h = nh;
            ++dest.mipLevel;
        }
    }
    void uploadBed(const std::uint8_t *source, unsigned w, unsigned h) {
        WGPUImageCopyTexture dest{};
        dest.texture = bed_;
        dest.aspect = WGPUTextureAspect_All;
        WGPUTextureDataLayout layout{};
        layout.bytesPerRow = w * 4;
        layout.rowsPerImage = h;
        const WGPUExtent3D size{w, h, 1};
        wgpuQueueWriteTexture(queue_, &dest, source, std::size_t(w) * h * 4, &layout, &size);
    }

  public:
    WaterPass() = default;
    WaterPass(const WaterPass &) = delete;
    WaterPass &operator=(const WaterPass &) = delete;
    WaterPass(WaterPass &&) = delete;
    WaterPass &operator=(WaterPass &&) = delete;
    ~WaterPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps, WGPUTextureView day,
              WGPUTextureView night, WGPUSampler skySampler, WGPUTextureView shadow,
              WGPUSampler shadowSampler, const std::uint8_t *slope, const std::uint8_t *environmentDay,
              const std::uint8_t *environmentNight, const std::uint8_t *bed, unsigned bedWidth,
              unsigned bedHeight, const void *vertices, unsigned vertexCount) {
        if (device_)
            return error("already initialized");
        if (!dev || !vs || !*vs || !ps || !*ps || !day || !night || !skySampler || !shadow ||
            !shadowSampler || !slope || !environmentDay || !environmentNight || !bed || !vertices ||
            !bedWidth || !bedHeight || bedWidth > 8192 || bedHeight > 8192 || !vertexCount ||
            vertexCount % 3 ||
            (format != WGPUTextureFormat_BGRA8Unorm && format != WGPUTextureFormat_RGBA8Unorm))
            return error("invalid initialization arguments");
        static_assert(sizeof(wild::WorldScene) == 576, "WorldScene must match Scene WGSL uniform");
        const std::uint64_t vertexBytes = std::uint64_t(vertexCount) * 52u;
        const std::uint64_t bedBytes = std::uint64_t(bedWidth) * bedHeight * 4u;
        if (vertexBytes > maxBuffer || bedBytes > std::numeric_limits<std::size_t>::max())
            return error("resource size limit");
        try {
            device_ = dev;
            queue_ = wgpuDeviceGetQueue(device_);
            vertex_ = resources::shader(device_, vs);
            fragment_ = resources::shader(device_, ps);
            if (!queue_ || !vertex_ || !fragment_) {
                release();
                return error("queue or shader creation failed");
            }
            auto surface = wild::terrain::description(format == WGPUTextureFormat_BGRA8Unorm
                                                          ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                          : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
            wild::terrain::water(surface);
            pipeline_ = wild::webgpu::createPipeline(device_, surface.info, vertex_, "terrainVS", fragment_,
                                                     "waterPS");
            if (!pipeline_) {
                release();
                return error("pipeline creation failed");
            }
            constexpr auto usage = WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst;
            slope_ =
                resources::texture(device_, WGPUTextureFormat_RGBA8Unorm, 256, 256, usage, levels(256, 256));
            dayEnv_ =
                resources::texture(device_, WGPUTextureFormat_RGBA8Unorm, 256, 128, usage, levels(256, 128));
            nightEnv_ =
                resources::texture(device_, WGPUTextureFormat_RGBA8Unorm, 256, 128, usage, levels(256, 128));
            // waterPS uses textureSampleLevel(...,0), so no unused bed mips are required.
            bed_ = resources::texture(device_, WGPUTextureFormat_RGBA8Unorm, bedWidth, bedHeight, usage, 1);
            if (slope_)
                slopeView_ = wgpuTextureCreateView(slope_, nullptr);
            if (dayEnv_)
                dayEnvView_ = wgpuTextureCreateView(dayEnv_, nullptr);
            if (nightEnv_)
                nightEnvView_ = wgpuTextureCreateView(nightEnv_, nullptr);
            if (bed_)
                bedView_ = wgpuTextureCreateView(bed_, nullptr);
            WGPUSamplerDescriptor sampler{};
            sampler.addressModeU = sampler.addressModeV = WGPUAddressMode_Repeat;
            sampler.addressModeW = WGPUAddressMode_ClampToEdge;
            sampler.minFilter = sampler.magFilter = WGPUFilterMode_Linear;
            sampler.mipmapFilter = WGPUMipmapFilterMode_Linear;
            sampler.lodMaxClamp = 16;
            sampler.maxAnisotropy = 1;
            repeat_ = wgpuDeviceCreateSampler(device_, &sampler);
            sampler.addressModeU = sampler.addressModeV = WGPUAddressMode_ClampToEdge;
            clamp_ = wgpuDeviceCreateSampler(device_, &sampler);
            vertices_ = resources::buffer(device_, vertexBytes, WGPUBufferUsage_Vertex);
            camera_ = resources::buffer(device_, 16 * sizeof(float), WGPUBufferUsage_Uniform);
            scene_ = resources::buffer(device_, sizeof(wild::WorldScene), WGPUBufferUsage_Uniform);
            if (!slope_ || !dayEnv_ || !nightEnv_ || !bed_ || !slopeView_ || !dayEnvView_ || !nightEnvView_ ||
                !bedView_ || !repeat_ || !clamp_ || !vertices_ || !camera_ || !scene_) {
                release();
                return error("water resource creation failed");
            }
            uploadMipmapped(slope_, slope, 256, 256);
            uploadMipmapped(dayEnv_, environmentDay, 256, 128);
            uploadMipmapped(nightEnv_, environmentNight, 256, 128);
            uploadBed(bed, bedWidth, bedHeight);
            wgpuQueueWriteBuffer(queue_, vertices_, 0, vertices, static_cast<std::size_t>(vertexBytes));
            WGPUBindGroupEntry cam{};
            cam.buffer = camera_;
            cam.size = 16 * sizeof(float);
            WGPUBindGroupEntry tex[14]{};
            tex[0].binding = 0;
            tex[0].textureView = slopeView_;
            tex[1].binding = 1;
            tex[1].sampler = repeat_;
            tex[2].binding = 2;
            tex[2].textureView = shadow;
            tex[3].binding = 3;
            tex[3].sampler = shadowSampler;
            tex[4].binding = 4;
            tex[4].textureView = day;
            tex[5].binding = 5;
            tex[5].sampler = skySampler;
            tex[6].binding = 6;
            tex[6].textureView = night;
            tex[7].binding = 7;
            tex[7].sampler = skySampler;
            tex[8].binding = 8;
            tex[8].textureView = dayEnvView_;
            tex[9].binding = 9;
            tex[9].sampler = skySampler;
            tex[10].binding = 10;
            tex[10].textureView = nightEnvView_;
            tex[11].binding = 11;
            tex[11].sampler = skySampler;
            tex[12].binding = 12;
            tex[12].textureView = bedView_;
            tex[13].binding = 13;
            tex[13].sampler = clamp_;
            WGPUBindGroupEntry scene{};
            scene.buffer = scene_;
            scene.size = sizeof(wild::WorldScene);
            if (!resources::group(device_, pipeline_, groups_[0], 0, nullptr, 0) ||
                !resources::group(device_, pipeline_, groups_[1], 1, &cam, 1) ||
                !resources::group(device_, pipeline_, groups_[2], 2, tex, 14) ||
                !resources::group(device_, pipeline_, groups_[3], 3, &scene, 1)) {
                release();
                return error("bind group creation failed");
            }
            vertexBytes_ = vertexBytes;
            vertexCount_ = vertexCount;
            return true;
        } catch (...) {
            release();
            return error("water initialization failed");
        }
    }
    // The enclosing encoder must be submitted before the next encode; uniforms are reused.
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
        wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
        for (unsigned i = 0; i < 4; i++)
            wgpuRenderPassEncoderSetBindGroup(pass, i, groups_[i], 0, nullptr);
        wgpuRenderPassEncoderSetVertexBuffer(pass, 0, vertices_, 0, vertexBytes_);
        wgpuRenderPassEncoderDraw(pass, vertexCount_, 1, 0, 0);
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
        if (camera_)
            wgpuBufferRelease(camera_);
        if (scene_)
            wgpuBufferRelease(scene_);
        if (repeat_)
            wgpuSamplerRelease(repeat_);
        if (clamp_)
            wgpuSamplerRelease(clamp_);
        if (slopeView_)
            wgpuTextureViewRelease(slopeView_);
        if (dayEnvView_)
            wgpuTextureViewRelease(dayEnvView_);
        if (nightEnvView_)
            wgpuTextureViewRelease(nightEnvView_);
        if (bedView_)
            wgpuTextureViewRelease(bedView_);
        if (slope_)
            wgpuTextureRelease(slope_);
        if (dayEnv_)
            wgpuTextureRelease(dayEnv_);
        if (nightEnv_)
            wgpuTextureRelease(nightEnv_);
        if (bed_)
            wgpuTextureRelease(bed_);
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
        slope_ = dayEnv_ = nightEnv_ = bed_ = nullptr;
        slopeView_ = dayEnvView_ = nightEnvView_ = bedView_ = nullptr;
        repeat_ = clamp_ = nullptr;
        vertices_ = camera_ = scene_ = nullptr;
        vertexBytes_ = 0;
        vertexCount_ = 0;
    }
};
} // namespace wild::webgpu
