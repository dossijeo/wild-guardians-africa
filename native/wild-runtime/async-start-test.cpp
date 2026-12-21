#include "async-start.h"
#include <atomic>
#include <chrono>
#include <iostream>
#include <stdexcept>
#include <thread>
struct Resource {
    std::atomic<int> *destroyed;
    explicit Resource(std::atomic<int> &x) : destroyed(&x) {}
    ~Resource() { ++*destroyed; }
};
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line=" << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
using A = AsyncStart<Resource>;
static A::Result done(A &a) {
    for (int i = 0; i < 500; i++) {
        auto r = a.poll();
        if (r.state != A::State::pending)
            return r;
        std::this_thread::sleep_for(std::chrono::milliseconds(2));
    }
    throw std::runtime_error("timeout");
}
int main() {
    std::atomic<int> destroyed{0};
    std::atomic<bool> release{false};
    A a;
    CHECK(a.start([&] {
        while (!release.load())
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        return std::make_unique<Resource>(destroyed);
    }));
    CHECK(a.poll().state == A::State::pending);
    CHECK(!a.start([&] { return std::make_unique<Resource>(destroyed); }));
    a.cancel();
    CHECK(a.poll().state == A::State::pending);
    release = true;
    CHECK(done(a).state == A::State::cancelled);
    CHECK(destroyed == 1);
    CHECK(a.start([]() -> std::unique_ptr<Resource> { throw std::runtime_error("process start failed"); }));
    auto failure = done(a);
    CHECK(failure.state == A::State::failed && failure.error == "process start failed");
    CHECK(a.start([&] { return std::make_unique<Resource>(destroyed); }));
    auto ok = done(a);
    CHECK(ok.state == A::State::ready && ok.value);
    CHECK(destroyed == 1);
    ok.value.reset();
    CHECK(destroyed == 2);
    CHECK(done(a).state == A::State::idle);
    {
        A close;
        CHECK(close.start([&] { return std::make_unique<Resource>(destroyed); }));
    }
    CHECK(destroyed == 3);
    {
        A ready;
        CHECK(ready.start([&] { return std::make_unique<Resource>(destroyed); }));
        std::this_thread::sleep_for(std::chrono::milliseconds(30));
        ready.cancel();
        CHECK(done(ready).state == A::State::cancelled);
    }
    CHECK(destroyed == 4);
    {
        A pending;
        CHECK(pending.start([&] { return std::make_unique<Resource>(destroyed); }));
        pending.shutdown();
        CHECK(destroyed == 5);
        pending.shutdown();
        CHECK(destroyed == 5);
    }
    std::cout << "async ownership, cancellation and retry passed\n";
}
