#ifdef NDEBUG
#undef NDEBUG
#endif
#include "world-retirement.h"
#include "world-upload-sources.h"
#include <cassert>
#include <iostream>

int main() {
    std::future<void> none;
    assert(worldActorRetired(none));
    std::promise<void> promise;
    auto pending = promise.get_future();
    assert(!worldActorRetired(pending));
    promise.set_value();
    assert(worldActorRetired(pending));
    pending.get();
    assert(worldActorRetired(pending));
    int target = 1;
    std::vector<WorldUploadPayload> out;
    std::vector<uint32_t> indices{0, 3, 7, 9};
    const auto *address = indices.data();
    addWorldBuffer(out, std::move(indices), &target);
    assert(out.size() == 1 && out[0].bytes == reinterpret_cast<const uint8_t *>(address) &&
           out[0].size == 16 && out[0].keepAlive);
    auto *data = reinterpret_cast<const uint32_t *>(out[0].bytes);
    assert(data[0] == 0 && data[3] == 9);
    std::vector<uint32_t> empty;
    addWorldBuffer(out, std::move(empty), nullptr);
    assert(out.size() == 1);
    std::vector<uint8_t> pixels(65 * 13 * 4, 123);
    const auto *image = pixels.data();
    addWorldTexture(out, std::move(pixels), 65, 13, &target);
    assert(out.size() == 2 && out[1].bytes == image && out[1].size == 65 * 13 * 4);
    assert(out[1].bytes[0] == 123 && out[1].bytes[out[1].size - 1] == 123);
    UploadPlan bed({UploadItem::rgba(4096, 4096)});
    auto first = bed.next(16384);
    assert(first.slices.size() == 1 && first.slices[0].rows == 1 && first.slices[0].rowPitch == 16384 &&
           !first.done);
    bool rejected = false;
    try {
        std::vector<uint8_t> wrong(2);
        addWorldTexture(out, std::move(wrong), 2, 2, &target);
    } catch (const std::invalid_argument &) {
        rejected = true;
    }
    assert(rejected);
    std::cout << "world source ownership, moves, empty buffers and 4096 bed OK\n";
}
