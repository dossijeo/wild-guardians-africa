#pragma once
#include "page-reader.h"
#include <SDL3/SDL_gpu.h>
#include <SDL3/SDL_timer.h>
#include <condition_variable>
#include <mutex>
#include <thread>

namespace wild::geometry {

// Only the I/O thread opens files. There is at most one prepared replacement
// waiting for the render thread. A change of direction cannot build a backlog.
class Stream {
    struct Slot {
        const PageSource *source = nullptr;
        SDL_GPUBuffer *records = nullptr, *indices = nullptr;
        bool failed = false;
    };
    SDL_GPUDevice *device = nullptr;
    StreamStats stats{};
    std::vector<Slot> slots;
    std::vector<Demand> demands;
    Residency planner;
    std::thread worker;
    std::mutex mutex;
    std::condition_variable wake;
    struct Request { size_t slot; uint32_t count; };
    Request request{};
    struct Replacement {
        SDL_GPUBuffer *records = nullptr, *indices = nullptr;
        bool readFailed = false;
    };
    Replacement ready;
    void discard(Replacement &item) {
        if (item.records) SDL_ReleaseGPUBuffer(device, item.records);
        if (item.indices) SDL_ReleaseGPUBuffer(device, item.indices);
        item = {};
    }
    bool stop = false, queued = false, done = false;
    Uint64 pressureUntil = 0;

    void run() {
        std::unique_lock lock(mutex);
        while (true) {
            wake.wait(lock, [&]{ return stop || queued; });
            if (stop) return;
            const auto job = request;
            queued = false;
            lock.unlock();
            // Acquire, record and submit the private copy on this thread.
            // Publish only after submission, before any consumer can submit.
            Replacement item;
            try { upload(slots[job.slot].source->load(job.count), item); }
            catch (const std::exception &) { item.readFailed = true; }
            lock.lock();
            ready = item;
            done = true;
        }
    }

    void drop(size_t i) {
        auto &slot = slots[i];
        if (!slot.records) return;
        SDL_ReleaseGPUBuffer(device, slot.records);
        SDL_ReleaseGPUBuffer(device, slot.indices);
        slot.records = slot.indices = nullptr;
        auto &a = demands[i];
        stats.detailBytes -= a.size(a.current);
        stats.detailPages -= a.current - a.base;
        a.current = a.base;
        ++stats.evictions;
    }

    void upload(const Payload &payload, Replacement &item) {
        const auto bytes = Uint32(payload.records.size()*sizeof(Meshlet));
        const auto indices = Uint32(payload.indices.size());
        SDL_GPUTransferBufferCreateInfo t{};
        t.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
        t.size = bytes + indices;
        auto *transfer = SDL_CreateGPUTransferBuffer(device, &t);
        if (!transfer) return;
        auto *p = static_cast<uint8_t *>(SDL_MapGPUTransferBuffer(device, transfer, false));
        if (!p) {
            SDL_ReleaseGPUTransferBuffer(device, transfer);
            return;
        }
        std::memcpy(p, payload.records.data(), bytes);
        std::memcpy(p+bytes, payload.indices.data(), indices);
        SDL_UnmapGPUTransferBuffer(device, transfer);
        SDL_GPUBufferCreateInfo info{};
        info.usage = SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ;
        info.size = bytes;
        auto *r = SDL_CreateGPUBuffer(device, &info);
        info.usage = SDL_GPU_BUFFERUSAGE_INDEX;
        info.size = indices;
        auto *e = r ? SDL_CreateGPUBuffer(device, &info) : nullptr;
        auto *cmd = e ? SDL_AcquireGPUCommandBuffer(device) : nullptr;
        auto *copy = cmd ? SDL_BeginGPUCopyPass(cmd) : nullptr;
        bool accepted = false;
        if (copy) {
            SDL_GPUTransferBufferLocation src{transfer, 0};
            SDL_GPUBufferRegion dst{r, 0, bytes};
            SDL_UploadToGPUBuffer(copy, &src, &dst, false);
            src.offset = bytes;
            dst = {e, 0, indices};
            SDL_UploadToGPUBuffer(copy, &src, &dst, false);
            SDL_EndGPUCopyPass(copy);
            accepted = SDL_SubmitGPUCommandBuffer(cmd);
        } else if (cmd) SDL_CancelGPUCommandBuffer(cmd);
        SDL_ReleaseGPUTransferBuffer(device, transfer);
        if (!accepted) {
            if (r) SDL_ReleaseGPUBuffer(device, r);
            if (e) SDL_ReleaseGPUBuffer(device, e);
            return;
        }
        item = {r, e};
    }
    void publish(Request job, Replacement item) {
        drop(job.slot);
        auto &a = demands[job.slot];
        auto &slot = slots[job.slot];
        slot.records = item.records;
        slot.indices = item.indices;
        a.current = job.count;
        stats.detailPages += job.count - a.base;
        stats.detailBytes += a.size(job.count);
    }

