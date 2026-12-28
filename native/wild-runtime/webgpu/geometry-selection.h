#pragma once
#include "../geometry/dispatch.h"
#include "../world-geometry-plan.h"
#include "../world-instances.h"
#include "pass-resources.h"
#include <cmath>
#include <cstring>
#include <utility>
#include <vector>
namespace wild::webgpu {
// Terrain owns one pipeline; prop pages share that same pipeline through a
// retained reference. The two backends still use their own output buffers.
class GeometrySelection {
    using Batch = geometry::SelectionBatch<void>;
    std::vector<Batch> batches_;
    std::vector<render::ResidentGround::Sector> sectors_;
    uint32_t terrainDraws_ = 0;
    WGPUComputePipeline pipeline_ = nullptr;
    WGPUBuffer clusters_ = nullptr, commands_ = nullptr, compact_ = nullptr, uniform_ = nullptr;
    WGPUBindGroup inputs_ = nullptr, outputs_ = nullptr;
    std::vector<WGPUBindGroup> params_;
    uint64_t stride_ = 0;
    bool props_ = false;
    geometry::DispatchPlan reservation_{};
    std::vector<uint8_t> staging_;

    bool bind(WGPUDevice dev, WGPUBindGroup &group, unsigned index, WGPUBuffer a, WGPUBuffer b = nullptr,
              uint64_t offset = 0, uint64_t size = 0) {
        auto layout = wgpuComputePipelineGetBindGroupLayout(pipeline_, index);
        if (!layout)
            return false;
        WGPUBindGroupEntry e[2]{};
        e[0].buffer = a;
        e[0].offset = offset;
        e[0].size = size ? size : wgpuBufferGetSize(a);
        if (b) {
            e[1].binding = 1;
            e[1].buffer = b;
            e[1].size = wgpuBufferGetSize(b);
        }
        WGPUBindGroupDescriptor d{};
        d.layout = layout;
        d.entries = e;
        d.entryCount = b ? 2 : 1;
        group = wgpuDeviceCreateBindGroup(dev, &d);
        wgpuBindGroupLayoutRelease(layout);
        return group != nullptr;
    }
    bool setup(WGPUDevice dev, WGPUBuffer clusters, WGPUBuffer transforms, std::vector<Batch> jobs,
               uint64_t budget, bool props, uint32_t partition = 0) {
        if (!dev || !pipeline_ || !clusters || !transforms || jobs.empty())
            return false;
        geometry::DispatchPlan plan;
        const geometry::SelectionBounds bounds{wgpuBufferGetSize(clusters),
            props ? wgpuBufferGetSize(transforms) : std::numeric_limits<uint64_t>::max(), props};
        const auto error = partition ? plan.reservePartition(jobs, partition, budget, bounds)
                                     : plan.prepare(jobs, budget, bounds);
        if (error || !plan.commandBytes) return false;
        WGPUSupportedLimits limits{};
        if (!wgpuDeviceGetLimits(dev, &limits))
            return false;
        const uint64_t align = limits.limits.minUniformBufferOffsetAlignment;
        if (!align)
            return false;
        stride_ = ((sizeof(geometry::Uniforms) + align - 1) / align) * align;
        // Alternating hidden/visible sectors are the worst case for run count.
        const size_t slots = props ? jobs.size() : (sectors_.size() + 1) / 2;
        if (!slots || slots > limits.limits.maxBufferSize / stride_ ||
            plan.commandBytes > limits.limits.maxBufferSize ||
            plan.outputBytes > limits.limits.maxBufferSize ||
            plan.commandBytes > limits.limits.maxStorageBufferBindingSize ||
            plan.outputBytes > limits.limits.maxStorageBufferBindingSize ||
            wgpuBufferGetSize(clusters) > limits.limits.maxStorageBufferBindingSize ||
            wgpuBufferGetSize(transforms) > limits.limits.maxStorageBufferBindingSize ||
            sizeof(geometry::Uniforms) > limits.limits.maxUniformBufferBindingSize)
            return false;
        commands_ =
            resources::buffer(dev, plan.commandBytes, WGPUBufferUsage_Storage | WGPUBufferUsage_Indirect);
        compact_ = resources::buffer(dev, plan.outputBytes,
                                     WGPUBufferUsage_Storage |
                                         (props ? WGPUBufferUsage_Vertex : WGPUBufferUsage_None));
        uniform_ = resources::buffer(dev, stride_ * slots, WGPUBufferUsage_Uniform);
        if (!commands_ || !compact_ || !uniform_)
            return false;
        if (!bind(dev, inputs_, 0, clusters, transforms) || !bind(dev, outputs_, 1, commands_, compact_))
            return false;
        params_.resize(slots);
        for (size_t i = 0; i < slots; ++i)
            if (!bind(dev, params_[i], 2, uniform_, nullptr, stride_ * i, sizeof(geometry::Uniforms)))
                return false;
        staging_.resize(stride_ * slots);
        jobs.reserve(slots);
        reservation_ = plan;
        batches_ = std::move(jobs);
        props_ = props;
        return true;
    }

