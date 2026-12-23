#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <filesystem>
#include "live-pipe.h"
#include "motion/live-hit.h"
#include <json.hpp>
#include <charconv>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
using Json = nlohmann::json;
static void check(bool condition, const char *why) {
    if (!condition)
        throw std::runtime_error(why);
}
static Json request(LivePipe &pipe, const Json &input) {
    pipe.send(input.dump());
    const auto deadline = SDL_GetTicks() + 45000;
    std::string text;
    while (!pipe.poll(text)) {
        if (SDL_GetTicks() >= deadline)
            throw std::runtime_error("LivePipe timeout");
        SDL_Delay(1);
    }
    auto result = Json::parse(text);
    if (result.contains("error"))
        throw std::runtime_error(result.at("error").dump());
    return result;
}
static const Json &nativeActor(const Json &view, const std::string &id) {
    for (const auto &a : view.at("actors"))
        if (a.is_object() && a.value("id", std::string{}) == id)
            return a;
    throw std::runtime_error("Native ordinary actor missing or replaced by physical tuple");
}
static const Json &standardActor(const Json &view, const std::string &id) {
    for (const auto &a : view.at("actors"))
        if (a.is_array() && !a.empty() && a.at(0) == id)
            return a;
    throw std::runtime_error("Standard actor missing");
}
static void noPhysical(const Json &view, const std::string &id) {
    for (const auto &p : view.at("palettes"))
        check(p.at(0) != id, "Target has physical palette");
}
static std::uint64_t numericId(const std::string &id) {
    check(id.rfind("animal-", 0) == 0, "Unexpected animal id");
    std::uint64_t value = 0;
    const auto p = std::from_chars(id.data() + 7, id.data() + id.size(), value);
    check(p.ec == std::errc{} && p.ptr == id.data() + id.size() && value > 0, "Invalid animal id");
    return value;
}
int main(int argc, char **argv) {
    try {
        check(argc == 2, "Usage: live-guardian-test <snapshot.json>");
        SDL_SetMainReady();
        check(SDL_Init(0), "SDL initialization failed");
        std::ifstream in(std::filesystem::u8path(argv[1]), std::ios::binary);
        check(bool(in), "Cannot open snapshot");
        const std::string snapshot((std::istreambuf_iterator<char>(in)), {});
        LivePipe standard, native;
        standard.open();
        native.open();
        const Json initial = {{"action", "start"}, {"snapshot", snapshot}};
        auto nstart = initial;
        nstart["nativeAnimals"] = 1;
        auto a = request(standard, initial), b = request(native, nstart);
        check(!a.contains("nativeAnimals") && b.value("nativeAnimals", 0) == 1, "Incorrect mode marker");
        check(a.at("elapsed") == b.at("elapsed"), "Start elapsed differs");
        check(a.at("defense").at("enabled").at(3) == true && b.at("defense").at("enabled").at(3) == true,
              "Attack unavailable in supplied snapshot");
        std::string target;
        for (const auto &candidate : b.at("defense").at("beasts"))
            if (candidate.at(3) > 0 && candidate.at(4) == true) {
                target = candidate.at(0).get<std::string>();
                break;
            }
        check(!target.empty(), "No eligible animal");
        const auto id = numericId(target);
        const Json command = {{"action", "attack"}, {"targetId", target}};
        a = request(standard, command);
        b = request(native, command);
        check(b.value("nativeAnimals", 0) == 1 && !a.contains("nativeAnimals"), "Cast mode marker changed");
        const auto &nativeRow = nativeActor(b, target);
        const auto &standardRow = standardActor(a, target);
        noPhysical(a, target);
        noPhysical(b, target);
        wild::motion::LiveHit hit{};
        check(wild::motion::readLiveHit(nativeRow, id, hit), "Missing or invalid projected hit");
        check(standardRow.at(1) == nativeRow.at("species"), "Species mismatch");
        check(std::abs(standardRow.at(3).get<double>() - nativeRow.at("x").get<double>()) < 1e-6 &&
                  std::abs(standardRow.at(4).get<double>() - nativeRow.at("z").get<double>()) < 1e-6,
              "Target position mismatch");
        check(std::abs(a.at("elapsed").get<double>() - b.at("elapsed").get<double>()) < 1e-9 &&
                  std::abs(hit.key - b.at("elapsed").get<double>()) < 1e-9 && hit.hit.at >= hit.key,
              "Hit clock mismatch");
        bool before = false, during = false, after = false;
        int physical = 0, reactive = 0;
        // A confirmed physics owner must take over the complete row in both streams.
        for (int step = 0; step < 40 && !after; ++step) {
            const Json advance = {{"action", "advance"}, {"seconds", .05}, {"requestId", step + 1}};
            a = request(standard, advance);
            b = request(native, advance);
            check(std::abs(a.at("elapsed").get<double>() - b.at("elapsed").get<double>()) < 1e-8,
                  "Evolution elapsed mismatch");
            const double age = b.at("elapsed").get<double>() - hit.hit.at;
            before |= age < 0;
            during |= age >= 0 && age < .16;
            after = age > 1.1;
            if (age >= 0 && !b.at("palettes").empty()) {
                bool owned = false;
                for (const auto &palette : b.at("palettes")) {
                    if (palette.at(0) != target)
                        continue;
                    check(standardActor(a, target) == standardActor(b, target), "Physics tuple differs");
                    for (const auto &actor : b.at("actors"))
                        check(!actor.is_object() || actor.at("id") != target, "Two pose sources for same id");
                    check(palette.at(4).size() == 21 * 16 && a.at("palettes") == b.at("palettes"),
                          "Physics palette differs");
                    check(!owned, "Duplicate palette");
                    owned = true;
                    ++physical;
                }
                if (owned)
                    continue;
            }
            if (age >= 0 && !after)
                ++reactive;
            noPhysical(a, target);
            noPhysical(b, target);
            wild::motion::LiveHit next{};
            const auto &row = nativeActor(b, target);
            check(wild::motion::readLiveHit(row, id, next), "Projected hit lost during the reaction");
            check(next.id == id && next.key == hit.key && next.hit.at == hit.hit.at &&
                      next.radius == hit.radius && next.hit.point == hit.hit.point &&
                      next.hit.direction == hit.hit.direction && next.hit.ground == hit.hit.ground &&
                      next.hit.intensity == hit.hit.intensity,
                  "Hit metadata changed");
            check(standardActor(a, target).at(1) == row.at("species"), "Evolution species mismatch");
        }
        std::cout << "physical=" << physical << " reactive=" << reactive << "\n";
        check(before && during && after && physical > 0 && reactive == 0, "Did not observe all three phases");
        std::cout << "PASS live guardian target=" << target << " at=" << hit.key << " cue=" << hit.hit.at
                  << " final=" << b.at("elapsed") << '\n';
        standard.close();
        native.close();
        SDL_Quit();
        return 0;
    } catch (const std::exception &error) {
        std::cerr << "FAIL live guardian: " << error.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
