#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "motion/campaign-animal.h"
#include "actions-data.h"
#include <filesystem>
#include <json.hpp>
#include <array>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>

using Json = nlohmann::json;
static void require(bool ok, const char *why) {
    if (!ok)
        throw std::runtime_error(why);
}
static Json request(LivePipe &pipe, const Json &command) {
    pipe.send(command.dump());
    std::string text;
    const auto start = SDL_GetTicks();
    while (!pipe.poll(text)) {
        if (SDL_GetTicks() - start >= 30000)
            throw std::runtime_error("Response exceeded 30 seconds");
        SDL_Delay(1);
    }
    auto response = Json::parse(text);
    if (response.contains("error"))
        throw std::runtime_error(response.at("error").get<std::string>());
    return response;
}
static std::array<Json, 4> run(const std::string &snapshot, bool native) {
    LivePipe host;
    host.open();
    std::array<Json, 4> result;
    Json start = {{"action", "start"}, {"snapshot", snapshot}};
    if (native)
        start["nativeAnimals"] = 1;
    result[0] = request(host, start);
    for (int i = 1; i <= 3; i++) {
        result[i] = request(host, {{"action", "advance"}, {"seconds", .02}, {"requestId", i}});
        // Both replies are part of the live protocol. Compare them verbatim across sessions below.
        const bool known = result[i].contains("advanceAck");
        require(known != result[i].contains("advanceUnconfirmed") &&
                    result[i].at(known ? "advanceAck" : "advanceUnconfirmed").at("requestId") == i,
                "Lost advance identity");
        require(result[i].at("note") == "" &&
                    result[i].at("elapsed").get<double>() > result[i-1].at("elapsed").get<double>(),
                "Raid clock failed to advance");
        if (native)
            std::cout << "raid tick=" << i << " receipt=" << (known ? "confirmed" : "unconfirmed") << '\n';
    }
    host.close();
    require(result.back().at("elapsed").get<double>() > result.front().at("elapsed").get<double>(),
            "clock did not advance");
    return result;
}
static void compare(const Json &oldView, const Json &nativeView, bool initial) {
    require(nativeView.at("nativeAnimals") == 1 && !oldView.contains("nativeAnimals"), "projection marker");
    const auto &oldActors = oldView.at("actors");
    const auto &newActors = nativeView.at("actors");
    require(oldActors.is_array() && newActors.is_array() && oldActors.size() == newActors.size(),
            "actor count/order");
    std::size_t pigs = 0;
    for (std::size_t i = 0; i < oldActors.size(); i++) {
        const auto &a = oldActors[i];
        const auto &b = newActors[i];
        if (!b.is_object()) {
            require(a == b, "unchanged actor tuple");
            continue;
        }
        require(a.is_array() && a.size() >= 7, "expected ordinary animal tuple");
        wild::motion::CampaignAnimal decoded{};
        require(b.size() <= 12 && !b.contains("bones") && !b.contains("targetId") && !b.contains("clip") &&
                    (b.at("path").is_null() || (b.at("path").is_array() && b.at("path").size() <= 1)),
                "unexpected state transferred");
        require(wild::motion::readCampaignAnimal(b, decoded) == wild::motion::AnimalRead::ready,
                "cannot decode ordinary animal");
        require(decoded.species == "warthog" && a[1] == "warthog", "animal species/order");
        require(a[0].get<std::string>() == "animal-" + std::to_string(decoded.state.id), "animal id/order");
        const auto name = wild::motion::animalClipName(decoded.state);
        const double duration =
            wild::animation::actionDuration(std::string(decoded.species), std::string(name));
        wild::motion::AnimalPose pose{};
        require(wild::motion::selectAnimalPose(decoded.state, nativeView.at("elapsed").get<double>(),
                                               duration, pose),
                "animal pose");
        const std::string tupleName = pose.name == "Walking"   ? "walk"
                                      : pose.name == "Running" ? "run"
                                                               : std::string(pose.name);
        require(a[2].get<std::string>() == tupleName, "animal clip");
        auto near = [](double x, double y) {
            return std::isfinite(x) && std::isfinite(y) && std::abs(x - y) <= 1e-8;
        };
        require(near(a[3].get<double>(), decoded.state.x) && near(a[4].get<double>(), decoded.state.z) &&
                    near(a[5].get<double>(), decoded.state.heading) && near(a[6].get<double>(), pose.time),
                "animal pose values");
        ++pigs;
    }
    require(pigs == 6, initial ? "initial six warthogs" : "missing moving warthogs");
    Json left = oldView, right = nativeView;
    left.erase("actors");
    right.erase("actors");
    right.erase("nativeAnimals");
    require(left == right, "non-actor response changed");
}
int main(int argc, char **argv) {
    SDL_SetMainReady();
    if (argc != 2) {
        std::cerr << "Usage: live-animal-test snapshot.json\n";
        return 1;
    }
    if (!SDL_Init(0)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    try {
        std::ifstream in(std::filesystem::u8path(argv[1]), std::ios::binary);
        require(bool(in), "Cannot open checkpoint");
        const std::string snapshot((std::istreambuf_iterator<char>(in)), {});
        require(!snapshot.empty(), "Empty checkpoint");
        const auto ordinary = run(snapshot, false), native = run(snapshot, true);
        for (std::size_t i = 0; i < ordinary.size(); i++)
            compare(ordinary[i], native[i], i == 0);
        std::cout << "Native animal projection: initial plus three advances matched\n";
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
