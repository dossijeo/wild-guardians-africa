#pragma once

#include <SDL3/SDL.h>
#include "ui-vertex.h"
#include <cstdint>
#include <cstring>
#include <vector>

// Positions are in swapchain pixels, UVs in atlas coordinates. Negative U
// draws an untextured rectangle. Straight-alpha RGBA, in painter's order.


class UiRenderer {
  public:
    static constexpr Uint32 maxVertices = 6 * 8192;

    bool init(SDL_GPUDevice *device, SDL_GPUTextureFormat format, const uint8_t *pixels, Uint32 width,
              Uint32 height, bool pencil = false, bool streamingBgra = false, bool astc = false,
              bool alsoMenu = false) {
        gpu_ = device;
        pencil_ = pencil;
        astc_ = astc;
        atlasWidth_ = width;
        atlasHeight_ = height;
        if ((!pixels && !streamingBgra) || !width || !height || width > 8192 || height > 8192 ||
            uint64_t(width) * height * 4 > UINT32_MAX) {
            SDL_SetError("Atlas de interfaz inválido");
            return false;
        }
        SDL_GPUTextureCreateInfo textureInfo{};
        textureInfo.type = SDL_GPU_TEXTURETYPE_2D;
        textureInfo.format =
            streamingBgra ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        if (astc) textureInfo.format = SDL_GPU_TEXTUREFORMAT_ASTC_4x4_UNORM;
        textureInfo.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER;
        textureInfo.width = width;
        textureInfo.height = height;
        textureInfo.layer_count_or_depth = 1;
        textureInfo.num_levels = 1;
        textureInfo.sample_count = SDL_GPU_SAMPLECOUNT_1;
        atlas_ = SDL_CreateGPUTexture(gpu_, &textureInfo);
        if (!atlas_)
            return false;
        SDL_GPUBufferCreateInfo bufferInfo{};
        bufferInfo.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
        capacity_ = streamingBgra ? 12 : maxVertices;
        bufferInfo.size = capacity_ * sizeof(UiVertex);
        vertices_ = SDL_CreateGPUBuffer(gpu_, &bufferInfo);
        SDL_GPUTransferBufferCreateInfo transferInfo{};
        transferInfo.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        transferInfo.size = bufferInfo.size;
        transfer_ = SDL_CreateGPUTransferBuffer(gpu_, &transferInfo);
        if (!vertices_ || !transfer_)
            return false;
        SDL_GPUSamplerCreateInfo samplerInfo{};
        samplerInfo.min_filter = samplerInfo.mag_filter = SDL_GPU_FILTER_LINEAR;
        samplerInfo.mipmap_mode = SDL_GPU_SAMPLERMIPMAPMODE_NEAREST;
        samplerInfo.address_mode_u = samplerInfo.address_mode_v = samplerInfo.address_mode_w =
            SDL_GPU_SAMPLERADDRESSMODE_CLAMP_TO_EDGE;
        sampler_ = SDL_CreateGPUSampler(gpu_, &samplerInfo);
        if (streamingBgra) {
            transferInfo.size = width * height * 4;
            videoTransfer_ = SDL_CreateGPUTransferBuffer(gpu_, &transferInfo);
            if (!videoTransfer_)
                return false;
        }
        if (!sampler_ || (!streamingBgra && !uploadAtlas(pixels, width, height)))
            return false;
        return createPipeline(format, alsoMenu);
    }

