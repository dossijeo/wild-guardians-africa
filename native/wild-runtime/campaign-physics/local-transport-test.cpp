#include "local-transport.h"
#include <atomic>
#include <chrono>
#include <iostream>

namespace {
using namespace std::chrono_literals;
void check(bool value) {
    if (!value)
        throw std::runtime_error("local transport contract");
}
struct FakeSession {
    static inline std::atomic<int> calls{0}, closed{0};
    static inline std::atomic<bool> release{false};
    FakeSession(const std::filesystem::path &, const std::filesystem::path &) {}
    std::string_view submit(const std::string &command) {
        ++calls;
        const auto limit = std::chrono::steady_clock::now() + 3s;
        while (!release && std::chrono::steady_clock::now() < limit)
            std::this_thread::yield();
        if (!release || command == "fail")
            throw std::runtime_error("request failed");
        if (command == "short")
            return "WGP1";
        static constexpr char packet[] = "WGP1\x02\0\0\0\0\0\0\0{}";
        return {packet, sizeof(packet) - 1};
    }
    void close() { ++closed; }
};
using Transport = wild::campaign::LocalTransport<FakeSession>;
std::string awaitReply(Transport &t) {
    const auto limit = std::chrono::steady_clock::now() + 3s;
    std::string reply;
    while (!t.poll(reply)) {
        if (std::chrono::steady_clock::now() >= limit)
            throw std::runtime_error("timeout");
        std::this_thread::yield();
    }
    return reply;
}
} // namespace
int main() {
    try {
        Transport t;
        t.openAt("engine");
        t.send("a");
        std::string reply;
        check(t.busy() && !t.poll(reply));
        bool duplicate = false;
        try {
            t.send("b");
        } catch (const std::logic_error &) {
            duplicate = true;
        }
        FakeSession::release = true;
        check(duplicate && awaitReply(t) == "{}" && !t.busy());
        t.send("accepted");
        t.close();
        t.close();
        check(FakeSession::closed == 1 && FakeSession::calls == 2);
        for (auto fault : {"short", "fail"}) {
            t.openAt("engine");
            t.send(fault);
            bool error = false;
            try {
                awaitReply(t);
            } catch (const std::runtime_error &e) {
                error = std::string(e.what()) ==
                        (std::string(fault) == "short" ? "Invalid campaign output frame" : "request failed");
            }
            check(error);
            t.close();
        }
        t.openAt("engine");
        t.send("reopened");
        check(awaitReply(t) == "{}" && FakeSession::calls == 5);
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