  public:
    GeometrySelection() = default;
    GeometrySelection(const GeometrySelection &) = delete;
    GeometrySelection &operator=(const GeometrySelection &) = delete;
    ~GeometrySelection() { release(); }
    uint64_t scratch() const noexcept { return uint64_t(reservation_.commandBytes) + reservation_.outputBytes; }
    WGPUComputePipeline pipeline() const noexcept { return pipeline_; } // borrowed
    bool init(WGPUDevice dev, WGPUQueue queue, const char *shader,
              const render::ResidentGround &ground, uint64_t budget) {
        const auto &meshlets = ground.meshlets;
        if (pipeline_ || !dev || !queue || !shader || meshlets.empty() || meshlets.size() > UINT32_MAX)
            return false;
        WGPUComputePipelineDescriptor d{};
        d.compute.module = resources::shader(dev, shader);
        if (!d.compute.module)
            return false;
        d.compute.entryPoint = "selectCS";
        pipeline_ = wgpuDeviceCreateComputePipeline(dev, &d);
        wgpuShaderModuleRelease(d.compute.module);
        if (!pipeline_)
            return false;
        auto bytes = meshlets.size() * sizeof(geometry::Meshlet);
        clusters_ = resources::buffer(dev, bytes, WGPUBufferUsage_Storage);
        if (!clusters_) {
            release();
            return false;
        }
        wgpuQueueWriteBuffer(queue, clusters_, 0, meshlets.data(), bytes);
        sectors_ = ground.sectors;
        terrainDraws_ = uint32_t(meshlets.size());
        std::vector<Batch> jobs;
        geometry::appendSelectionBatch(jobs, {0, terrainDraws_}, static_cast<void *>(nullptr), 0);
        if (!setup(dev, clusters_, clusters_, std::move(jobs), budget, false)) {
            release();
            return false;
        }
        return true;
    }
    // Borrow the source buffers for the page lifetime. Retain the shared
    // pipeline so terrain and prop pages can be destroyed in either order.
    bool initProps(WGPUDevice dev, WGPUComputePipeline shared, WGPUBuffer clusters, WGPUBuffer transforms,
                   std::vector<Batch> jobs, uint64_t budget, uint32_t partition = 0) {
        if (pipeline_ || !shared)
            return false;
        pipeline_ = shared;
        wgpuComputePipelineReference(pipeline_);
        if (!setup(dev, clusters, transforms, std::move(jobs), budget, true, partition)) {
            release();
            return false;
        }
        return true;
    }
    template<class Meshes>
    bool updateCover(Meshes &meshes, const std::vector<render::InstanceBatch> &ranges, uint32_t rows) {
        if (!props_ || meshes.size() != params_.size() ||
            !render::geometry_plan::prepareCoverSelections(meshes, ranges, rows, batches_)) return false;
        geometry::DispatchPlan active;
        return !active.prepare(batches_, scratch()) && active.commandBytes <= reservation_.commandBytes &&
               active.outputBytes <= reservation_.outputBytes;
    }
    template<class Meshes>
    void updateMargins(const Meshes &meshes, const std::vector<std::string> &names, const render::CropPulses &pulses) {
        render::geometry_plan::updateMargins(meshes, names, pulses, batches_);
    }
    bool record(WGPUCommandEncoder encoder, WGPUQueue queue, const geometry::View &view) {
        if (!pipeline_ || !encoder || !queue || !geometry::validSelectionView(view)) return false;
        if (!props_) {
            batches_.clear();
            const uint32_t active = render::ResidentGround::select(view, sectors_,
                [&](geometry::Range clusters, geometry::Range draws) {
                    batches_.push_back({clusters, {}, 0, draws});
                });
            // The immutable bundle visits every command. Discard its unused
            // suffix on this encoder, including when the whole map is hidden.
            if (active < terrainDraws_)
                wgpuCommandEncoderClearBuffer(encoder, commands_, uint64_t(active) * geometry::commandSize,
                    uint64_t(terrainDraws_ - active) * geometry::commandSize);
            if (!active) return true;
        }
        for (size_t i = 0; i < batches_.size(); ++i) {
            auto u = geometry::uniforms(view, batches_[i], props_);
            std::memcpy(staging_.data() + i * stride_, &u, sizeof u);
        }
        wgpuQueueWriteBuffer(queue, uniform_, 0, staging_.data(), stride_ * batches_.size());
        auto pass = wgpuCommandEncoderBeginComputePass(encoder, nullptr);
        if (!pass)
            return false;
        wgpuComputePassEncoderSetPipeline(pass, pipeline_);
        wgpuComputePassEncoderSetBindGroup(pass, 0, inputs_, 0, nullptr);
        wgpuComputePassEncoderSetBindGroup(pass, 1, outputs_, 0, nullptr);
        for (size_t i = 0; i < batches_.size(); ++i) {
            if (!batches_[i].draws.count) continue;
            wgpuComputePassEncoderSetBindGroup(pass, 2, params_[i], 0, nullptr);
            wgpuComputePassEncoderDispatchWorkgroups(pass, geometry::groupsX(batches_[i]),
                                                     geometry::tiles(batches_[i].instances.count), 1);
        }
        wgpuComputePassEncoderEnd(pass);
        wgpuComputePassEncoderRelease(pass);
        return true;
    }
    void encode(WGPURenderBundleEncoder encoder) const {
        for (uint32_t i = 0; i < terrainDraws_; ++i)
            wgpuRenderBundleEncoderDrawIndexedIndirect(encoder, commands_, uint64_t(i) * geometry::commandSize);
    }
    template<class Emit> bool encodeProps(size_t job, Emit emit) const {
        if (!props_ || job >= batches_.size()) return false;
        const auto &b = batches_[job];
        for (uint32_t i = 0; i < b.draws.count; ++i) {
            const auto r = geometry::compactRange(b, i);
            emit(compact_, uint64_t(r.first) * 4, uint64_t(r.count) * 4, commands_, geometry::commandOffset(b, i));
        }
        return true;
    }
    bool encodeProps(WGPURenderBundleEncoder encoder, size_t job) const {
        return encoder && encodeProps(job, [encoder](auto ids, auto offset, auto size, auto commands, auto draw) {
            wgpuRenderBundleEncoderSetVertexBuffer(encoder, 1, ids, offset, size);
            wgpuRenderBundleEncoderDrawIndexedIndirect(encoder, commands, draw);
        });
    }
    bool encodeProps(WGPURenderPassEncoder encoder, size_t job) const {
        return encoder && encodeProps(job, [encoder](auto ids, auto offset, auto size, auto commands, auto draw) {
            wgpuRenderPassEncoderSetVertexBuffer(encoder, 1, ids, offset, size);
            wgpuRenderPassEncoderDrawIndexedIndirect(encoder, commands, draw);
        });
    }
    void release() noexcept {
        for (auto g : params_)
            if (g)
                wgpuBindGroupRelease(g);
        params_.clear();
        if (inputs_)
            wgpuBindGroupRelease(inputs_);
        if (outputs_)
            wgpuBindGroupRelease(outputs_);
        inputs_ = outputs_ = nullptr;
        for (auto b : {clusters_, commands_, compact_, uniform_})
            if (b)
                wgpuBufferRelease(b);
        clusters_ = commands_ = compact_ = uniform_ = nullptr;
        if (pipeline_)
            wgpuComputePipelineRelease(pipeline_);
        pipeline_ = nullptr;
        batches_.clear();
        sectors_.clear();
        terrainDraws_ = 0;
        staging_.clear();
        stride_ = 0;
        reservation_ = {};
        props_ = false;
    }
};
} // namespace wild::webgpu
