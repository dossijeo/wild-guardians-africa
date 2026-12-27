#pragma once
#include "../ui-pipeline.h"
#include "pipeline.h"
#include <webgpu/webgpu.h>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <limits>

namespace wild::webgpu {
// Single-threaded owner of UI GPU resources. The device and target are borrowed.
class UiPass {
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vertex_ = nullptr, fragment_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUTexture atlas_ = nullptr, depth_ = nullptr;
    WGPUTextureView atlasView_ = nullptr, depthView_ = nullptr;
    WGPUSampler sampler_ = nullptr;
    WGPUBuffer uniform_ = nullptr, vertices_ = nullptr;
    WGPUBindGroup groups_[4]{};
    std::uint64_t capacity_ = 0;
    unsigned atlasWidth_ = 0, atlasHeight_ = 0, depthWidth_ = 0, depthHeight_ = 0;
    WGPUTexture page_ = nullptr;
    WGPUBindGroup pageGroup_ = nullptr;
    unsigned pageWidth_ = 0, pageHeight_ = 0;
    static constexpr std::uint64_t maxVertexBytes = 0x7ffffffcu;
    static bool error(const char *text) noexcept {
        std::fprintf(stderr, "WebGPU UI: %s\n", text);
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
                               WGPUTextureUsageFlags usage) {
        WGPUTextureDescriptor d{};
        d.size = {w, h, 1};
        d.dimension = WGPUTextureDimension_2D;
        d.format = fmt;
        d.mipLevelCount = 1;
        d.sampleCount = 1;
        d.usage = usage;
        return wgpuDeviceCreateTexture(dev, &d);
    }
    WGPUBuffer buffer(std::uint64_t bytes, WGPUBufferUsageFlags usage) const {
        WGPUBufferDescriptor d{};
        d.size = bytes;
        d.usage = usage | WGPUBufferUsage_CopyDst;
        return wgpuDeviceCreateBuffer(device_, &d);
    }
    WGPUBindGroup makeGroup(unsigned index, const WGPUBindGroupEntry *entries, std::size_t count) {
        const auto layout = wgpuRenderPipelineGetBindGroupLayout(pipeline_, index);
        if (!layout)
            return nullptr;
        WGPUBindGroupDescriptor d{};
        d.layout = layout;
        d.entries = entries;
        d.entryCount = count;
        auto result = wgpuDeviceCreateBindGroup(device_, &d);
        wgpuBindGroupLayoutRelease(layout);
        return result;
    }
    bool group(unsigned index, const WGPUBindGroupEntry *entries, std::size_t count) {
        groups_[index] = makeGroup(index, entries, count);
        return groups_[index] != nullptr;
    }
    bool ensureDepth(unsigned w, unsigned h) {
        if (depth_ && depthView_ && depthWidth_ == w && depthHeight_ == h)
            return true;
        auto tex = texture(device_, WGPUTextureFormat_Depth32Float, w, h, WGPUTextureUsage_RenderAttachment);
        if (!tex)
            return false;
        auto view = wgpuTextureCreateView(tex, nullptr);
        if (!view) {
            wgpuTextureRelease(tex);
            return false;
        }
        if (depthView_)
            wgpuTextureViewRelease(depthView_);
        if (depth_)
            wgpuTextureRelease(depth_);
        depth_ = tex;
        depthView_ = view;
        depthWidth_ = w;
        depthHeight_ = h;
        return true;
    }
    bool ensureVertices(std::uint64_t bytes) {
        if (bytes <= capacity_)
            return true;
        std::uint64_t next = capacity_ ? capacity_ : 4096;
        while (next < bytes) {
            if (next > maxVertexBytes / 2) {
                next = maxVertexBytes;
                break;
            }
            next *= 2;
        }
        if (next < bytes || next > maxVertexBytes)
            return false;
        auto replacement = buffer(next, WGPUBufferUsage_Vertex);
        if (!replacement)
            return false;
        if (vertices_)
            wgpuBufferRelease(vertices_);
        vertices_ = replacement;
        capacity_ = next;
        return true;
    }

