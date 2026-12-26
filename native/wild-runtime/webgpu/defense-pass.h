#pragma once
#include "../defense-effects.h"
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
class DefensePass {
    WGPUDevice device_ = nullptr;
    WGPUQueue queue_ = nullptr;
    WGPUShaderModule vertex_ = nullptr, fragment_ = nullptr;
    WGPURenderPipeline pipeline_ = nullptr;
    WGPUBuffer vertices_ = nullptr, camera_ = nullptr, scene_ = nullptr;
    WGPUBindGroup groups_[4]{};
    size_t capacity_ = 0;
    unsigned count_ = 0;

  public:
    DefensePass() = default;
    DefensePass(const DefensePass &) = delete;
    DefensePass &operator=(const DefensePass &) = delete;
    DefensePass(DefensePass &&) = delete;
    DefensePass &operator=(DefensePass &&) = delete;
    ~DefensePass() { release(); }
    bool init(WGPUDevice dev, WGPUTextureFormat format, const char *vs, const char *ps) {
        static_assert(sizeof(DefenseVertex) == 44 && sizeof(wild::WorldScene) == 576, "shader layout");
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
        pipeline_ = createPipeline(dev, desc.info, vertex_, "defenseVS", fragment_, "defensePS");
        camera_ = resources::buffer(dev, 64, WGPUBufferUsage_Uniform);
        scene_ = resources::buffer(dev, sizeof(wild::WorldScene), WGPUBufferUsage_Uniform);
        if (!pipeline_ || !camera_ || !scene_) {
            release();
            return false;
        }
        WGPUBindGroupEntry camera{};
        camera.binding = 0;
        camera.buffer = camera_;
        camera.size = 64;
        WGPUBindGroupEntry scene{};
        scene.binding = 0;
        scene.buffer = scene_;
        scene.size = sizeof(wild::WorldScene);
        if (!resources::group(dev, pipeline_, groups_[0], 0, nullptr, 0) ||
            !resources::group(dev, pipeline_, groups_[1], 1, &camera, 1) ||
            !resources::group(dev, pipeline_, groups_[2], 2, nullptr, 0) ||
            !resources::group(dev, pipeline_, groups_[3], 3, &scene, 1)) {
            release();
            return false;
        }
        return true;
    }
    // Submit the previous encoder before changing its vertex or uniform buffers.
    bool update(const std::vector<DefenseVertex> &vertices) {
        constexpr size_t maxBytes = 0x7ffffffcu;
        if (!device_ || vertices.size() % 3 || vertices.size() > std::numeric_limits<unsigned>::max() ||
            vertices.size() > maxBytes / sizeof(DefenseVertex))
            return false;
        for (const auto &v : vertices)
            for (size_t i = 0; i < sizeof(v); i += sizeof(float)) {
                float x;
                std::memcpy(&x, reinterpret_cast<const unsigned char *>(&v) + i, sizeof(x));
                if (!std::isfinite(x))
                    return false;
            }
        if (vertices.empty()) {
            count_ = 0;
            return true;
        }
        if (vertices.size() > capacity_) {
            size_t next = 1;
            while (next < vertices.size())
                next *= 2;
            if (next > maxBytes / sizeof(DefenseVertex))
                next = vertices.size();
            auto buffer = resources::buffer(device_, next * sizeof(DefenseVertex), WGPUBufferUsage_Vertex);
            if (!buffer)
                return false;
            wgpuQueueWriteBuffer(queue_, buffer, 0, vertices.data(), vertices.size() * sizeof(DefenseVertex));
            if (vertices_)
                wgpuBufferRelease(vertices_);
            vertices_ = buffer;
            capacity_ = next;
        } else
            wgpuQueueWriteBuffer(queue_, vertices_, 0, vertices.data(),
                                 vertices.size() * sizeof(DefenseVertex));
        count_ = unsigned(vertices.size());
        return true;
    }
    bool encode(WGPURenderPassEncoder pass, const wild::WorldScene &scene, const float *vp) {
        if (!device_ || !pass || !vp)
            return false;
        for (unsigned i = 0; i < 16; i++)
            if (!std::isfinite(vp[i]))
                return false;
        for (size_t i = 0; i < sizeof(scene); i += sizeof(float)) {
            float x;
            std::memcpy(&x, reinterpret_cast<const unsigned char *>(&scene) + i, sizeof(x));
            if (!std::isfinite(x))
                return false;
        }
        if (!count_)
            return true;
        wgpuQueueWriteBuffer(queue_, camera_, 0, vp, 64);
        wgpuQueueWriteBuffer(queue_, scene_, 0, &scene, sizeof(scene));
        wgpuRenderPassEncoderSetPipeline(pass, pipeline_);
        for (unsigned i = 0; i < 4; i++)
            wgpuRenderPassEncoderSetBindGroup(pass, i, groups_[i], 0, nullptr);
        wgpuRenderPassEncoderSetVertexBuffer(pass, 0, vertices_, 0, uint64_t(count_) * sizeof(DefenseVertex));
        wgpuRenderPassEncoderDraw(pass, count_, 1, 0, 0);
        return true;
    }
    unsigned count() const noexcept { return count_; }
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
        vertices_ = camera_ = scene_ = nullptr;
        capacity_ = 0;
        count_ = 0;
    }
};
} // namespace wild::webgpu
