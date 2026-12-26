#pragma once
#include <webgpu/webgpu.h>
#include <cstddef>
#include <cstdint>

namespace wild::webgpu::resources {
inline WGPUShaderModule shader(WGPUDevice dev, const char *text) {
    WGPUShaderModuleWGSLDescriptor source{};
    source.chain.sType = WGPUSType_ShaderModuleWGSLDescriptor;
    source.code = text;
    WGPUShaderModuleDescriptor desc{};
    desc.nextInChain = &source.chain;
    return wgpuDeviceCreateShaderModule(dev, &desc);
}
inline WGPUTexture texture(WGPUDevice dev, WGPUTextureFormat fmt, unsigned w, unsigned h,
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
inline WGPUBuffer buffer(WGPUDevice dev, std::uint64_t size, WGPUBufferUsageFlags usage) {
    WGPUBufferDescriptor d{};
    d.size = size;
    d.usage = usage | WGPUBufferUsage_CopyDst;
    return wgpuDeviceCreateBuffer(dev, &d);
}
inline bool group(WGPUDevice dev, WGPURenderPipeline pipeline, WGPUBindGroup &group, unsigned index,
                  const WGPUBindGroupEntry *entries, std::size_t count) {
    auto layout = wgpuRenderPipelineGetBindGroupLayout(pipeline, index);
    if (!layout)
        return false;
    WGPUBindGroupDescriptor d{};
    d.layout = layout;
    d.entries = entries;
    d.entryCount = count;
    group = wgpuDeviceCreateBindGroup(dev, &d);
    wgpuBindGroupLayoutRelease(layout);
    return group != nullptr;
}
} // namespace wild::webgpu::resources