  public:
    Stream() = default;
    Stream(const Stream &) = delete;
    Stream &operator=(const Stream &) = delete;
    ~Stream() { clear(); }
    void clear() {
        if (worker.joinable()) {
            { std::lock_guard lock(mutex); stop = true; }
            wake.notify_one();
            worker.join();
        }
        for (size_t i = 0; i < slots.size(); ++i) drop(i);
        slots.clear();
        demands.clear();
        stats = {};
        pressureUntil = 0;
        discard(ready);
        queued = done = stop = false;
    }
    template<class Resources, class Sectors>
    void open(SDL_GPUDevice *gpu, const Resources &assets, const Sectors &sectors, uint64_t fixedBytes) {
        clear();
        device = gpu;
        stats.fixedBytes = fixedBytes;
        auto include = [&](const auto &asset) {
            const auto &source = asset.source;
            slots.push_back({&source});
            demands.push_back({&source.directory, 0, asset.base, asset.base, asset.base, 0});
            stats.basePages += asset.base;
        };
        for (const auto &asset : assets) include(asset);
        for (const auto &sector : sectors) include(sector);
        worker = std::thread([this]{ run(); });
    }
    void shadowWork(uint64_t drawn, uint64_t source) {
        stats.shadowTriangles += drawn;
        stats.shadowSource += source;
        ++stats.shadowPasses;
    }
    uint32_t pages(size_t i) const { return demands[i].current; }
    const StreamStats &statistics() const { return stats; }
    SDL_GPUBuffer *records(size_t i) const { return slots[i].records; }
    SDL_GPUBuffer *indices(size_t i) const { return slots[i].indices; }
    uint32_t count(size_t i) const {
        const auto &a = demands[i];
        return a.directory->prefixes[a.current].records;
    }
    void want(size_t i, float projectedScale) {
        auto &a = demands[i];
        if (!slots[i].failed) a.importance = std::max(a.importance, projectedScale);
    }
    // The event watch never releases GPU objects. The render thread retires
    // them at the next safe point and allows requests again after the warning.
    void trim() {
        for (size_t i = 0; i < slots.size(); ++i) drop(i);
        pressureUntil = SDL_GetTicks() + 3000;
    }
    void update(uint64_t budget) {
        if (pressureUntil && SDL_GetTicks() < pressureUntil) budget = 0;
        else pressureUntil = 0;
        const auto available = budget > stats.fixedBytes ? budget - stats.fixedBytes : 0;
        const auto &order = planner.plan(demands, available);
        for (size_t i = 0; i < demands.size(); ++i) {
            auto &a = demands[i];
            a.importance = 0;
            if (a.target == a.base) drop(i);
        }
        // Keep the old cut until its replacement is ready unless that would
        // exceed the new limit. Retire low-priority over-sized cuts first.
        auto makeRoom = [&](uint64_t required, size_t replacing) {
            for (auto it = order.rbegin(); it != order.rend() && stats.detailBytes + required > available; ++it) {
                const auto &a = demands[*it];
                if (*it != replacing && a.current > a.target) drop(*it);
            }
            if (replacing < slots.size() && stats.detailBytes + required > available) drop(replacing);
        };
        makeRoom(0, slots.size());
        if (stats.pending) {
            Replacement item;
            Request job;
            {
                std::unique_lock lock(mutex, std::try_to_lock);
                if (!lock || !done) return;
                item = ready;
                ready = {};
                stats.reservedBytes = 0;
                job = request;
                done = stats.pending = false;
            }
            const auto &a = demands[job.slot];
            if (item.records) {
                ++stats.loads;
                if (slots[job.slot].source->generated.empty()) ++stats.fileLoads;
                stats.uploaded += a.size(job.count);
            }
            if (item.readFailed) {
                slots[job.slot].failed = true;
                ++stats.errors;
            } else if (!item.records) {
                trim();
                ++stats.errors;
                return;
            } else if (a.target == job.count) {
                makeRoom(a.size(job.count), job.slot);
                publish(job, item);
            } else discard(item);
        }
        for (auto i : order) {
            const auto &a = demands[i];
            if (a.target == a.current || slots[i].failed) continue;
            // Reserve room for the replacement while the old cut is in use.
            makeRoom(a.size(a.target), i);
            stats.reservedBytes = a.size(a.target);
            {
                std::lock_guard lock(mutex);
                request = {i, a.target};
                queued = stats.pending = true;
            }
            wake.notify_one();
            break;
        }
    }
};
} // namespace wild::geometry
