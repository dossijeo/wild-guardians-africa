#pragma once
#include "../world-scene.h"
#include "../sky-pipeline.h"
#include "pipeline.h"
#include <webgpu/webgpu.h>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>

namespace wild::webgpu {
// Single render-thread owner. The device and render pass are borrowed.
class SkyPass {
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vertex_ = nullptr, fragment_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUTexture day_ = nullptr, night_ = nullptr;
    WGPUTextureView dayView_ = nullptr, nightView_ = nullptr;
    WGPUSampler sampler_ = nullptr;
    WGPUBuffer scene_ = nullptr;
    WGPUBindGroup groups_[4]{};
    static constexpr unsigned width = 2048, height = 1024;
    static constexpr std::size_t skyBytes = std::size_t(width) * height * 4;
    static bool error(const char *text) noexcept {
        std::fprintf(stderr, "WebGPU sky: %s\n", text);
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
    static WGPUTexture texture(WGPUDevice dev) {
        WGPUTextureDescriptor d{};
        d.size = {width, height, 1};
        d.dimension = WGPUTextureDimension_2D;
        d.format = WGPUTextureFormat_RGBA8UnormSrgb;
        d.mipLevelCount = 1;
        d.sampleCount = 1;
        d.usage = WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst;
        return wgpuDeviceCreateTexture(dev, &d);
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
    void upload(WGPUTexture tex, const std::uint8_t *pixels) {
        WGPUImageCopyTexture dest{};
        dest.texture = tex;
        dest.aspect = WGPUTextureAspect_All;
        WGPUTextureDataLayout layout{};
        layout.bytesPerRow = width * 4;
        layout.rowsPerImage = height;
        const WGPUExtent3D size{width, height, 1};
        wgpuQueueWriteTexture(queue_, &dest, pixels, skyBytes, &layout, &size);
    }

  public:
    WGPUTextureView dayView() const { return dayView_; }
    WGPUTextureView nightView() const { return nightView_; }
    WGPUSampler skySampler() const { return sampler_; }
    SkyPass() = default;
    SkyPass(const SkyPass &) = delete;
    SkyPass &operator=(const SkyPass &) = delete;
    SkyPass(SkyPass &&) = delete;
    SkyPass &operator=(SkyPass &&) = delete;
    ~SkyPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps,
              const std::uint8_t *day, const std::uint8_t *night) {
        if (device_)
            return error("already initialized");
        if (!dev || !vs || !*vs || !ps || !*ps || !day || !night ||
            (format != WGPUTextureFormat_BGRA8Unorm && format != WGPUTextureFormat_RGBA8Unorm))
            return error("invalid initialization arguments");
        static_assert(sizeof(wild::WorldScene) == 576, "WorldScene must match the Scene WGSL uniform");
        device_ = dev;
        queue_ = wgpuDeviceGetQueue(device_);
        vertex_ = shader(device_, vs);
        fragment_ = shader(device_, ps);
        if (!queue_ || !vertex_ || !fragment_) {
            release();
            return error("queue or shader creation failed");
        }
        auto description = wild::sky::description(format == WGPUTextureFormat_BGRA8Unorm
                                                      ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                      : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
        pipeline_ =
            wild::webgpu::createPipeline(device_, description.info, vertex_, "screenVS", fragment_, "skyPS");
        if (!pipeline_) {
            release();
            return error("pipeline creation failed");
        }
        day_ = texture(device_);
        night_ = texture(device_);
        if (day_)
            dayView_ = wgpuTextureCreateView(day_, nullptr);
        if (night_)
            nightView_ = wgpuTextureCreateView(night_, nullptr);
        WGPUSamplerDescriptor sampler{};
        sampler.addressModeU = WGPUAddressMode_Repeat;
        sampler.addressModeV = sampler.addressModeW = WGPUAddressMode_ClampToEdge;
        sampler.minFilter = sampler.magFilter = WGPUFilterMode_Linear;
        sampler.mipmapFilter = WGPUMipmapFilterMode_Linear;
        sampler.lodMinClamp = 0;
        sampler.lodMaxClamp = 16;
        sampler.maxAnisotropy = 1;
        sampler_ = wgpuDeviceCreateSampler(device_, &sampler);
        WGPUBufferDescriptor buffer{};
        buffer.size = sizeof(wild::WorldScene);
        buffer.usage = WGPUBufferUsage_Uniform | WGPUBufferUsage_CopyDst;
        scene_ = wgpuDeviceCreateBuffer(device_, &buffer);
        if (!day_ || !night_ || !dayView_ || !nightView_ || !sampler_ || !scene_) {
            release();
            return error("sky resource creation failed");
        }
        upload(day_, day);
        upload(night_, night);
        WGPUBindGroupEntry sky[4]{};
        sky[0].binding = 2;
        sky[0].textureView = dayView_;
        sky[1].binding = 3;
        sky[1].sampler = sampler_;
        sky[2].binding = 4;
        sky[2].textureView = nightView_;
        sky[3].binding = 5;
        sky[3].sampler = sampler_;
        WGPUBindGroupEntry uniform{};
        uniform.binding = 0;
        uniform.buffer = scene_;
        uniform.size = sizeof(wild::WorldScene);
        if (!group(0, nullptr, 0) || !group(1, nullptr, 0) || !group(2, sky, 4) || !group(3, &uniform, 1)) {
            release();
            return error("bind group creation failed");
        }
        return true;
    }
    // Submit the enclosing encoder before the next encode(): Scene's uniform
    // is reused and queue writes made before submission otherwise overwrite it.
    bool encode(WGPURenderPassEncoder pass, const wild::WorldScene &scene) {
        if (!device_ || !pass)
            return error("invalid encode arguments");
        // WorldScene is a packed sequence of float fields; avoid aliasing its type.
        for (std::size_t i = 0; i < sizeof(scene); i += sizeof(float)) {
            float value;
            std::memcpy(&value, reinterpret_cast<const unsigned char *>(&scene) + i, sizeof(value));
            if (!std::isfinite(value))
                return error("nonfinite scene uniform");
        }
        wgpuQueueWriteBuffer(queue_, scene_, 0, &scene, sizeof(scene));
        wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
        for (unsigned i = 0; i < 4; i++)
            wgpuRenderPassEncoderSetBindGroup(pass, i, groups_[i], 0, nullptr);
        wgpuRenderPassEncoderDraw(pass, 3, 1, 0, 0);
        return true;
    }
    void release() noexcept {
        for (auto &group : groups_) {
            if (group)
                wgpuBindGroupRelease(group);
            group = nullptr;
        }
        if (scene_)
            wgpuBufferRelease(scene_);
        if (sampler_)
            wgpuSamplerRelease(sampler_);
        if (dayView_)
            wgpuTextureViewRelease(dayView_);
        if (nightView_)
            wgpuTextureViewRelease(nightView_);
        if (day_)
            wgpuTextureRelease(day_);
        if (night_)
            wgpuTextureRelease(night_);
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
        day_ = night_ = nullptr;
        dayView_ = nightView_ = nullptr;
        sampler_ = nullptr;
        scene_ = nullptr;
    }
};
} // namespace wild::webgpu
