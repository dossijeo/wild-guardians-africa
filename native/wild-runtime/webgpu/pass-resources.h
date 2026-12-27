#pragma once
#include <webgpu/webgpu.h>
#include "../block-texture.h"
#include "../rgba-mip.h"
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
// WebGPU copies use the physical block extent, including 2x2 and 1x1.
inline void uploadBlocks(WGPUQueue queue, WGPUTexture image, const uint8_t *data,
                         wild::texture::Level level) {
    WGPUImageCopyTexture dest{};
    dest.texture = image;
    dest.aspect = WGPUTextureAspect_All;
    WGPUTextureDataLayout layout{};
    for (;; level = level.next(), ++dest.mipLevel) {
        layout.bytesPerRow = uint32_t(level.row());
        layout.rowsPerImage = level.rows();
        const WGPUExtent3D size{(level.width + 3u) & ~3u, level.rows() * 4, 1};
        wgpuQueueWriteTexture(queue, &dest, data, level.bytes(), &layout, &size);
        if (level.last()) break;
        data += level.bytes();
    }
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
        wild::texture::reduceSquare(pixels, side, scratch);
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
