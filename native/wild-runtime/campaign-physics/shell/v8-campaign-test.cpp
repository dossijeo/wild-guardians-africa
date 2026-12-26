#include "v8-session.h"
#include "../frame-reader.h"
#include "../local-transport.h"
#include <atomic>
#include <thread>
#include <json.hpp>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
#ifdef _WIN32
#define NOMINMAX
#include <windows.h>
#include <psapi.h>
#endif
using Json = nlohmann::json;
using Clock = std::chrono::steady_clock;
void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
void memory(const char *label) {
#ifdef _WIN32
    PROCESS_MEMORY_COUNTERS_EX p{};
    p.cb = sizeof(p);
    if (!GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS *>(&p),
                              sizeof(p)))
        throw std::runtime_error("memory query");
    std::cout << "MEMORY " << label << " private=" << p.PrivateUsage << " resident=" << p.WorkingSetSize
              << '\n';
#else
    std::cout << "MEMORY " << label << " unavailable\n";
#endif
}
// Test stages keep the motion packs beside the rules. An installed app keeps them one level above.
struct StagedSession : wild::campaign::V8Session {
    // Count complete WGP1 replies, including a final order drained without polling.
    inline static std::atomic<size_t> completed{}, wireBytes{};
    std::string_view submit(std::string_view command) {
        auto reply = V8Session::submit(command);
        wireBytes = reply.size();
        ++completed;
        return reply;
    }
    StagedSession(const std::filesystem::path &root, const std::filesystem::path &parent)
        : V8Session(root, std::filesystem::is_directory(root / "motion-packs") ? root : parent) {}
};
using Transport = wild::campaign::LocalTransport<StagedSession>;
static bool threaded = false;
struct Runner {
    std::unique_ptr<wild::campaign::V8Session> session;
    std::unique_ptr<Transport> transport;
    std::uint64_t id = 0, seq = 0;
    std::string identity;
    std::size_t binary = 0;
    Runner(const std::filesystem::path &root, std::unique_ptr<Transport> reuse = {}) {
        if (threaded) {
            transport = reuse ? std::move(reuse) : std::make_unique<Transport>();
            StagedSession::completed = 0;
            transport->openAt(root);
        } else
            session = std::make_unique<wild::campaign::V8Session>(root, root);
    }
    void close() {
        if (transport)
            transport->close();
        else
            session->close();
    }
    Json send(const Json &command) {
        Json j;
        if (transport) {
            transport->send(command.dump());
            std::string response;
            const auto deadline = Clock::now() + std::chrono::seconds(90);
            while (!transport->poll(response)) {
                if (Clock::now() > deadline)
                    throw std::runtime_error("thread reply timeout");
                std::this_thread::sleep_for(std::chrono::milliseconds(1));
            }
            j = Json::parse(response);
            // poll already validated the frame. Count the same binary section as the direct path,
            // including the ownership records which disappear when decoding poses.
            transport->captureFrame(j);
            check(StagedSession::completed == seq + 1 && StagedSession::wireBytes >= 12 + response.size(),
                  "thread receipt");
            binary += StagedSession::wireBytes - 12 - response.size();
        } else {
            const auto bytes = session->submit(command.dump());
            wild::campaign::FrameReader r;
            check(r.append(bytes.data(), bytes.size()) && r.ready(), "bad WGP1");
            binary += r.binary().size();
            j = Json::parse(r.json());
        }
        if (j.contains("error"))
            throw std::runtime_error(j.at("error").get<std::string>());
        const auto &o = j.at("impactOwners");
        auto s = o.at("session").get<std::string>();
        check(!s.empty(), "empty identity");
        if (identity.empty())
            identity = s;
        check(identity == s && o.at("seq").get<std::uint64_t>() == ++seq, "session sequence");
        if (command.at("action") == "advance") {
            const auto &ack = j.at("advanceAck");
            check(ack.at("requestId") == command.at("requestId") &&
                      ack.at("inputSecondsConsumed").get<double>() > 0 &&
                      ack.at("inputSecondsConsumed").get<double>() <= command.at("seconds").get<double>(),
                  "advance receipt");
        }
        return j;
    }
    Json advance(const Json &last, double dt) {
        auto j = send({{"action", "advance"}, {"requestId", ++id}, {"seconds", dt}});
        check(j.at("elapsed").get<double>() > last.at("elapsed").get<double>() && j.at("result").is_null(),
              "advance state");
        return j;
    }
    Json finish(Json j, int day) {
        for (int i = 0; i < 1200; ++i) {
            if (j.at("hiring").get<bool>()) {
                check(!j.at("raid").get<bool>() && j.at("day").get<int>() > day, "dawn state");
                return j;
            }
            check(j.at("pauses").empty() && j.at("result").is_null(), "unexpected pause");
            j = advance(j, 1);
        }
        throw std::runtime_error("dawn timeout");
    }
};
int wmain(int argc, wchar_t **argv) {
    try {
        if (argc != 3 && argc != 4)
            throw std::runtime_error("usage: test <shell-directory> <snapshot> [--threaded]");
        threaded = argc == 4 && std::wstring(argv[3]) == L"--threaded";
        if (argc == 4 && !threaded)
            throw std::runtime_error("invalid option");
        const auto root = std::filesystem::path(argv[1]);
        std::ifstream in(std::filesystem::path(argv[2]), std::ios::binary);
        const std::string source((std::istreambuf_iterator<char>(in)), {});
        check(!source.empty(), "snapshot missing");
        auto started = Clock::now();
        memory("before");
        Json saved, end;
        std::string firstIdentity, secondIdentity;
        std::unique_ptr<Transport> reuse;
        {
            Runner a(root);
            memory("first-open");
            auto first = a.send({{"action", "start"},
                                 {"snapshot", source},
                                 {"nativeAnimals", 1},
                                 {"traceImpact", 1},
                                 {"impactMetadataOnly", 1}});
            firstIdentity = a.identity;
            check(first.at("raid").get<bool>(), "no raid");
            std::string target;
            for (const auto &b : first.at("defense").at("beasts"))
                if (b.at(3).get<double>() > 0 && b.at(4).get<bool>()) {
                    target = b.at(0).get<std::string>();
                    break;
                }
            check(!target.empty() && first.at("defense").at("enabled").at(3).get<bool>(),
                  "target unavailable");
            auto state = a.send({{"action", "attack"}, {"targetId", target}});
            check(state.at("note") == "", "attack rejected");
            bool seen = false, done = false;
            for (int i = 0; i < 100; ++i) {
                state = a.advance(state, .25);
                bool found = false;
                for (const auto &row : state.at("impactOwners").at("rows"))
                    if (row.at("id") == target)
                        found = true;
                if (found)
                    seen = true;
                else if (seen) {
                    done = true;
                    break;
                }
            }
            check(seen && done && a.binary > 0, "impact incomplete");
            saved = a.send({{"action", "save"}});
            check(saved.contains("save") && saved.at("save").is_string() &&
                      saved.at("note") != "save-unavailable" && saved.at("elapsed") == state.at("elapsed") &&
                      saved.at("impactOwners").at("rows").empty(),
                  "save failed");
            end = a.finish(saved, first.at("day").get<int>());
            check(end.at("nights").get<int>() == first.at("nights").get<int>() + 1, "night count");
            std::cout << "ORIGINAL responses=" << a.seq << " bytes=" << a.binary << '\n';
            memory("first-end");
            auto t = Clock::now();
            a.close();
            std::cout << "CLOSE first_ms="
                      << std::chrono::duration<double, std::milli>(Clock::now() - t).count() << '\n';
        }
        memory("after-first-close");
        {
            Runner b(root);
            memory("second-open");
            auto resumed = b.send({{"action", "start"},
                                   {"snapshot", saved.at("save")},
                                   {"nativeAnimals", 1},
                                   {"traceImpact", 1},
                                   {"impactMetadataOnly", 1}});
            check(b.identity != firstIdentity, "identity reused");
            for (const char *key : {"day", "nights", "time", "elapsed", "money", "energy", "raid"})
                check(resumed.at(key) == saved.at(key), "restored state mismatch");
            auto final = b.finish(resumed, saved.at("day").get<int>());
            for (const char *key : {"day", "nights", "hiring", "result"})
                check(final.at(key) == end.at(key), "dawn mismatch");
            std::cout << "RESUMED responses=" << b.seq << " bytes=" << b.binary << '\n';
            memory("second-end");
            auto t = Clock::now();
            if (threaded) {
                secondIdentity = b.identity;
                b.transport->send(Json{{"action", "save"}}.dump());
                check(b.transport->busy(), "in-flight command not queued");
            }
            b.close();
            if (threaded)
                check(StagedSession::completed == b.seq + 1, "unfinished or replayed final command");
            reuse = std::move(b.transport);
            std::cout << "CLOSE second_ms="
                      << std::chrono::duration<double, std::milli>(Clock::now() - t).count() << '\n';
        }
        memory("after-second-close");
        if (threaded) {
            Runner c(root, std::move(reuse));
            auto reopened = c.send({{"action", "start"},
                                    {"snapshot", saved.at("save")},
                                    {"nativeAnimals", 1},
                                    {"traceImpact", 1},
                                    {"impactMetadataOnly", 1}});
            check(c.identity != firstIdentity && c.identity != secondIdentity && c.seq == 1 &&
                      reopened.at("elapsed") == saved.at("elapsed"),
                  "reopen after in-flight close");
            c.close();
            memory("after-third-close");
        }
        std::cout << "V8_CAMPAIGN PASS elapsed_ms="
                  << std::chrono::duration<double, std::milli>(Clock::now() - started).count() << '\n';
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
