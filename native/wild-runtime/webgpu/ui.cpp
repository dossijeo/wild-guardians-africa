// Single frame integration probe. No SDL runtime or graphics API emulation.
#include "../ui-pipeline.h"
#include "pipeline.h"
#include "shaders.h"
#include <emscripten/emscripten.h>
#include <emscripten/html5_webgpu.h>

namespace {
WGPUShaderModule shader(WGPUDevice dev, const char *text) {
    WGPUShaderModuleWGSLDescriptor wgsl{};
    wgsl.chain.sType = WGPUSType_ShaderModuleWGSLDescriptor;
    wgsl.code = text;
    WGPUShaderModuleDescriptor desc{};
    desc.nextInChain = &wgsl.chain;
    return wgpuDeviceCreateShaderModule(dev, &desc);
}
WGPUTexture texture(WGPUDevice dev, WGPUTextureFormat fmt, unsigned w, unsigned h,
                    WGPUTextureUsageFlags flags) {
    WGPUTextureDescriptor d{};
    d.size = {w, h, 1};
    d.dimension = WGPUTextureDimension_2D;
    d.format = fmt;
    d.mipLevelCount = 1;
    d.sampleCount = 1;
    d.usage = flags;
    return wgpuDeviceCreateTexture(dev, &d);
}
void bind(WGPUDevice dev, WGPURenderPipeline pipeline, WGPURenderPassEncoder pass, unsigned index,
          const WGPUBindGroupEntry *entries = nullptr, size_t count = 0) {
    auto layout = wgpuRenderPipelineGetBindGroupLayout(pipeline, index);
    WGPUBindGroupDescriptor d{};
    d.layout = layout;
    d.entries = entries;
    d.entryCount = count;
    auto group = wgpuDeviceCreateBindGroup(dev, &d);
    wgpuRenderPassEncoderSetBindGroup(pass, index, group, 0, nullptr);
    wgpuBindGroupRelease(group);
    wgpuBindGroupLayoutRelease(layout);
}
} // namespace
extern "C" EMSCRIPTEN_KEEPALIVE int wildDraw(int bgra) {
    const auto dev = emscripten_webgpu_get_device();
    if (!dev)
        return 0;
    auto desc = wild::ui::description(bgra ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                           : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
    auto vs = shader(dev, vertexSource), ps = shader(dev, fragmentSource);
    auto pipeline = wild::webgpu::createPipeline(dev, desc.info, vs, "vs_main", ps, "ps_main");
    wgpuShaderModuleRelease(vs);
    wgpuShaderModuleRelease(ps);
    if (!pipeline) {
        wgpuDeviceRelease(dev);
        return 0;
    }
    auto instance = wgpuCreateInstance(nullptr);
    WGPUSurfaceDescriptorFromCanvasHTMLSelector html{};
    html.chain.sType = WGPUSType_SurfaceDescriptorFromCanvasHTMLSelector;
    html.selector = "#wild";
    WGPUSurfaceDescriptor sd{};
    sd.nextInChain = &html.chain;
    auto surface = wgpuInstanceCreateSurface(instance, &sd);
    WGPUSurfaceConfiguration cfg{};
    cfg.device = dev;
    cfg.width = 320;
    cfg.height = 180;
    cfg.presentMode = WGPUPresentMode_Fifo;
    cfg.usage = WGPUTextureUsage_RenderAttachment;
    cfg.format = bgra ? WGPUTextureFormat_BGRA8Unorm : WGPUTextureFormat_RGBA8Unorm;
    wgpuSurfaceConfigure(surface, &cfg);
    WGPUSurfaceTexture next{};
    wgpuSurfaceGetCurrentTexture(surface, &next);
    if (!next.texture) {
        wgpuSurfaceRelease(surface);
        wgpuInstanceRelease(instance);
        wgpuRenderPipelineRelease(pipeline);
        wgpuDeviceRelease(dev);
        return 0;
    }
    auto target = wgpuTextureCreateView(next.texture, nullptr);
    auto depth = texture(dev, WGPUTextureFormat_Depth32Float, 320, 180, WGPUTextureUsage_RenderAttachment);
    auto depthView = wgpuTextureCreateView(depth, nullptr);
    auto queue = wgpuDeviceGetQueue(dev);
    auto atlas = texture(dev, WGPUTextureFormat_RGBA8Unorm, 2, 2,
                         WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst);
    auto view = wgpuTextureCreateView(atlas, nullptr);
    WGPUImageCopyTexture dest{};
    dest.texture = atlas;
    dest.aspect = WGPUTextureAspect_All;
    WGPUTextureDataLayout layout{};
    layout.bytesPerRow = 8;
    layout.rowsPerImage = 2;
    constexpr unsigned char pixels[] = {238, 174, 79, 255, 46,  174, 130, 128,
                                        134, 80,  60, 255, 150, 108, 32,  255};
    const WGPUExtent3D size{2, 2, 1};
    wgpuQueueWriteTexture(queue, &dest, pixels, sizeof(pixels), &layout, &size);
    auto sampler = wgpuDeviceCreateSampler(dev, nullptr);
    auto upload = [&](auto &data, WGPUBufferUsageFlags usage) {
        WGPUBufferDescriptor d{};
        d.usage = usage | WGPUBufferUsage_CopyDst;
        d.size = sizeof(data);
        auto b = wgpuDeviceCreateBuffer(dev, &d);
        wgpuQueueWriteBuffer(queue, b, 0, data, sizeof(data));
        return b;
    };
    const float params[] = {320, 180, 2, 2};
    auto uniforms = upload(params, WGPUBufferUsage_Uniform);
    auto vertex = [](float u, float v) {
        return UiVertex{16 + 288 * u, 16 + 148 * v, u, v, 1, 1, 1, 1, 0, 0, 1, 1};
    };
    const UiVertex vertices[] = {vertex(0, 0), vertex(0, 1), vertex(1, 1),
                                 vertex(1, 1), vertex(1, 0), vertex(0, 0)};
    auto verts = upload(vertices, WGPUBufferUsage_Vertex);
    auto encoder = wgpuDeviceCreateCommandEncoder(dev, nullptr);
    WGPURenderPassColorAttachment color{};
    color.view = target;
    color.depthSlice = WGPU_DEPTH_SLICE_UNDEFINED;
    color.loadOp = WGPULoadOp_Clear;
    color.storeOp = WGPUStoreOp_Store;
    color.clearValue = {16. / 255, 24. / 255, 32. / 255, 1};
    WGPURenderPassDepthStencilAttachment z{};
    z.view = depthView;
    z.depthLoadOp = WGPULoadOp_Clear;
    z.depthStoreOp = WGPUStoreOp_Discard;
    z.depthClearValue = 1;
    WGPURenderPassDescriptor passInfo{};
    passInfo.colorAttachments = &color;
    passInfo.colorAttachmentCount = 1;
    passInfo.depthStencilAttachment = &z;
    auto pass = wgpuCommandEncoderBeginRenderPass(encoder, &passInfo);
    wgpuRenderPassEncoderSetPipeline(pass, pipeline);
    WGPUBindGroupEntry u{};
    u.buffer = uniforms;
    u.size = sizeof(params);
    WGPUBindGroupEntry tex[2]{};
    tex[0].textureView = view;
    tex[1].binding = 1;
    tex[1].sampler = sampler;
    bind(dev, pipeline, pass, 0);
    bind(dev, pipeline, pass, 1, &u, 1);
    bind(dev, pipeline, pass, 2, tex, 2);
    bind(dev, pipeline, pass, 3, &u, 1);
    wgpuRenderPassEncoderSetVertexBuffer(pass, 0, verts, 0, sizeof(vertices));
    wgpuRenderPassEncoderDraw(pass, 6, 1, 0, 0);
    wgpuRenderPassEncoderEnd(pass);
    wgpuRenderPassEncoderRelease(pass);
    auto buffer = wgpuCommandEncoderFinish(encoder, nullptr);
    wgpuQueueSubmit(queue, 1, &buffer);
    wgpuCommandBufferRelease(buffer);
    wgpuCommandEncoderRelease(encoder);
    wgpuBufferRelease(verts);
    wgpuBufferRelease(uniforms);
    wgpuSamplerRelease(sampler);
    wgpuTextureViewRelease(view);
    wgpuTextureRelease(atlas);
    wgpuTextureViewRelease(depthView);
    wgpuTextureRelease(depth);
    wgpuTextureViewRelease(target);
    wgpuTextureRelease(next.texture);
    wgpuQueueRelease(queue);
    wgpuSurfaceRelease(surface);
    wgpuInstanceRelease(instance);
    wgpuRenderPipelineRelease(pipeline);
    wgpuDeviceRelease(dev);
    return 1;
}
