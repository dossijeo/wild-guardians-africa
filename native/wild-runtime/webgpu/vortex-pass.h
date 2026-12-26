#pragma once
#include "../guardian-vortex.h"
#include "../defense-pipeline.h"
#include "../world-scene.h"
#include "pipeline.h"
#include "pass-resources.h"
#include <webgpu/webgpu.h>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <limits>
#include <vector>
namespace wild::webgpu {
class VortexPass {
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vertex_ = nullptr, fragment_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUBuffer uniforms_ = nullptr;
    WGPUBindGroup groups_[2]{};

  public:
    VortexPass() = default;
    VortexPass(const VortexPass &) = delete;
    VortexPass &operator=(const VortexPass &) = delete;
    VortexPass(VortexPass &&) = delete;
    VortexPass &operator=(VortexPass &&) = delete;
    ~VortexPass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps) {
        if (device_ || !dev || !vs || !*vs || !ps || !*ps ||
            (format != WGPUTextureFormat_BGRA8Unorm && format != WGPUTextureFormat_RGBA8Unorm))
            return false;
        device_ = dev;
        queue_ = wgpuDeviceGetQueue(dev);
        vertex_ = resources::shader(dev, vs);
        fragment_ = resources::shader(dev, ps);
        if (!queue_ || !vertex_ || !fragment_) {
            release();
            return false;
        }
        auto desc = wild::defense::description(format == WGPUTextureFormat_BGRA8Unorm
                                                   ? SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM
                                                   : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM);
        // WebGPU core clips depth; the optional unclippedDepth feature
        // is not requested by the canvas device. Keep SDL's desktop state.
        desc.info.rasterizer_state.enable_depth_clip = true;
        desc.vortex();
        pipeline_ = createPipeline(dev, desc.info, vertex_, "vortexVS", fragment_, "vortexPS");
        uniforms_ = resources::buffer(dev, sizeof(defense::GuardianVortex), WGPUBufferUsage_Uniform);
        WGPUBindGroupEntry params{};
        params.binding = 0;
        params.buffer = uniforms_;
        params.size = sizeof(defense::GuardianVortex);
        if (!pipeline_ || !uniforms_ || !resources::group(dev, pipeline_, groups_[0], 0, nullptr, 0) ||
            !resources::group(dev, pipeline_, groups_[1], 1, &params, 1)) {
            release();
            return false;
        }
        return true;
    }
    bool encode(WGPURenderPassEncoder pass, const WorldActor *actor, const float *vp, float w, float h) {
        if (!actor || actor->time >= 2.2f)
            return true;
        if (!pipeline_)
            return false;
        const auto u = defense::guardianVortex(*actor, vp, false, w, h);
        wgpuQueueWriteBuffer(queue_, uniforms_, 0, &u, sizeof(u));
        wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
        for (unsigned i = 0; i < 2; ++i)
            wgpuRenderPassEncoderSetBindGroup(pass, i, groups_[i], 0, nullptr);
        wgpuRenderPassEncoderDraw(pass, defense::vortexVertices, 1, 0, 0);
        return true;
    }
    void release() noexcept {
        for (auto &g : groups_) {
            if (g)
                wgpuBindGroupRelease(g);
            g = nullptr;
        }
        if (uniforms_)
            wgpuBufferRelease(uniforms_);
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
        uniforms_ = nullptr;
    }
};
} // namespace wild::webgpu
