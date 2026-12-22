#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#if !defined(WILD_SESSION_THREAD_CLOCK) || defined(WILD_VALIDATE_THREAD_CLOCK) ||                            \
    defined(WILD_VALIDATION_PROFILE_ONLY)
#error Requires the optional production clock without QA macros.
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include <cmath>
#include <filesystem>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
struct Summary {
    bool raidSeen = false, raidEnded = false;
    int savedDay = 0, savedNights = 0;
    std::string sourceId, savedId;
};
static Summary run(const std::filesystem::path &root, const std::string &snapshot, unsigned interval,
                   bool duringRaid = false) {
    Profile profile{root};
    Campaign game = profile.saveCopy(snapshot);
    const std::string sourceId = game.id, sourceBytes = profile.load(sourceId).snapshot;
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    WorldControls c;
    c.open(frame, game, Preferences{});
    c.resize(1280, 720);
    auto &h = c.live;
    LiveWorld world;
    world.open(game, frame, profile, false, 0, h);
    check(h.available, "fixture unavailable");
    auto pump = [&] {
        world.advance(game, frame, c, false, 0.f);
        check(!world.sessionStopped(), "session stopped");
    };
    auto until = [&](auto condition, const char *why, unsigned limit = 30000) {
        const auto end = SDL_GetTicks() + limit;
        while (!condition()) {
            pump();
            check(SDL_GetTicks() < end, why);
            SDL_Delay(2);
        }
    };
    auto command = [&](const char *name, auto done) {
        check(c.action.empty(), "action already pending");
        c.action = name;
        world.command(c, game);
        until([&] { return c.action.empty() && !h.busy && done(); }, name);
    };
    command("play", [&] { return h.active; });
    check(h.paused && !h.raid && !h.hiring, "fixture not initially paused before raid");
    command("speed", [&] { return h.speed == 2; });
    command("speed", [&] { return h.speed == 5; });
    command("pause", [&] { return !h.paused; });
    Summary summary;
    summary.sourceId = sourceId;
    double lastTime = game.time;
    int lastDay = game.day;
    const auto deadline = SDL_GetTicks() + 120000;
    while (duringRaid ? !summary.raidSeen : !summary.raidEnded) {
        SDL_Delay(interval);
        pump();
        check(SDL_GetTicks() < deadline, "raid transition not observed before limit");
        check(!h.paused && !h.hiring, "campaign paused before raid ended");
        check(game.day > lastDay || (game.day == lastDay && game.time + 1e-6 >= lastTime),
              "published clock regressed");
        lastDay = game.day;
        lastTime = game.time;
        if (h.raid && !summary.raidSeen) {
            summary.raidSeen = true;
            std::cout << "RAID_SEEN cadence=" << interval << " day=" << game.day << " time=" << game.time
                      << "\n";
        }
        if (summary.raidSeen && !h.raid) {
            summary.raidEnded = true;
            std::cout << "RAID_ENDED cadence=" << interval << " day=" << game.day << " time=" << game.time
                      << "\n";
        }
    }
    command("pause", [&] { return h.paused; });
    double stable = game.time;
    int stableDay = game.day;
    auto since = SDL_GetTicks();
    const auto settled = since + 30000;
    while (SDL_GetTicks() - since < 700) {
        pump();
        if (stableDay != game.day || std::abs(stable - game.time) > 1e-6) {
            stable = game.time;
            stableDay = game.day;
            since = SDL_GetTicks();
        }
        check(SDL_GetTicks() < settled, "pause did not settle");
        SDL_Delay(2);
    }
    check(h.raid == duringRaid && !h.hiring, "unexpected raid state before save");
    bool damaged = false;
    const auto before = profile.list(damaged);
    check(!damaged, "prior slot damaged");
    h.message.clear();
    c.action = "save";
    world.command(c, game);
    until([&] { return h.saveConfirmation || (!h.message.empty() && !h.busy); }, "save response");
    if (!h.saveConfirmation) {
        std::cerr << "SAVE_REJECTED day=" << game.day << " time=" << game.time << " message=" << h.message
                  << "\n";
        throw std::runtime_error("checkpoint unavailable");
    }
    const auto after = profile.list(damaged);
    check(!damaged && after.size() == before.size() + 1, "save rejected or duplicated");
    for (const auto &candidate : after) {
        bool old = false;
        for (const auto &p : before)
            old |= p.id == candidate.id;
        if (!old) {
            check(summary.savedId.empty(), "multiple new slots");
            summary.savedId = candidate.id;
        }
    }
    check(!summary.savedId.empty() && summary.savedId != sourceId, "save identity");
    Campaign saved = profile.load(summary.savedId);
    const auto savedBytes = saved.snapshot;
    const auto data = nlohmann::json::parse(savedBytes);
    check(data.at("slotId") == summary.savedId && saved.day == stableDay &&
              std::abs(saved.time - stable) < 1e-6 &&
              (duringRaid ? data.at("raid").is_object() : data.at("raid").is_null()) &&
              data.at("workerNativeAuthorityCheckpoint").is_object(),
          "save state or checkpoint mismatch");

    const auto raidId = duringRaid ? data.at("raid").at("id").get<std::string>() : std::string{};
    check(!duringRaid || !raidId.empty(), "raid identity missing");
    const int savedMoney = saved.money;
    check(profile.load(sourceId).snapshot == sourceBytes, "source changed");
    summary.savedDay = saved.day;
    summary.savedNights = saved.nights;
    world.close();
    const auto retire = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < retire, "retire timeout");
        SDL_Delay(2);
    }
    world.shutdown();
    WorldFrame f2 = generateWorld(saved);
    populateWorld(f2, saved);
    WorldControls c2;
    c2.open(f2, saved, Preferences{});
    c2.resize(1280, 720);
    LiveWorld resumed;
    resumed.open(saved, f2, profile, false, 0, c2.live);
    check(c2.live.available, "saved copy unavailable");
    c2.action = "play";
    resumed.command(c2, saved);
    const auto end = SDL_GetTicks() + 30000;
    while (!c2.live.active) {
        resumed.advance(saved, f2, c2, false, 0.f);
        check(!resumed.sessionStopped() && SDL_GetTicks() < end, "reopen failed");
        SDL_Delay(2);
    }
    check(c2.live.paused && c2.live.raid == duringRaid && saved.id == summary.savedId &&
              saved.day == stableDay && std::abs(saved.time - stable) < 1e-6 &&
              saved.nights == summary.savedNights && saved.money == savedMoney &&
              (!duringRaid || nlohmann::json::parse(saved.snapshot).at("raid").at("id") == raidId),
          "milestone not preserved on reopen");
    const auto quiet = SDL_GetTicks() + 500;
    while (SDL_GetTicks() < quiet) {
        resumed.advance(saved, f2, c2, false, 0.f);
        check(!resumed.sessionStopped() && c2.live.paused && c2.live.raid == duringRaid &&
                  saved.day == stableDay && std::abs(saved.time - stable) < 1e-6,
              "reopened pause changed");
        SDL_Delay(2);
    }
    check(profile.load(summary.savedId).snapshot == savedBytes &&
              profile.load(sourceId).snapshot == sourceBytes &&
              profile.list(damaged).size() == after.size() && !damaged,
          "slots changed on reopen");
    if (duringRaid) {
        c2.action = "pause";
        resumed.command(c2, saved);
        check(!c2.live.paused, "resume rejected");
        const auto raidDeadline = SDL_GetTicks() + 120000;
        while (c2.live.raid) {
            resumed.advance(saved, f2, c2, false, 0.f);
            check(!resumed.sessionStopped() && !c2.live.paused && SDL_GetTicks() < raidDeadline,
                  "raid did not finish after reopen");
            SDL_Delay(10);
        }
        summary.raidEnded = true;
        std::cout << "RAID_ENDED_AFTER_REOPEN id=" << raidId << " day=" << saved.day << " time=" << saved.time
                  << "\n";
        check(profile.load(summary.savedId).snapshot == savedBytes &&
                  profile.load(sourceId).snapshot == sourceBytes &&
                  profile.list(damaged).size() == after.size() && !damaged,
              "slots changed after raid");
    }
    resumed.close();
    const auto retire2 = SDL_GetTicks() + 15000;
    while (!resumed.collectRetired()) {
        check(SDL_GetTicks() < retire2, "reopen retire timeout");
        SDL_Delay(2);
    }
    resumed.shutdown();
    std::cout << "PASS cadence=" << interval << " savedDay=" << summary.savedDay
              << " nights=" << summary.savedNights << " id=" << summary.savedId << "\n";
    return summary;
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_AUDIO)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    try {
        const auto *tmp = SDL_getenv("WG_BETA_TMP"), *flag = std::getenv("WG_SESSION_THREAD_CLOCK");
        check(tmp && *tmp && flag && std::string(flag) == "1", "launcher scratch and opt-in required");
        check(!std::getenv("WG_NATIVE_THREAD_PAUSED") && !std::getenv("WG_NATIVE_THREAD_CLOCK") &&
                  !std::getenv("WG_NATIVE_TUTORIAL"),
              "QA environment must be unset");
        const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
        check(!snapshot.empty(), "fixture missing");
        const auto base = std::filesystem::u8path(tmp), regular = base / "cadence-regular",
                   sparse = base / "cadence-sparse";
        check(std::filesystem::create_directory(regular) && std::filesystem::create_directory(sparse),
              "profile must be new");
        const auto active = base / "cadence-active";
        check(std::filesystem::create_directory(active), "active profile must be new");
        const auto mid = run(active, snapshot, 10, true);
        check(mid.raidSeen && mid.raidEnded && mid.savedId != mid.sourceId, "active raid save");
        const auto a = run(regular, snapshot, 10), b = run(sparse, snapshot, 125);
        check(a.raidSeen && a.raidEnded && b.raidSeen && b.raidEnded, "raid milestones missing");
        check(a.sourceId == b.sourceId && a.savedId != a.sourceId && b.savedId != b.sourceId &&
                  a.savedId != b.savedId,
              "branch identities");
        std::cout << "PASS both branches saw raid start/end and preserved paused save milestones\n";
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
    SDL_Quit();
    return 0;
}
