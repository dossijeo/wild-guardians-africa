#pragma once
#include "../geometry/dispatch.h"
#include "pass-resources.h"

namespace wild::webgpu {
// One immutable set of world-space meshlets. Compute writes the arguments
// of a reusable render bundle, without a count readback or a CPU draw loop.
class GeometrySelection {
    geometry::SelectionBatch<void> batch_{};
    WGPUComputePipeline pipeline_ = nullptr;
    WGPUBuffer clusters_ = nullptr, commands_ = nullptr, compact_ = nullptr, uniform_ = nullptr;
    WGPUBindGroup groups_[3]{};

    bool bind(WGPUDevice device, unsigned index, WGPUBuffer first, WGPUBuffer second = nullptr) {
        auto layout = wgpuComputePipelineGetBindGroupLayout(pipeline_, index);
        if (!layout) return false;
        WGPUBindGroupEntry entries[2]{};
        entries[0].buffer = first;
        entries[0].size = wgpuBufferGetSize(first);
        entries[1].binding = 1;
        entries[1].buffer = second;
        if (second) entries[1].size = wgpuBufferGetSize(second);
        WGPUBindGroupDescriptor d{};
        d.layout = layout;
        d.entries = entries;
        d.entryCount = second ? 2 : 1;
        groups_[index] = wgpuDeviceCreateBindGroup(device, &d);
        wgpuBindGroupLayoutRelease(layout);
        return groups_[index] != nullptr;
    }

  public:
    GeometrySelection() = default;
    GeometrySelection(const GeometrySelection &) = delete;
    GeometrySelection &operator=(const GeometrySelection &) = delete;
    ~GeometrySelection() { release(); }

    bool init(WGPUDevice device, WGPUQueue queue, const char *shader,
              const std::vector<geometry::Meshlet> &meshlets, uint64_t budget) {
        if (pipeline_ || meshlets.empty() || meshlets.size() > UINT32_MAX) return false;
        geometry::DispatchPlan plan;
        std::vector<geometry::SelectionBatch<void>> jobs{{{0, uint32_t(meshlets.size())}, {}}};
        if (plan.prepare(jobs, budget)) return false;
        batch_ = jobs.front();
        WGPUComputePipelineDescriptor d{};
        d.compute.module = resources::shader(device, shader);
        if (!d.compute.module) return false;
        d.compute.entryPoint = "selectCS";
        pipeline_ = wgpuDeviceCreateComputePipeline(device, &d);
        wgpuShaderModuleRelease(d.compute.module);
        if (!pipeline_) return false;
        const auto bytes = meshlets.size() * sizeof(geometry::Meshlet);
        clusters_ = resources::buffer(device, bytes, WGPUBufferUsage_Storage);
        commands_ = resources::buffer(device, plan.commandBytes, WGPUBufferUsage_Storage | WGPUBufferUsage_Indirect);
        compact_ = resources::buffer(device, plan.outputBytes, WGPUBufferUsage_Storage);
        uniform_ = resources::buffer(device, sizeof(geometry::Uniforms), WGPUBufferUsage_Uniform);
        if (!clusters_ || !commands_ || !compact_ || !uniform_) return false;
        wgpuQueueWriteBuffer(queue, clusters_, 0, meshlets.data(), bytes);
        // No instances. The shader never reads transforms for this range.
        return bind(device, 0, clusters_, clusters_) && bind(device, 1, commands_, compact_) &&
               bind(device, 2, uniform_);
    }

    bool record(WGPUCommandEncoder encoder, WGPUQueue queue, const geometry::View &view) const {
        if (!pipeline_ || !std::isfinite(view.eyeScale[3]) || view.eyeScale[3] <= 0) return false;
        const auto u = geometry::uniforms(view, batch_);
        wgpuQueueWriteBuffer(queue, uniform_, 0, &u, sizeof(u));
        auto pass = wgpuCommandEncoderBeginComputePass(encoder, nullptr);
        if (!pass) return false;
        wgpuComputePassEncoderSetPipeline(pass, pipeline_);
        for (unsigned i = 0; i < 3; ++i)
            wgpuComputePassEncoderSetBindGroup(pass, i, groups_[i], 0, nullptr);
        wgpuComputePassEncoderDispatchWorkgroups(pass, geometry::groupsX(batch_), u.tiles, 1);
        wgpuComputePassEncoderEnd(pass);
        wgpuComputePassEncoderRelease(pass);
        return true;
    }

    void encode(WGPURenderBundleEncoder encoder) const {
        for (uint32_t i = 0; i < batch_.draws.count; ++i)
            wgpuRenderBundleEncoderDrawIndexedIndirect(encoder, commands_, (batch_.draws.first + i) * geometry::commandSize);
    }

    void release() {
        for (auto &g : groups_) {
            if (g) wgpuBindGroupRelease(g);
            g = nullptr;
        }
        for (auto b : {clusters_, commands_, compact_, uniform_})
            if (b) wgpuBufferRelease(b);
        clusters_ = commands_ = compact_ = uniform_ = nullptr;
        if (pipeline_) wgpuComputePipelineRelease(pipeline_);
        pipeline_ = nullptr;
    }
};
} // namespace wild::webgpu
