#include "palette-exchange.h"
#include <array>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <iostream>
#include <thread>

using namespace wild::motion;
int main() {
    constexpr std::uint64_t last = 30000;
    constexpr std::size_t actors = 2, joints = 4;
    PaletteExchange exchange(actors, actors * joints);
    std::atomic<int> error{0};
    std::atomic<bool> done{false};
    std::uint64_t observed = 0, reads = 0;
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(15);
    auto expired = [&] { return std::chrono::steady_clock::now() >= deadline; };
    std::thread producer([&] {
        std::array<std::array<JointMatrix, joints>, actors> data{};
        std::array<ActorPalette, actors> input{};
        for (std::uint64_t seq = 1; seq <= last && error.load(std::memory_order_relaxed) == 0; ++seq) {
            for (std::size_t a = 0; a < actors; ++a) {
                for (std::size_t j = 0; j < joints; ++j)
                    for (std::size_t k = 0; k < 16; ++k)
                        data[a][j].v[k] = static_cast<float>(seq * 128 + a * 64 + j * 16 + k);
                input[a] = {seq * 10 + a + 1, {double(seq), double(a), -double(seq)}, data[a].data(), joints};
            }
            const bool empty = seq % 17 == 0 && seq != last;
            // With a single reader one of three slots is always writable.
            if (!exchange.publish(seq, empty ? nullptr : input.data(), empty ? 0 : actors)) {
                error.store(1);
                break;
            }
        }
        done.store(true, std::memory_order_release);
    });
    std::thread consumer([&] {
        std::uint64_t previous = 0;
        while (previous < last && !error.load(std::memory_order_relaxed)) {
            const PaletteFrame frame = exchange.acquire();
            if (!frame.batch) {
                if (frame.sequence != 0) {
                    error.store(2);
                    break;
                }
                if (expired()) {
                    error.store(3);
                    break;
                }
                std::this_thread::yield();
                continue;
            }
            const auto seq = frame.sequence;
            const auto &batch = *frame.batch;
            bool ok = seq > previous && seq <= last;
            const bool empty = seq % 17 == 0 && seq != last;
            ok = ok && batch.size() == (empty ? 0 : actors) && batch.used() == (empty ? 0 : actors * joints);
            if (ok && !empty) {
                for (std::size_t a = 0; a < actors && ok; ++a) {
                    const auto origin = batch.origin(a);
                    ok = batch.id(a) == seq * 10 + a + 1 && batch.count(a) == joints &&
                         batch.offset(a) == a * joints && origin[0] == double(seq) &&
                         origin[1] == double(a) && origin[2] == -double(seq);
                    for (std::size_t j = 0; j < joints && ok; ++j)
                        for (std::size_t k = 0; k < 16; ++k)
                            if (batch.data()[batch.offset(a) + j].v[k] !=
                                float(seq * 128 + a * 64 + j * 16 + k)) {
                                ok = false;
                                break;
                            }
                }
            }
            exchange.release();
            if (!ok) {
                error.store(4);
                break;
            }
            previous = seq;
            observed = seq;
            ++reads;
        }
    });
    producer.join();
    consumer.join();
    if (error.load() || !done.load() || observed != last || reads == 0) {
        std::cerr << "FAIL exchange error=" << error.load() << " last=" << observed << " reads=" << reads
                  << '\n';
        return 1;
    }
    std::cout << "PASS exchange last=" << observed << " reads=" << reads << '\n';
    return 0;
}
