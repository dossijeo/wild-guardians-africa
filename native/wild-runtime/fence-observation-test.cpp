#include "fence-observation.h"
#include <stdexcept>
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x))                                                                                            \
            throw std::runtime_error(#x);                                                                    \
    } while (false)
#include <iostream>

int main() {
    FenceObservation<int, 2, 2> q;
    bool ready[8]{};
    int releases[8]{};
    uint64_t clock = 30;
    auto check = [&](int f) { return ready[f]; };
    auto release = [&](int f) { ++releases[f]; };
    auto now = [&] { return clock; };
    CHECK(q.add(1, {10, 11, 0, 1, 1280, 720}));
    CHECK(q.add(2, {12, 13, 0, 2, 1280, 720}));
    CHECK(!q.available());
    q.skipped();
    q.poll(check, release, now);
    CHECK(q.pending() == 2 && q.size() == 0);
    ready[2] = true;
    q.poll(check, release, now);
    CHECK(q.pending() == 1 && releases[2] == 1);
    CHECK(q.at(0).frame == 2 && q.at(0).observed - q.at(0).submitEnd == 17);
    CHECK(q.add(3, {14, 15, 0, 3, 640, 480}));
    ready[1] = true;
    clock = 40;
    q.poll(check, release, now);
    CHECK(releases[1] == 1 && q.at(1).frame == 1);
    q.abandon(release);
    CHECK(releases[3] == 1 && q.pending() == 0 && q.abandonedCount() == 1 && q.skippedCount() == 1);
    CHECK(q.add(4, {50, 51, 0, 4, 1, 1}));
    ready[4] = true;
    clock = 60;
    q.poll(check, release, now);
    CHECK(q.size() == 2 && q.overwrittenCount() == 1 && q.at(0).frame == 1 && q.at(1).frame == 4);
    CHECK(q.add(5, {70, 71, 0, 5, 1, 1}));
    ready[5] = true;
    clock = 69;
    q.poll(check, release, now);
    CHECK(q.invalidClockCount() == 1 && q.size() == 2 && releases[5] == 1);
    CHECK(!q.add(6, {90, 89, 0, 6, 1, 1}));
    std::cout << "bounded fence observation, out-of-order completion, drop, close and clock guard OK\n";
}
