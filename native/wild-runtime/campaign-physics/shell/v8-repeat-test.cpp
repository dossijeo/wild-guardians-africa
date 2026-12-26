#include "v8-session.h"
#include "../local-transport.h"
#include <json.hpp>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <set>
#include <stdexcept>
#include <thread>
#ifdef _WIN32
#define NOMINMAX
#include <windows.h>
#include <psapi.h>
#endif
using Json = nlohmann::json;
using Clock = std::chrono::steady_clock;
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
void memory(int cycle) {
#ifdef _WIN32
    PROCESS_MEMORY_COUNTERS_EX p{};
    p.cb = sizeof(p);
    check(
        GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS *>(&p), sizeof(p)),
        "memory");
    std::cout << "REPEAT_MEMORY cycle=" << cycle << " private=" << p.PrivateUsage
              << " resident=" << p.WorkingSetSize << '\n';
#else
    std::cout << "REPEAT_MEMORY cycle=" << cycle << " unavailable=1\n";
#endif
}
struct ShellSession {
    wild::campaign::V8Session impl;
    ShellSession(const std::filesystem::path &root, const std::filesystem::path &) : impl(root, root) {}
    std::string_view submit(std::string_view text) { return impl.submit(text); }
    void close() { impl.close(); }
};
using Transport = wild::campaign::LocalTransport<ShellSession>;
Json receive(Transport &transport) {
    std::string raw;
    const auto deadline = Clock::now() + std::chrono::seconds(90);
    while (!transport.poll(raw)) {
        if (Clock::now() > deadline)
            throw std::runtime_error("response timeout");
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
    }
    auto json = Json::parse(raw);
    if (json.contains("error"))
        throw std::runtime_error(json.at("error").get<std::string>());
    transport.captureFrame(json);
    return json;
}
int wmain(int argc, wchar_t **argv) {
    try {
        if (argc < 3 || argc > 4)
            throw std::runtime_error("usage: <shell dir> <snapshot> [iterations]");
        const int rounds = argc == 4 ? std::stoi(argv[3]) : 8;
        if (rounds < 1 || rounds > 32)
            throw std::runtime_error("iterations 1..32");
        const std::filesystem::path root(argv[1]);
        std::ifstream input(std::filesystem::path(argv[2]), std::ios::binary);
        const std::string snapshot((std::istreambuf_iterator<char>(input)), {});
        check(!snapshot.empty(), "missing snapshot");
        // ShellSession uses the supplied shell directory as both asset and motion root.
        Transport transport;
        std::set<std::string> identities;
        memory(0);
        for (int cycle = 1; cycle <= rounds; ++cycle) {
            const auto begin = Clock::now();
            transport.openAt(root);
            std::string stale;
            check(!transport.poll(stale), "residual reply after reopen");
            transport.send(Json{{"action", "start"},
                                {"snapshot", snapshot},
                                {"nativeAnimals", 1},
                                {"traceImpact", 1},
                                {"impactMetadataOnly", 1}}
                               .dump());
            auto state = receive(transport);
            const auto session = state.at("impactOwners").at("session").get<std::string>();
            check(!session.empty() && identities.insert(session).second &&
                      state.at("impactOwners").at("seq") == 1,
                  "session identity");
            const double initial = state.at("elapsed").get<double>();
            for (int step = 1; step <= 4; ++step) {
                transport.send(Json{{"action", "advance"}, {"requestId", step}, {"seconds", .25}}.dump());
                state = receive(transport);
                check(state.at("impactOwners").at("session") == session &&
                          state.at("impactOwners").at("seq") == step + 1 &&
                          state.at("advanceAck").at("requestId") == step &&
                          state.at("advanceAck").at("inputSecondsConsumed").get<double>() > 0,
                      "advance sequence");
            }
            check(state.at("elapsed").get<double>() > initial, "clock did not move");
            double drain = 0;
            if (cycle % 2 == 0) {
                transport.send(Json{{"action", "save"}}.dump());
                check(transport.busy(), "save not pending");
                auto start = Clock::now();
                auto saved = receive(transport);
                drain = std::chrono::duration<double, std::milli>(Clock::now() - start).count();
                check(saved.at("impactOwners").at("seq") == 6 && saved.contains("save") &&
                          saved.at("save").is_string(),
                      "save missing");
                check(!transport.poll(stale), "save drained twice");
            }
            auto start = Clock::now();
            transport.close();
            const auto close = std::chrono::duration<double, std::milli>(Clock::now() - start).count();
            check(!transport.running() && !transport.busy() && !transport.poll(stale),
                  "residual after close");
            memory(cycle);
            std::cout << "REPEAT cycle=" << cycle << " saved=" << (cycle % 2 == 0) << " drain_ms=" << drain
                      << " close_ms=" << close << " cycle_ms="
                      << std::chrono::duration<double, std::milli>(Clock::now() - begin).count() << '\n';
        }
        std::cout << "V8_REPEAT PASS cycles=" << rounds << '\n';
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
