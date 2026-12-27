#ifdef NDEBUG
#undef NDEBUG
#endif
#include "upload-plan.h"
#include <cassert>
#include <cstring>
#include <fstream>
#include <iostream>
#include <vector>

static uint32_t u32(const unsigned char *p) {
    return uint32_t(p[0]) | (uint32_t(p[1]) << 8) | (uint32_t(p[2]) << 16) | (uint32_t(p[3]) << 24);
}
static std::vector<UploadItem> realTextures(const char *file) {
    std::ifstream in(file, std::ios::binary);
    assert(in);
    unsigned char head[24];
    assert(in.read(reinterpret_cast<char *>(head), sizeof(head)));
    assert(!std::memcmp(head, "WGL1", 4) && u32(head + 4) == 1);
    const uint32_t meshes = u32(head + 8), count = u32(head + 12);
    assert(meshes <= 2000 && count > 0 && count <= 256);
    in.seekg(24ull + uint64_t(meshes) * 96);
    std::vector<UploadItem> items;
    for (uint32_t i = 0; i < count; i++) {
        unsigned char row[16];
        assert(in.read(reinterpret_cast<char *>(row), sizeof(row)));
        auto texture = UploadItem::rgba(u32(row), u32(row + 4));
        if (texture.bytes == u32(row + 12)) {
            items.push_back(texture);
        } else {
            uint32_t w = texture.width, h = texture.height;
            uint64_t bytes = 36;
            for (unsigned mip = 0;; ++mip) {
                const auto t = UploadItem::blocks(w, h, mip);
                items.push_back(t);
                bytes += t.bytes;
                if (w == 1 && h == 1) break;
                w = std::max(1u, w / 2);
                h = std::max(1u, h / 2);
            }
            assert(bytes == u32(row + 12));
        }
    }
    return items;
}
int main(int argc, char **argv) {
    assert(argc == 2);
    auto items = realTextures(argv[1]);
    // Published panoramas and 256x128 environment maps join actual WGL descriptors.
    items.push_back(UploadItem::rgba(2048, 1024));
    items.push_back(UploadItem::rgba(2048, 1024));
    items.push_back(UploadItem::rgba(256, 128));
    items.push_back(UploadItem::rgba(256, 256));
    items.insert(items.begin(), UploadItem::buffer(1300000));
    UploadPlan plan(items);
    std::vector<uint64_t> progress(items.size());
    size_t batches = 0, slices = 0;
    for (;;) {
        auto batch = plan.next(1024 * 1024);
        assert(!batch.cancelled && !batch.needsLargerBudget);
        assert(batch.transferBytes <= 1024 * 1024);
        batches++;
        for (auto &s : batch.slices) {
            slices++;
            const auto &item = items[s.item];
            assert(s.sourceOffset == progress[s.item]);
            assert(s.transferOffset + s.transferBytes <= batch.transferBytes);
            if (s.kind != UploadItem::Kind::Buffer) {
                assert(s.transferOffset % 512 == 0 && s.rowPitch % 256 == 0 && s.rowPitch >= s.rowBytes);
                assert(s.firstRow * uint64_t(s.rowBytes) == s.sourceOffset &&
                       s.firstRow + s.rows <= item.rows());
                progress[s.item] += uint64_t(s.rowBytes) * s.rows;
            } else {
                assert(s.transferOffset % 4 == 0 && s.destinationOffset == s.sourceOffset);
                progress[s.item] += s.transferBytes;
            }
        }
        if (batch.done)
            break;
    }
    for (size_t i = 0; i < items.size(); i++)
        assert(progress[i] == items[i].bytes);
    // Odd rows and staging padding must reconstruct every byte exactly.
    constexpr uint32_t w = 65, h = 13;
    std::vector<unsigned char> pixels(w * h * 4), out(pixels.size());
    for (size_t i = 0; i < pixels.size(); i++)
        pixels[i] = static_cast<unsigned char>((i * 31 + 7) % 251);
    UploadPlan odd({UploadItem::rgba(w, h)});
    assert(odd.next(511).needsLargerBudget);
    for (;;) {
        auto b = odd.next(1024);
        assert(!b.slices.empty());
        std::vector<unsigned char> stage(b.transferBytes, 0xcc);
        for (auto &s : b.slices)
            for (uint32_t y = 0; y < s.rows; y++) {
                std::memcpy(stage.data() + s.transferOffset + uint64_t(y) * s.rowPitch,
                            pixels.data() + s.sourceOffset + uint64_t(y) * s.rowBytes, s.rowBytes);
                std::memcpy(out.data() + s.sourceOffset + uint64_t(y) * s.rowBytes,
                            stage.data() + s.transferOffset + uint64_t(y) * s.rowPitch, s.rowBytes);
            }
        if (b.done)
            break;
    }
    assert(out == pixels);
    UploadPlan stopped({UploadItem::rgba(2048, 1024)});
    assert(!stopped.next(8192).done);
    stopped.cancel();
    assert(stopped.next(8192).cancelled);
    bool bad = false;
    try {
        UploadPlan invalid({UploadItem::rgba(0, 1)});
    } catch (const std::invalid_argument &) {
        bad = true;
    }
    assert(bad);
    bad = false;
    try {
        UploadPlan invalid({UploadItem::buffer(3)});
    } catch (const std::invalid_argument &) {
        bad = true;
    }
    assert(bad);
    std::cout << "WGL textures=" << items.size() - 5 << " total_items=" << items.size()
              << " batches=" << batches << " slices=" << slices << "; byte parity, limits and cancel OK\n";
}
