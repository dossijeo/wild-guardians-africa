#include "v8-session.h"
#include "../../campaign-loader.h"
#include "../../session-owner.h"
#include "../frame-reader.h"
#include "../local-transport.h"
#include <atomic>
#include <thread>
#include <json.hpp>
#include <chrono>
#include <cmath>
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
// Exercise the same loader and atomic slot publication as the native menu.
// All input is generated in this process. No user save or profile is opened.
namespace fs = std::filesystem;
struct PrivateProfiles {
    fs::path root;
    PrivateProfiles() {
        const auto parent = fs::canonical(fs::temp_directory_path());
        const auto name = L"wild-v8-profile-" + std::to_wstring(Clock::now().time_since_epoch().count());
        root = parent / name;
        check(root.parent_path() == parent && fs::create_directory(root), "private directory");
    }
    PrivateProfiles(const PrivateProfiles &) = delete;
    ~PrivateProfiles() {
        std::error_code ec;
        fs::remove_all(root, ec);
        if (ec)
            std::cerr << "Profile cleanup: " << ec.message() << '\n';
    }
};
static Campaign loadCampaign(Profile profile, CampaignLoader::Source source, std::string slot = {},
                             fs::path file = {}) {
    CampaignLoader loader;
    loader.request(std::move(profile), source, 0, 0, std::move(slot), std::move(file));
    const auto deadline = Clock::now() + std::chrono::seconds(10);
    while (Clock::now() < deadline) {
        if (auto draft = loader.poll())
            return draft->finish();
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
    }
    throw std::runtime_error("profile loader timeout");
}
static Json startCommand(const Campaign &campaign, bool tutorial) {
    Json command{{"action", "start"},
                 {"snapshot", campaign.snapshot},
                 {"nativeAnimals", 1},
                 {"traceImpact", 1},
                 {"impactMetadataOnly", 1}};
    if (tutorial)
        command["tutorial"] = {{"enabled", true}, {"language", "es"}, {"seen", Json::array()}};
    return command;
}
static Json startProfile(Runner &runner, const Campaign &campaign, bool tutorial) {
    return runner.send(startCommand(campaign, tutorial));
}

