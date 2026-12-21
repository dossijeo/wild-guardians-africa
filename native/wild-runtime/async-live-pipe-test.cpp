#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "async-start.h"
#include "profile.h"
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <atomic>
#include <iostream>
#include <json.hpp>
#include <random>
#include <stdexcept>
#include <string>

// Observe writes to the real child process and force short writes, even for small commands.
static size_t attempts = 0;
static std::string delivered;
static size_t writeFragment(SDL_IOStream *input, const void *data, size_t length) {
    ++attempts;
    const auto count = SDL_WriteIO(input, data, length > 1024 ? 1024 : length);
    delivered.append(static_cast<const char *>(data), count);
    return count;
}
#define SDL_WriteIO writeFragment
#include "live-pipe.h"
#undef SDL_WriteIO

using Json = nlohmann::json;
using Starter = AsyncStart<LivePipe>;
static void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
static Starter::Result wait(Starter &starter, Starter::State expected) {
    const auto start = SDL_GetTicks();
    for (;;) {
        auto r = starter.poll();
        if (r.state == expected)
            return r;
        if (r.state == Starter::State::failed)
            throw std::runtime_error("process start: " + r.error);
        if (r.state != Starter::State::pending)
            throw std::runtime_error("unexpected async state");
        if (SDL_GetTicks() - start > 20000)
            throw std::runtime_error("async start timeout");
        SDL_Delay(1);
    }
}
static Json request(LivePipe &pipe, const Json &q) {
    delivered.clear();
    attempts = 0;
    const auto text = q.dump();
    pipe.send(text);
    check(attempts == 1 && pipe.busy(), "send must attempt one write before the next poll");
    bool refused = false;
    try {
        pipe.send(text);
    } catch (const std::runtime_error &) {
        refused = true;
    }
    check(refused && attempts == 1, "second command while awaiting a response");
    std::string raw;
    const auto start = SDL_GetTicks();
    while (!pipe.poll(raw)) {
        if (SDL_GetTicks() - start > 30000)
            throw std::runtime_error("engine response timeout");
        SDL_Delay(1);
    }
    check(delivered == text + "\n" && !pipe.busy(), "partial writes must preserve exactly one command");
    auto response = Json::parse(raw);
    if (response.contains("error"))
        throw std::runtime_error(response["error"].get<std::string>());
    return response;
}
static std::unique_ptr<LivePipe> launch() {
    auto p = std::make_unique<LivePipe>();
    p->open();
    return p;
}
struct TemporaryProfile {
    std::filesystem::path path = std::filesystem::temp_directory_path() /
                                 ("wild-async-live-" + std::to_string(std::random_device{}()));
    TemporaryProfile() { check(std::filesystem::create_directory(path), "temporary profile"); }
    ~TemporaryProfile() {
        std::error_code ec;
        std::filesystem::remove(path / "slots", ec);
        std::filesystem::remove(path, ec);
    }
};
int main() {
    SDL_SetMainReady();
    try {
        check(SDL_Init(0), SDL_GetError());
        TemporaryProfile temporary;
        const std::string snapshot = Profile{temporary.path}.prepareStart(0, 0, true)->preview().snapshot;
        {
            std::atomic<bool> entered{false}, opened{false};
            Starter starter;
            check(starter.start(launch), "first launch");
            auto first = wait(starter, Starter::State::ready);
            check(first.value && first.value->running(), "first transfer");
            auto drained = wait(starter, Starter::State::idle);
            check(!drained.value, "duplicate transfer");
            auto firstReply = request(*first.value, {{"action", "start"}, {"snapshot", snapshot}});
            check(firstReply.at("day") == 1 && firstReply.at("center") == false, "first engine startup");
            first.value->close();
            first.value.reset();
            check(starter.start([&] {
                entered = true;
                auto p = launch();
                opened = true;
                return p;
            }),
                  "cancel launch");
            starter.cancel();
            auto cancelled = wait(starter, Starter::State::cancelled);
            check(!cancelled.value && entered && opened, "cancel and real open");
            check(starter.start(launch), "retry launch");
            auto retry = wait(starter, Starter::State::ready);
            check(retry.value && retry.value->running(), "retry transfer");
            wait(starter, Starter::State::idle);
            auto retryReply = request(*retry.value, {{"action", "start"}, {"snapshot", snapshot}});
            check(retryReply.at("day") == 1 && retryReply.at("center") == false, "retry engine startup");
            auto built = request(*retry.value, {{"action", "recommended"}});
            check(built.at("center") == true && built.at("note") == "", "retry operational command");
            retry.value->close();
            starter.shutdown();
        }
        SDL_Quit();
        std::cout << "real AsyncStart and LivePipe engine checks passed; cancellation requested immediately, "
                     "in-flight overlap not observed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
