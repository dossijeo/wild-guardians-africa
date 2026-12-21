#include "visual-publication.h"
#include <atomic>
#include <chrono>
#include <iostream>
#include <stdexcept>
#include <thread>

static void check(bool ok, const char *why) {
    if (!ok)
        throw std::runtime_error(why);
}
static void verify(const VisualPublication::View &v) {
    check(bool(v) && bool(v->latest), "missing latest");
    check(v->latest->session == v->session, "mixed latest");
    check(v->latest->payload == std::to_string(v->latest->sequence), "changed latest");
    if (v->previous) {
        check(v->previous->session == v->session, "mixed previous");
        check(v->previous->sequence < v->latest->sequence, "out of order");
        check(v->previous->payload == std::to_string(v->previous->sequence), "changed previous");
    }
}
int main() {
    try {
        VisualPublication p;
        check(!p.begin(0) && p.begin(1), "begin");
        check(p.publish(1, 1, "1") && p.publish(1, 2, "2"), "initial");
        auto held = p.read(1);
        verify(held);
        check(!p.publish(1, 2, "duplicate") && !p.publish(2, 3, "wrong session"), "reject invalid");
        std::atomic<bool> go{false}, done{false}, bad{false};
        std::thread producer([&] {
            while (!go.load())
                std::this_thread::yield();
            for (std::uint64_t i = 3; i <= 20000; i++)
                if (!p.publish(1, i, std::to_string(i)))
                    bad = true;
            if (!p.close(1))
                bad = true;
            done = true;
        });
        std::thread reader([&] {
            go = true;
            std::uint64_t last = 0;
            while (!done) {
                auto v = p.read(1);
                if (v) {
                    try {
                        verify(v);
                        if (v->latest->sequence < last)
                            bad = true;
                        last = v->latest->sequence;
                    } catch (...) {
                        bad = true;
                    }
                    std::this_thread::sleep_for(std::chrono::microseconds(20));
                }
            }
        });
        producer.join();
        reader.join();
        check(!bad, "concurrent failure");
        verify(held);
        check(held->previous->payload == "1" && held->latest->payload == "2", "retained pair changed");
        auto final = p.read(1);
        verify(final);
        check(final->latest->sequence == 20000, "last state lost on close");
        check(!p.publish(1, 20001, "20001") && !p.close(1), "closed accepts writes");
        check(p.begin(2), "new session");
        check(!p.isCurrent(held) && !p.read(1) && !p.read(2), "stale session");
        check(!p.begin(1) && !p.publish(1, 20001, "old"), "old owner accepted");
        check(p.publish(2, 1, "1") && p.publish(2, 3, "3"), "new owner");
        auto next = p.read(2);
        verify(next);
        check(p.isCurrent(next) && next->previous->sequence == 1 && next->latest->sequence == 3,
              "atomic new pair");
        check(p.close(2) && p.read(2)->latest->sequence == 3, "final survives close");
        std::cout << "PASS: retained pair, slow reader, 20000 publications, stale session, close\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