    // Cycle staging storage and texture independently of in-flight frames.
    bool uploadFrame(SDL_GPUCommandBuffer *cmd, const uint8_t *pixels) {
        if (!videoTransfer_ || !pixels)
            return false;
        void *mapped = SDL_MapGPUTransferBuffer(gpu_, videoTransfer_, true);
        if (!mapped)
            return false;
        std::memcpy(mapped, pixels, atlasWidth_ * atlasHeight_ * 4u);
        SDL_UnmapGPUTransferBuffer(gpu_, videoTransfer_);
        auto *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy)
            return false;
        SDL_GPUTextureTransferInfo source{videoTransfer_, 0, atlasWidth_, atlasHeight_};
        SDL_GPUTextureRegion dst{};
        dst.texture = atlas_;
        dst.w = atlasWidth_;
        dst.h = atlasHeight_;
        dst.d = 1;
        SDL_UploadToGPUTexture(copy, &source, &dst, true);
        SDL_EndGPUCopyPass(copy);
        return true;
    }

    // Must be called before beginning the render pass for this command buffer.
    bool uploadPhoto(SDL_GPUCommandBuffer *cmd, const uint8_t *rgba, Uint32 x, Uint32 y, Uint32 w, Uint32 h) {
        if (!cmd || !rgba || x > atlasWidth_ || y > atlasHeight_ ||
            !w || !h || w > atlasWidth_ - x || h > atlasHeight_ - y) return false;
#ifdef WILD_ASTC_TEXTURES
        if (astc_) {
            if (x + w > atlasWidth_ / 4 || h > (atlasHeight_ - y) / 4) return false;
            // Each thumbnail pixel is one constant-color LDR block in the
            // reserved strip. No encoder or RGBA copy of the atlas is needed.
            std::vector<uint8_t> blocks(size_t(w) * h * 16, 255);
            for (size_t i = 0; i < size_t(w) * h; ++i) {
                auto *block = blocks.data() + i * 16;
                block[0] = 0xfc;
                block[1] = 0xfd;
                for (int c = 0; c < 4; ++c)
                    block[8 + c * 2] = block[9 + c * 2] = rgba[i * 4 + c];
            }
            return uploadAtlas(blocks.data(), w * 4, h * 4, cmd, x * 4, y);
        }
#endif
        return uploadAtlas(rgba, w, h, cmd, x, y);
    }

    bool prepare(SDL_GPUCommandBuffer *cmd, const std::vector<UiVertex> &input) {
        count_ = 0;
        if (input.size() > capacity_ || input.size() % 3) {
            SDL_SetError("Demasiados vértices de interfaz o triángulo incompleto");
            return false;
        }
        if (input.empty())
            return true;
        const Uint32 bytes = static_cast<Uint32>(input.size() * sizeof(UiVertex));
        void *mapped = SDL_MapGPUTransferBuffer(gpu_, transfer_, true);
        if (!mapped)
            return false;
        std::memcpy(mapped, input.data(), bytes);
        SDL_UnmapGPUTransferBuffer(gpu_, transfer_);
        SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy)
            return false;
        SDL_GPUTransferBufferLocation source{transfer_, 0};
        SDL_GPUBufferRegion dest{vertices_, 0, bytes};
        SDL_UploadToGPUBuffer(copy, &source, &dest, true);
        SDL_EndGPUCopyPass(copy);
        count_ = static_cast<Uint32>(input.size());
        return true;
    }

    void draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, Uint32 width, Uint32 height,
              float pencilProgress = 1.f, float pencilSeed = 0.f, bool menuPass = false) const {
        if (!count_)
            return;
        const float dimensions[4] = {float(width), float(height), float(atlasWidth_), float(atlasHeight_)};
        SDL_PushGPUVertexUniformData(cmd, 0, dimensions, sizeof(dimensions));
        SDL_PushGPUFragmentUniformData(cmd, 0, dimensions, sizeof(dimensions));
        if (pencil_) {
            const float pencilParams[4] = {pencilProgress, pencilSeed, float(atlasWidth_) * .5f,
                                           float(atlasHeight_)};
            SDL_PushGPUFragmentUniformData(cmd, 1, pencilParams, sizeof(pencilParams));
        }
        SDL_BindGPUGraphicsPipeline(pass, menuPass ? menuPipeline_ : pipeline_);
        const SDL_GPUBufferBinding vertex{vertices_, 0};
        const SDL_GPUTextureSamplerBinding texture{atlas_, sampler_};
        SDL_BindGPUVertexBuffers(pass, 0, &vertex, 1);
        SDL_BindGPUFragmentSamplers(pass, 0, &texture, 1);
        SDL_DrawGPUPrimitives(pass, count_, 1, 0, 0);
    }

    // Device must be idle and still valid when this is called.
    void release() {
        if (!gpu_)
            return;
        if (menuPipeline_)
            SDL_ReleaseGPUGraphicsPipeline(gpu_, menuPipeline_);
        if (pipeline_)
            SDL_ReleaseGPUGraphicsPipeline(gpu_, pipeline_);
        if (sampler_)
            SDL_ReleaseGPUSampler(gpu_, sampler_);
        if (atlas_)
            SDL_ReleaseGPUTexture(gpu_, atlas_);
        if (vertices_)
            SDL_ReleaseGPUBuffer(gpu_, vertices_);
        if (transfer_)
            SDL_ReleaseGPUTransferBuffer(gpu_, transfer_);
        if (videoTransfer_)
            SDL_ReleaseGPUTransferBuffer(gpu_, videoTransfer_);
        gpu_ = nullptr;
    }

  private:
    SDL_GPUDevice *gpu_ = nullptr;
    SDL_GPUTexture *atlas_ = nullptr;
    SDL_GPUSampler *sampler_ = nullptr;
    SDL_GPUBuffer *vertices_ = nullptr;
    SDL_GPUTransferBuffer *transfer_ = nullptr, *videoTransfer_ = nullptr;
    SDL_GPUGraphicsPipeline *pipeline_ = nullptr, *menuPipeline_ = nullptr;
    Uint32 count_ = 0, capacity_ = maxVertices;
    Uint32 atlasWidth_ = 0, atlasHeight_ = 0;
    bool pencil_ = false, astc_ = false;

    bool uploadAtlas(const uint8_t *pixels, Uint32 width, Uint32 height,
                     SDL_GPUCommandBuffer *frame = nullptr, Uint32 x = 0, Uint32 y = 0) {
        SDL_GPUTransferBufferCreateInfo info{};
        info.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        info.size = width * height * (astc_ ? 1 : 4);
        SDL_GPUTransferBuffer *transfer = SDL_CreateGPUTransferBuffer(gpu_, &info);
        if (!transfer)
            return false;
        void *mapped = SDL_MapGPUTransferBuffer(gpu_, transfer, false);
        if (!mapped) {
            SDL_ReleaseGPUTransferBuffer(gpu_, transfer);
            return false;
        }
        std::memcpy(mapped, pixels, info.size);
        SDL_UnmapGPUTransferBuffer(gpu_, transfer);
        SDL_GPUCommandBuffer *cmd = frame ? frame : SDL_AcquireGPUCommandBuffer(gpu_);
        if (!cmd) {
            SDL_ReleaseGPUTransferBuffer(gpu_, transfer);
            return false;
        }
        SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cmd);
        if (!copy) {
            if (!frame) SDL_CancelGPUCommandBuffer(cmd);
            SDL_ReleaseGPUTransferBuffer(gpu_, transfer);
            return false;
        }
        SDL_GPUTextureTransferInfo source{};
        source.transfer_buffer = transfer;
        source.pixels_per_row = width;
        source.rows_per_layer = height;
        SDL_GPUTextureRegion dest{};
        dest.texture = atlas_;
        dest.x = x;
        dest.y = y;
        dest.w = width;
        dest.h = height;
        dest.d = 1;
        SDL_UploadToGPUTexture(copy, &source, &dest, false);
        SDL_EndGPUCopyPass(copy);
        const bool ok = frame || SDL_SubmitGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(gpu_, transfer);
        return ok;
    }

    bool createPipeline(SDL_GPUTextureFormat format, bool alsoMenu);
};
