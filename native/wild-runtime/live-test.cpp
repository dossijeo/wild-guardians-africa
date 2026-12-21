#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "profile.h"
#include <json.hpp>
#include <cstdio>
#include <random>
#include <cmath>

using Json = nlohmann::json;
static void check(bool valid, const char *detail) {
    if (!valid)
        throw std::runtime_error(detail);
}
static Json run(LivePipe &host, const Json &command) {
    std::string text;
    host.send(command.dump());
    while (!host.poll(text))
        SDL_Delay(1);
    auto j = Json::parse(text);
    if (j.contains("error"))
        throw std::runtime_error(j.at("error").get<std::string>());
    return j;
}
static void test() {
    auto path =
        std::filesystem::temp_directory_path() / ("wild-session-" + std::to_string(std::random_device{}()));
    check(std::filesystem::create_directory(path), "Temporary profile creation");
    Profile profile{path};
    const auto fresh = profile.prepareStart(0, 0, true)->finish();
    const auto point = Json::parse(fresh.snapshot).at("villages").at(0).at("center");
    LivePipe host;
    host.open();
    auto s = run(host, {{"action", "start"}, {"snapshot", fresh.snapshot}});
    check(s.at("day") == 1 && !s.at("center") && s.at("actors").empty(), "Unexpected opening");
    s = run(host, {{"action", "recommended"}});
    check(s.at("center") && s.at("note") == "", "Recommended center");
    const auto cash = s.at("money");
    s = run(host, {{"action", "plant"}, {"x", point.at("x")}, {"z", point.at("z")}, {"crop", 0}});
    check(s.at("note") != "" && s.at("money") == cash && s.at("placed").at("plants").empty(),
          "Overlapping plant");
    for (int z = -8; z <= 8 && s.at("placed").at("plants").empty(); ++z)
        for (int x = -8; x <= 8 && s.at("placed").at("plants").empty(); ++x)
            s = run(host, {{"action", "plant"},
                           {"x", point.at("x").get<double>() + x * 1.5},
                           {"z", point.at("z").get<double>() + z * 1.5},
                           {"crop", 0}});
    check(s.at("hiring") && s.at("placed").at("plants").size() == 1, "Plant and hire");
    s = run(host, {{"action", "hire"}, {"crew", {1, 0, 0, 1}}});
    check(!s.at("hiring") && s.at("note") == "", "Hiring confirmation");
    Json first;
    bool moved = false;
    for (int i = 0; i < 80; i++) {
        s = run(host, {{"action", "advance"}, {"seconds", .15}});
        for (auto &a : s.at("actors")) {
            auto id = a[0].get<std::string>();
            if (first.contains(id)) {
                auto &b = first.at(id);
                moved |= std::hypot(a[3].get<double>() - b[3].get<double>(),
                                    a[4].get<double>() - b[4].get<double>()) > .1;
            } else
                first[id] = a;
        }
        if (moved && first.size() == 2)
            break;
    }
    check(moved && first.size() == 2, "Workers never moved");
    auto saved = run(host, {{"action", "save"}});
    check(saved.contains("save"), "No save produced");
    host.close();
    auto second = profile.saveCopy(saved.at("save"));
    check(fresh.id != second.id && profile.load(fresh.id).snapshot == fresh.snapshot, "Source slot changed");
    host.open();
    auto resumed = run(host, {{"action", "start"}, {"snapshot", profile.load(second.id).snapshot}});
    check(resumed.at("elapsed") == s.at("elapsed") && resumed.at("money") == s.at("money") &&
              resumed.at("placed") == s.at("placed"),
          "Checkpoint did not restore");
    auto later = run(host, {{"action", "advance"}, {"seconds", .15}});
    check(later.at("elapsed") > s.at("elapsed"), "Resumed clock did not advance");
    host.close();
    profile.erase(second.id);
    profile.erase(fresh.id);
    std::filesystem::remove(path / "slots");
    std::filesystem::remove(path);
}
int main() {
    SDL_SetMainReady();
    try {
        check(SDL_Init(0), SDL_GetError());
        test();
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr, "Live test: %s (%s)\n", e.what(), SDL_GetError());
        SDL_Quit();
        return 1;
    }
}\n