#include "frame-exchange.h"
#include "palette-batch.h"
#include "pose-arena.h"
#include <atomic>
#include <cmath>
#include <iostream>
#include <thread>

using namespace wild::motion;

static bool checkArena() {
    PoseArena arena(2, 3);
    if (arena.reserve(0, 1) || arena.reserve(1, 0) || arena.reserve(1, 4))
        return false;
    auto *a = arena.reserve(1, 2);
    if (!a || arena.reserve(1, 1) || arena.reserve(2, 2) || arena.size() != 1)
        return false;
    auto *b = arena.reserve(2, 1);
    Transform root, model;
    root.v[2] = 4;
    model.v[1] = -3;
    if (b != a + 2 || !arena.setPlacement(1, root, model) || arena.setPlacement(3, root, model))
        return false;
    if (arena.view(3).bones || arena.view(1).root.v != root.v || arena.view(1).model.v != model.v ||
        arena.view(1).count != 2 || arena.view(2).bones != b || arena.view(2).model.v[1] != 0)
        return false;
    arena.reset();
    return !arena.size() && !arena.view(1).bones && arena.reserve(3, 3) == a;
}

int main() {
    if (!checkArena())
        return 1;
    constexpr int frames = 50000;
    const wild::animation::Rig rig({{-1, true, {}}}, {{0, {}}});
    PoseArena poses(2, 2);
    PaletteBatch batches[] = {{2, 2, 1}, {2, 2, 1}, {2, 2, 1}};
    FrameExchange exchange;
    std::atomic<bool> done{false}, failed{false};
    int last = 0, consumed = 0;
    std::thread reader([&] {
        for (;;) {
            const bool final = done.load();
            const int slot = exchange.acquire();
            if (slot < 0) {
                if (final)
                    break;
                std::this_thread::yield();
                continue;
            }
            const auto &batch = batches[slot];
            if (batch.size() != 2 || batch.used() != 2 || batch.id(0) != 1 || batch.id(1) != 2) {
                failed = true;
            } else {
                const float x = batch.data()[0].v[12];
                if (consumed % 7 == 0)
                    std::this_thread::yield();
                if (!(x > last && x <= frames) || batch.data()[1].v[12] != -x || batch.origin(1)[2] != x ||
                    batch.data()[0].v[12] != x)
                    failed = true;
                else
                    last = static_cast<int>(x);
            }
            ++consumed;
            exchange.release(slot);
        }
    });
    for (int i = 1; i <= frames; ++i) {
        const int slot = exchange.claim();
        if (slot < 0) {
            failed = true;
            break;
        }
        auto &batch = batches[slot];
        batch.reset();
        poses.reset();
        for (int id = 1; id <= 2; ++id) {
            auto *bone = poses.reserve(id, 1);
            if (!bone) {
                failed = true;
                break;
            }
            bone->v[0] = id == 1 ? i : -i;
            Transform root;
            root.v[2] = i;
            if (!poses.setPlacement(id, root, Transform{})) {
                failed = true;
                break;
            }
            if (!batch.append(id, rig, poses.view(id))) {
                failed = true;
                break;
            }
        }
        if (failed) {
            exchange.cancel(slot);
            break;
        }
        exchange.publish(slot);
    }
    done = true;
    reader.join();
    std::cout << "last=" << last << " consumed=" << consumed << " failure=" << failed.load() << '\n';
    return failed || last != frames ? 1 : 0;
}
