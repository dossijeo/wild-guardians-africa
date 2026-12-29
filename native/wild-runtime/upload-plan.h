#pragma once
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <stdexcept>
#include <utility>
#include <vector>

// CPU-only plan. Each batch describes one independently mapped transfer buffer.
// RGBA8 rows are copied without resampling; padding is never read as image data.
struct UploadItem {
    enum class Kind { Buffer, RGBA8, Blocks } kind;
    uint64_t bytes = 0;
    uint32_t width = 0, height = 0, mip = 0, block = 4;
    uint32_t rows() const { return kind == Kind::Blocks ? (height + block - 1) / block : height; }
    uint32_t rowBytes() const { return kind == Kind::Blocks ? (width + block - 1) / block * 16 : width * 4; }
    static UploadItem blocks(uint32_t w, uint32_t h, uint32_t level, uint32_t block = 4) {
        if (block < 4 || block > 6) throw std::invalid_argument("invalid texture block");
        UploadItem v{Kind::Blocks, 0, w, h, level, block};
        v.bytes = uint64_t(v.rows()) * v.rowBytes();
        return v;
    }
    static UploadItem buffer(uint64_t bytes) { return {Kind::Buffer, bytes, 0, 0}; }
    static UploadItem rgba(uint32_t w, uint32_t h) { return {Kind::RGBA8, uint64_t(w) * h * 4, w, h}; }
};
struct UploadSlice {
    size_t item = 0;
    UploadItem::Kind kind = UploadItem::Kind::Buffer;
    uint64_t sourceOffset = 0, destinationOffset = 0, transferOffset = 0;
    uint32_t transferBytes = 0, rowBytes = 0, rowPitch = 0, firstRow = 0, rows = 0;
};
struct UploadBatch {
    std::vector<UploadSlice> slices;
    uint32_t transferBytes = 0;
    bool done = false, needsLargerBudget = false, cancelled = false;
};
class UploadPlan {
    std::vector<UploadItem> items;
    size_t item = 0;
    uint64_t position = 0; // bytes for buffers; row index for textures
    bool stopped = false;
    static uint64_t align(uint64_t n, uint64_t unit) { return (n + unit - 1) & ~(unit - 1); }

  public:
    explicit UploadPlan(std::vector<UploadItem> source) : items(std::move(source)) {
        for (const auto &v : items) {
            if (v.kind == UploadItem::Kind::Buffer) {
                if (!v.bytes || v.bytes > UINT32_MAX || (v.bytes & 3))
                    throw std::invalid_argument("invalid buffer");
            } else if (!v.width || !v.height || v.width > 4096 || v.height > 4096 ||
                       v.mip > 12 || v.block < 4 || v.block > 6 || v.bytes != uint64_t(v.rowBytes()) * v.rows())
                throw std::invalid_argument("invalid texture");
        }
    }
    void cancel() { stopped = true; }
    UploadBatch next(uint32_t budget, size_t maxSlices = 64) {
        UploadBatch batch;
        if (stopped) {
            batch.cancelled = true;
            return batch;
        }
        if (!maxSlices || !budget) {
            batch.needsLargerBudget = item < items.size();
            batch.done = item == items.size();
            return batch;
        }
        uint64_t used = 0;
        while (item < items.size() && batch.slices.size() < maxSlices) {
            const auto &v = items[item];
            const uint64_t offset = align(used, v.kind != UploadItem::Kind::Buffer ? 512 : 4);
            if (offset >= budget)
                break;
            UploadSlice slice;
            slice.item = item;
            slice.kind = v.kind;
            slice.transferOffset = offset;
            if (v.kind == UploadItem::Kind::Buffer) {
                const uint64_t count =
                    std::min(v.bytes - position, (uint64_t(budget) - offset) & ~uint64_t(3));
                if (!count)
                    break;
                slice.sourceOffset = slice.destinationOffset = position;
                slice.transferBytes = uint32_t(count);
                position += count;
                if (position == v.bytes) {
                    ++item;
                    position = 0;
                }
            } else {
                const uint64_t row = v.rowBytes(), pitch = align(row, 256);
                const uint64_t rows =
                    std::min<uint64_t>(v.rows() - position, (uint64_t(budget) - offset) / pitch);
                if (!rows)
                    break;
                slice.sourceOffset = position * row;
                slice.firstRow = uint32_t(position);
                slice.rowBytes = uint32_t(row);
                slice.rowPitch = uint32_t(pitch);
                slice.rows = uint32_t(rows);
                slice.transferBytes = uint32_t(pitch * rows);
                position += rows;
                if (position == v.rows()) {
                    ++item;
                    position = 0;
                }
            }
            used = offset + slice.transferBytes;
            batch.slices.push_back(slice);
        }
        batch.transferBytes = uint32_t(used);
        batch.done = item == items.size();
        batch.needsLargerBudget = batch.slices.empty() && !batch.done;
        return batch;
    }
};