// Replay the same new game through the threaded authority. Deliberately
// withhold HUD input until the owner has consumed the planting response.
static void hiringClock(const fs::path &root, const Campaign &initial, const Json &plant) {
    Transport transport;
    transport.openAt(root);
    VisualPublication views;
    ResponseEffects effects;
    SessionOwner<Transport> owner(transport, views, effects, 1);
    const auto deadline = Clock::now() + std::chrono::seconds(30);
    auto wait = [&] {
        check(Clock::now() < deadline, "hiring clock timeout");
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
    };
    auto read = [&] {
        check(owner.state() == SessionOwner<Transport>::State::Running && !owner.faulted(),
              "hiring clock fault");
        while (auto batch = effects.take())
            check(effects.ack(batch->session, batch->sequence), "hiring effect receipt");
        auto pair = views.read(1);
        check(pair && pair->latest, "missing owner publication");
        return Json::parse(pair->latest->payload);
    };
    const auto start = startCommand(initial, true);
    while (!owner.startCampaign(start)) wait();
    read();
    std::uint64_t id = 0;
    auto command = [&](const Json &input, double dt = 0.) {
        check(owner.command(++id, input), "hiring command rejected");
        owner.step(0);
        check(owner.pending(), "hiring command not sent");
        const bool allowAdvance = dt > 0;
        do {
            wait();
            owner.step(dt, allowAdvance);
            dt = 0;
        } while (owner.pending());
        return read();
    };
    command({{"action", "tutorialDismiss"}, {"messageId", "basic.introduction"}});
    command({{"action", "recommended"}});
    const auto hiring = command(plant, .08);
    check(hiring.at("hiring") == true && !hiring.at("pauses").empty(), "missing hiring pause");
    owner.step(1);
    check(!owner.pending() && !owner.boundaryBlocked() && std::abs(owner.backlog() - .08) < 1e-10,
          "advanced during hiring");
    check(command({{"action", "hire"}, {"crew", {1, 1, 1, 1}}}).at("workers") == 4, "hire failed");
    auto ready = command({{"action", "tutorialDismiss"}, {"messageId", "basic.work"}});
    check(ready.at("pauses").empty(), "work still paused");
    owner.step(0);
    check(owner.pending(), "owner did not resume after hiring");
    while (owner.pending()) {
        wait();
        owner.drainInFlight();
    }
    const auto resumed = read();
    check(resumed.at("elapsed").get<double>() > ready.at("elapsed").get<double>() &&
          !owner.boundaryBlocked(), "no simulated time after hiring");
    std::cout << "V8_HIRING_CLOCK elapsed=" << ready.at("elapsed") << " -> " << resumed.at("elapsed") << '\n';
    owner.close();
}
template <class F> void mustReject(F f, const char *why) {
    try {
        f();
    } catch (const std::exception &) {
        return;
    }
    throw std::runtime_error(why);
}
// Four contracts share the village entrance. Only workers admitted by
// the spatial registry belong in the scene, including on cold restore.
static void checkFarmEntry(const Json &state) {
    const auto &actors = state.at("actors");
    check(state.at("workers") == 4 && !actors.empty() && actors.size() <= 4, "invalid arrival roster");
    for (size_t i = 0; i < actors.size(); ++i)
        for (size_t j = 0; j < i; ++j) {
            const auto &a = actors.at(i), &b = actors.at(j);
            const double dx = a.at(3).get<double>() - b.at(3).get<double>();
            const double dz = a.at(4).get<double>() - b.at(4).get<double>();
            // Twice WORKER_SPATIAL_PROFILE.radius in this scene.
            check(a.at(0) != b.at(0) && std::hypot(dx, dz) >= .56 - 1e-6, "overlapping farm arrivals");
        }
}
static void profileTrip(const fs::path &root) {
    using Source = CampaignLoader::Source;
    PrivateProfiles temp;
    Profile local{temp.root / L"partida"}, destination{temp.root / L"importada-\u00f1"};
    const auto initial = loadCampaign(local, Source::Village);
    Json saved, plant;
    std::string first;
    {
        Runner runner(root);
        auto state = startProfile(runner, initial, true);
        first = runner.identity;
        check(state.at("tutorial").at("presentation").at("id") == "basic.introduction", "new game");
        runner.send({{"action", "tutorialDismiss"}, {"messageId", "basic.introduction"}});
        check(runner.send({{"action", "recommended"}}).at("center").get<bool>(), "center rejected");
        const auto guide = runner.send({{"action", "tutorialGuide"}, {"toolKind", "plant"}});
        const auto &p = guide.at("guide").at("target").at("position");
        plant = {{"action", "plant"}, {"x", p.at(0)}, {"z", p.at(2)}, {"crop", 0}};
        auto planting = runner.send(plant);
        check(planting.at("hiring").get<bool>(), "initial hiring");
        auto team = runner.send({{"action", "hire"}, {"crew", {1, 1, 1, 1}}});
        checkFarmEntry(team);
        check(team.at("actors").size() == 1, "queued workers shown at the entrance");
        state = runner.send({{"action", "tutorialDismiss"}, {"messageId", "basic.work"}});
        for (int i = 0; i < 36; i++) {
            state = runner.advance(state, .25);
            checkFarmEntry(state);
        }
        saved = runner.send({{"action", "save"}});
        check(saved.contains("save") && saved.at("elapsed") == state.at("elapsed"), "checkpoint missing");
        runner.close();
    }
    hiringClock(root, initial, plant);
    const auto slot = local.saveCopy(saved.at("save").get<std::string>());
    check(slot.id != initial.id && slot.workers == 4 && slot.plants == 1, "invalid new slot");
    const auto source = local.root / "slots" / ("slot-" + slot.id + ".json");
    const auto loaded = loadCampaign(local, Source::Slot, slot.id);
    check(loaded.snapshot == slot.snapshot && local.load(initial.id).snapshot == initial.snapshot,
          "local save bytes changed");
    const auto imported = loadCampaign(destination, Source::Import, {}, source);
    check(imported.snapshot == slot.snapshot && imported.id == slot.id, "import changed checkpoint");
    check(destination.importCopy(source).snapshot == imported.snapshot, "same import not idempotent");
    mustReject([&] { local.saveCopy(slot.snapshot); }, "duplicate save replaced slot");
    const auto conflict = temp.root / "conflict.json";
    {
        std::ofstream out(conflict, std::ios::binary);
        out << slot.snapshot << '\n';
    }
    mustReject([&] { destination.prepareImport(conflict); }, "conflicting import accepted");
    {
        std::ofstream out(conflict, std::ios::binary);
        out << "{\"saveVersion\":";
    }
    mustReject([&] { destination.prepareImport(conflict); }, "truncated import accepted");
    bool damaged = false;
    check(destination.list(damaged).size() == 1 && !damaged && local.list(damaged).size() == 2 && !damaged,
          "unexpected slots after rejected imports");
    for (const auto *profile : {&local, &destination}) {
        const auto restored = loadCampaign(*profile, Source::Slot, slot.id);
        check(restored.snapshot == slot.snapshot, "slot modified");
        Runner runner(root);
        auto resumed = startProfile(runner, restored, false);
        checkFarmEntry(resumed);
        check(first != runner.identity, "session identity reused");
        first = runner.identity;
        for (const char *key :
             {"day", "nights", "time", "elapsed", "money", "energy", "workers", "placed", "raid"})
            check(saved.at(key) == resumed.at(key), key);
        auto next = runner.advance(resumed, .25);
        check(next.at("workers") == 4 && next.at("center").get<bool>(), "lost village");
        runner.close();
        check(profile->load(slot.id).snapshot == slot.snapshot, "load mutated source");
    }
    std::cout << "V8_PROFILE_OK workers=4 plants=1 sessions=3 elapsed=" << saved.at("elapsed")
              << " bytes=" << slot.snapshot.size() << '\n';
}

int wmain(int argc, wchar_t **argv) {
    try {
        if (argc == 3 && std::wstring(argv[2]) == L"--profile") {
            threaded = true;
            profileTrip(std::filesystem::path(argv[1]));
            return 0;
        }
        if (argc != 3 && argc != 4)
            throw std::runtime_error(
                "usage: test <shell-directory> <snapshot> [--threaded] or test <shell-directory> --profile");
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