  public:
    UiPass() = default;
    UiPass(const UiPass &) = delete;
    UiPass &operator=(const UiPass &) = delete;
    UiPass(UiPass &&) = delete;
    UiPass &operator=(UiPass &&) = delete;
    ~UiPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps,
              const std::uint8_t *rgba, unsigned atlasWidth, unsigned atlasHeight) {
        if (device_)
            return error("already initialized");
        if (!dev || !vs || !*vs || !ps || !*ps || !rgba || !atlasWidth || !atlasHeight || atlasWidth > 8192 ||
            atlasHeight > 8192 ||
            (format != WGPUTextureFormat_BGRA8Unorm && format != WGPUTextureFormat_RGBA8Unorm))
            return error("invalid initialization arguments");
        const std::uint64_t bytes = std::uint64_t(atlasWidth) * atlasHeight * 4;
        if (bytes > std::numeric_limits<std::size_t>::max())
            return error("atlas size overflow");
        device_ = dev;
        atlasWidth_ = atlasWidth;
        atlasHeight_ = atlasHeight;
        queue_ = wgpuDeviceGetQueue(device_);
        vertex_ = shader(device_, vs);
        fragment_ = shader(device_, ps);
        if (!queue_ || !vertex_ || !fragment_) {
            release();
            return error("shader or queue creation failed");
        }
        auto description = wild::ui::description(format == WGPUTextureFormat_BGRA8Unorm
                                                     ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                     : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
        pipeline_ =
            wild::webgpu::createPipeline(device_, description.info, vertex_, "vs_main", fragment_, "ps_main");
        if (!pipeline_) {
            release();
            return error("pipeline creation failed");
        }
        atlas_ = texture(device_, WGPUTextureFormat_RGBA8Unorm, atlasWidth, atlasHeight,
                         WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst);
        if (atlas_)
            atlasView_ = wgpuTextureCreateView(atlas_, nullptr);
        WGPUSamplerDescriptor samplerDesc{};
        samplerDesc.addressModeU = samplerDesc.addressModeV = samplerDesc.addressModeW =
            WGPUAddressMode_ClampToEdge;
        samplerDesc.magFilter = samplerDesc.minFilter = WGPUFilterMode_Linear;
        samplerDesc.mipmapFilter = WGPUMipmapFilterMode_Nearest;
        samplerDesc.lodMinClamp = 0;
        samplerDesc.lodMaxClamp = 32;
        samplerDesc.maxAnisotropy = 1;
        sampler_ = wgpuDeviceCreateSampler(device_, &samplerDesc);
        uniform_ = buffer(4 * sizeof(float), WGPUBufferUsage_Uniform);
        if (!atlas_ || !atlasView_ || !sampler_ || !uniform_) {
            release();
            return error("atlas, sampler or uniform creation failed");
        }
        WGPUImageCopyTexture dest{};
        dest.texture = atlas_;
        dest.aspect = WGPUTextureAspect_All;
        WGPUTextureDataLayout layout{};
        layout.bytesPerRow = atlasWidth * 4;
        layout.rowsPerImage = atlasHeight;
        const WGPUExtent3D size{atlasWidth, atlasHeight, 1};
        wgpuQueueWriteTexture(queue_, &dest, rgba, static_cast<std::size_t>(bytes), &layout, &size);
        WGPUBindGroupEntry u{};
        u.buffer = uniform_;
        u.size = 4 * sizeof(float);
        WGPUBindGroupEntry tex[2]{};
        tex[0].textureView = atlasView_;
        tex[1].binding = 1;
        tex[1].sampler = sampler_;
        if (!group(0, nullptr, 0) || !group(1, &u, 1) || !group(2, tex, 2) || !group(3, &u, 1)) {
            release();
            return error("bind group creation failed");
        }
        return true;
    }
    // Optional short-lived atlas on the same pipeline, depth surface and vertex buffer.
    void closePage() {
        if (pageGroup_)
            wgpuBindGroupRelease(pageGroup_);
        if (page_)
            wgpuTextureRelease(page_);
        pageGroup_ = nullptr;
        page_ = nullptr;
        pageWidth_ = pageHeight_ = 0;
    }
    bool writePage(unsigned x, unsigned y, unsigned w, unsigned h, const uint8_t *pixels, bool atlas = false) {
        const auto texture = atlas ? atlas_ : page_;
        const auto tw = atlas ? atlasWidth_ : pageWidth_, th = atlas ? atlasHeight_ : pageHeight_;
        if (!texture || !pixels || !w || !h || w > tw || h > th || x > tw - w || y > th - h)
            return false;
        WGPUImageCopyTexture dest{};
        dest.texture = texture;
        dest.origin = {x, y, 0};
        dest.aspect = WGPUTextureAspect_All;
        WGPUTextureDataLayout layout{};
        layout.bytesPerRow = 4 * w;
        layout.rowsPerImage = h;
        const WGPUExtent3D size{w, h, 1};
        wgpuQueueWriteTexture(queue_, &dest, pixels, size_t(w) * h * 4, &layout, &size);
        return true;
    }
    bool openPage(unsigned w, unsigned h, unsigned spareRows, const uint8_t *pixels) {
        if (!pipeline_ || page_ || !pixels || !w || !h || w > 4096 || h > 4096 || spareRows > 4096 - h)
            return false;
        pageWidth_ = w;
        pageHeight_ = h + spareRows;
        page_ = texture(device_, WGPUTextureFormat_RGBA8Unorm, w, pageHeight_,
                        WGPUTextureUsage_TextureBinding | WGPUTextureUsage_CopyDst);
        if (!page_)
            return false;
        auto view = wgpuTextureCreateView(page_, nullptr);
        if (!view) {
            closePage();
            return false;
        }
        WGPUBindGroupEntry tex[2]{};
        tex[0].textureView = view;
        tex[1].binding = 1;
        tex[1].sampler = sampler_;
        pageGroup_ = makeGroup(2, tex, 2);
        wgpuTextureViewRelease(view);
        if (!pageGroup_ || !writePage(0, 0, w, h, pixels)) {
            closePage();
            return false;
        }
        return true;
    }
    // Record world and UI in order into a single render pass and submission.
    template <class Prepare, class Background>
    bool draw(WGPUTextureView target, unsigned width, unsigned height, const UiVertex *vertices,
              std::size_t count, Prepare &&prepare, Background &&background, bool page = false,
              void (*capture)(unsigned, unsigned) = nullptr) {
        if (!device_ || !target || !width || !height || width > 8192 || height > 8192 ||
            (count && !vertices) || count > std::numeric_limits<std::uint32_t>::max() ||
            count > maxVertexBytes / sizeof(UiVertex))
            return error("invalid draw arguments");
        const auto bytes = static_cast<std::uint64_t>(count) * sizeof(UiVertex);
        if (!ensureDepth(width, height) || (bytes && !ensureVertices(bytes)))
            return error("draw resources unavailable");
        if (page && !pageGroup_)
            return false;
        const float params[4] = {float(width), float(height), float(page ? pageWidth_ : atlasWidth_),
                                 float(page ? pageHeight_ : atlasHeight_)};
        wgpuQueueWriteBuffer(queue_, uniform_, 0, params, sizeof(params));
        if (bytes)
            wgpuQueueWriteBuffer(queue_, vertices_, 0, vertices, static_cast<std::size_t>(bytes));
        auto encoder = wgpuDeviceCreateCommandEncoder(device_, nullptr);
        if (!encoder)
            return error("command encoder creation failed");
        if (!prepare(encoder)) {
            wgpuCommandEncoderRelease(encoder);
            return false;
        }
        WGPURenderPassColorAttachment color{};
        color.view = target;
        color.depthSlice = WGPU_DEPTH_SLICE_UNDEFINED;
        color.loadOp = WGPULoadOp_Clear;
        color.storeOp = WGPUStoreOp_Store;
        color.clearValue = {16. / 255, 24. / 255, 32. / 255, 1};
        WGPURenderPassDepthStencilAttachment z{};
        z.view = depthView_;
        z.depthLoadOp = WGPULoadOp_Clear;
        z.depthStoreOp = WGPUStoreOp_Discard;
        z.depthClearValue = 1;
        WGPURenderPassDescriptor d{};
        d.colorAttachments = &color;
        d.colorAttachmentCount = 1;
        d.depthStencilAttachment = &z;
        auto pass = wgpuCommandEncoderBeginRenderPass(encoder, &d);
        if (!pass) {
            wgpuCommandEncoderRelease(encoder);
            return error("render pass creation failed");
        }
        if (!background(pass)) {
            wgpuRenderPassEncoderEnd(pass);
            wgpuRenderPassEncoderRelease(pass);
            wgpuCommandEncoderRelease(encoder);
            return error("background encoding failed");
        }
        auto submit = [&]() {
            wgpuRenderPassEncoderEnd(pass);
            wgpuRenderPassEncoderRelease(pass);
            const auto commands = wgpuCommandEncoderFinish(encoder, nullptr);
            wgpuCommandEncoderRelease(encoder);
            if (!commands)
                return error("command buffer creation failed");
            wgpuQueueSubmit(queue_, 1, &commands);
            wgpuCommandBufferRelease(commands);
            return true;
        };
        // Split only the save frame. Copy the world before drawing the HUD.
        if (capture) {
            if (!submit()) return false;
            capture(width, height);
            color.loadOp = WGPULoadOp_Load;
            encoder = wgpuDeviceCreateCommandEncoder(device_, nullptr);
            if (!encoder) return false;
            pass = wgpuCommandEncoderBeginRenderPass(encoder, &d);
            if (!pass) {
                wgpuCommandEncoderRelease(encoder);
                return false;
            }
        }
        wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
        for (unsigned i = 0; i < 4; i++)
            wgpuRenderPassEncoderSetBindGroup(pass, i, (page && i == 2) ? pageGroup_ : groups_[i], 0,
                                              nullptr);
        if (bytes) {
            wgpuRenderPassEncoderSetVertexBuffer(pass, 0, vertices_, 0, bytes);
            wgpuRenderPassEncoderDraw(pass, static_cast<std::uint32_t>(count), 1, 0, 0);
        }
        return submit();
    }
    void release() noexcept {
        closePage();
        for (auto &group : groups_) {
            if (group)
                wgpuBindGroupRelease(group);
            group = nullptr;
        }
        if (vertices_)
            wgpuBufferRelease(vertices_);
        if (uniform_)
            wgpuBufferRelease(uniform_);
        if (sampler_)
            wgpuSamplerRelease(sampler_);
        if (atlasView_)
            wgpuTextureViewRelease(atlasView_);
        if (depthView_)
            wgpuTextureViewRelease(depthView_);
        if (atlas_)
            wgpuTextureRelease(atlas_);
        if (depth_)
            wgpuTextureRelease(depth_);
        if (pipeline_)
            wgpuRenderPipelineRelease(pipeline_);
        if (vertex_)
            wgpuShaderModuleRelease(vertex_);
        if (fragment_)
            wgpuShaderModuleRelease(fragment_);
        if (queue_)
            wgpuQueueRelease(queue_);
        queue_ = nullptr;
        vertex_ = fragment_ = nullptr;
        pipeline_ = nullptr;
        atlas_ = depth_ = nullptr;
        atlasView_ = depthView_ = nullptr;
        sampler_ = nullptr;
        uniform_ = vertices_ = nullptr;
        device_ = nullptr;
        capacity_ = 0;
        atlasWidth_ = atlasHeight_ = depthWidth_ = depthHeight_ = 0;
    }
};
} // namespace wild::webgpu
