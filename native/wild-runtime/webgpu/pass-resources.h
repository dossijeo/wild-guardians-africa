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
// scratch can alias the source or hold only the first reduced level.
inline void uploadSquare(WGPUQueue queue, WGPUTexture image, const uint8_t *pixels, unsigned width,
                         uint8_t *scratch) {
    WGPUImageCopyTexture dest{};
    dest.texture = image;
    dest.aspect = WGPUTextureAspect_All;
    WGPUTextureDataLayout layout{};
    // writeTexture snapshots its input. Reuse the consumed RGBA8 staging
    // area for each smaller level, with no additional download or readback.
    for (unsigned side = width; side; side >>= 1) {
        layout.bytesPerRow = side * 4;
        layout.rowsPerImage = side;
        const WGPUExtent3D size{side, side, 1};
        wgpuQueueWriteTexture(queue, &dest, pixels, side * side * 4, &layout, &size);
        ++dest.mipLevel;
        unsigned dst = 0;
        for (unsigned y = 0; y + 1 < side; y += 2)
            for (unsigned x = 0; x + 1 < side; x += 2) {
                auto src = pixels + 4 * (y * side + x);
                for (unsigned c = 0; c < 4; ++c)
                    scratch[dst++] =
                        uint8_t((src[c] + src[c + 4] + src[c + side * 4] + src[c + side * 4 + 4] + 2) / 4);
            }
        pixels = scratch;
    }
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
