#include "world-create-plan.h"
#include <stdexcept>
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x))                                                                                            \
            throw std::runtime_error(#x);                                                                    \
    } while (false)
#include <iostream>

static void check(bool water, size_t textures) {
    WorldCreatePlan plan(water, textures);
    size_t frames = 0, count = 0, tex = 0;
    std::vector<WorldCreateKind> actual;
    while (!plan.done()) {
        size_t operations = 0;
        for (; operations < 2; operations++) {
            auto next = plan.next();
            if (!next)
                break;
            if (next->kind == WorldCreateKind::Texture) {
                CHECK(next->texture == tex);
                ++tex;
            }
            if (next->kind == WorldCreateKind::Water)
                CHECK(water);
            actual.push_back(next->kind);
            const auto before = plan.remaining();
            plan.complete();
            CHECK(plan.remaining() + 1 == before);
            ++count;
        }
        CHECK(operations <= 2);
        ++frames;
    }
    CHECK(count == 8 + (water ? 1 : 0) + textures && tex == textures);
    CHECK(frames == (count + 1) / 2);
    CHECK(!plan.next());
    std::vector<WorldCreateKind> expected = {WorldCreateKind::Vertices, WorldCreateKind::Indices,
                                             WorldCreateKind::Terrain, WorldCreateKind::TerrainIndices,
                                             WorldCreateKind::Meshlets};
    if (water)
        expected.push_back(WorldCreateKind::Water);
    expected.insert(expected.end(), {WorldCreateKind::Instances, WorldCreateKind::InstanceTransfer,
                                     WorldCreateKind::SunDepth});
    for (size_t i = 0; i < textures; i++)
        expected.push_back(WorldCreateKind::Texture);
    CHECK(actual == expected);
}
int main() {
    check(false, 0);
    check(true, 3);
    check(false, 512);
    WorldCreatePlan interrupted(true, 4);
    interrupted.complete();
    const auto same = interrupted.next();
    CHECK(same && interrupted.next()->kind == same->kind); // a failed call is not committed
    interrupted.cancel();
    CHECK(interrupted.isCancelled() && !interrupted.next() && !interrupted.done());
    check(true, 518);
    std::cout << "creation order, two-call quota, failure and cancellation OK\n";
}
