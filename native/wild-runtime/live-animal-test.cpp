#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "motion/campaign-animal.h"
#include "motion/live-animal.h"
#include "motion/animal-bank.h"
#include "motion/animal-draw.h"
#include "profile.h"
#include "world-frame.h"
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
                    result[i].at("elapsed").get<double>() > result[i - 1].at("elapsed").get<double>(),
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
        // Decode from a short-lived copy to detect borrowed string references.
        WorldActor live;
        {
            Json row = b;
            require(wild::motion::decodeLiveAnimal(row, nativeView.at("elapsed").get<double>(), live),
                    "live animal decode");
        }
        auto nearFloat = [](double x, double y) {
            return std::isfinite(x) && std::isfinite(y) && x == static_cast<float>(y);
        };
        require(live.id == a[0].get<std::string>() && live.model == a[1].get<std::string>() &&
                    live.clip == a[2].get<std::string>() && nearFloat(live.x, a[3].get<double>()) &&
                    nearFloat(live.z, a[4].get<double>()) && nearFloat(live.yaw, a[5].get<double>()) &&
                    nearFloat(live.time, a[6].get<double>()),
                "live actor differs from tuple");
        require(live.sampleId == decoded.state.id && live.motionId == 0 && live.bones.empty(),
                "live actor sample identity or palette");
        const WorldActor before = live;
        require(!wild::motion::decodeLiveAnimal(Json::object(), nativeView.at("elapsed").get<double>(), live),
                "invalid animal accepted");
        require(live.id == before.id && live.model == before.model && live.clip == before.clip &&
                    live.x == before.x && live.y == before.y && live.z == before.z &&
                    live.yaw == before.yaw && live.time == before.time && live.scale == before.scale &&
                    live.recoveryExit == before.recoveryExit && live.sampleId == before.sampleId &&
                    live.motionId == before.motionId && live.motionIndex == before.motionIndex &&
                    live.bones == before.bones,
                "failed decode changed output");
        require(wild::motion::actionName("walk") == "Walking" &&
                    wild::motion::actionName("run") == "Running" &&
                    wild::motion::actionName("Attack") == "Attack",
                "action name mapping");
        ++pigs;
    }
    require(pigs == 6, initial ? "initial six warthogs" : "missing moving warthogs");
    Json left = oldView, right = nativeView;
    left.erase("actors");
    right.erase("actors");
    right.erase("nativeAnimals");
    require(left == right, "non-actor response changed");
}
static void checkDraw(const std::string &snapshot, const std::array<Json, 4> &views,
                      const std::filesystem::path &directory) {
    const Json saved = Json::parse(snapshot);
    require(saved.at("seed") == "712" && saved.at("biome") == "sabana", "unexpected terrain fixture");
    Campaign campaign;
    campaign.seed = "712";
    campaign.biome = 0;
    campaign.culture = 0;
    campaign.snapshot = snapshot;
    WorldFrame frame = generateWorld(campaign);
    wild::motion::AnimalBank bank;
    wild::motion::AnimalDraw draw;
    bank.open(directory);
    std::vector<WorldActor> inputs;
    for (const auto &row : views.front().at("actors")) {
        if (!row.is_object())
            continue;
        WorldActor actor;
        require(wild::motion::decodeLiveAnimal(row, views.front().at("elapsed").get<double>(), actor),
                "draw input decode");
        actor.y = frame.heightAt(actor.x, actor.z);
        require(std::isfinite(actor.y), "animal outside terrain");
        inputs.push_back(actor);
    }
    require(inputs.size() == 6, "six draw inputs");
    const auto original = inputs;
    // Only poll can install a finished job. The first draw polls before it requests the model.
    require(draw.prepare(bank, frame, inputs) && !draw.batch(), "first draw did not stay asynchronous");
    for (const auto &actor : draw.actors())
        require(!actor.motionId && !actor.clip.empty(), "pending draw lost baked animation");
    const auto deadline = SDL_GetTicks() + 30000;
    while (!bank.request("warthog")) {
        require(!bank.failed(), "animal pack failed");
        require(SDL_GetTicks() < deadline, "animal pack exceeded 30 seconds");
        bank.poll();
        SDL_Delay(1);
    }
    require(draw.prepare(bank, frame, inputs), "resident preparation failed");
    const auto *batch = draw.batch();
    require(batch && batch->size() == 6 && draw.actors().size() == inputs.size(), "resident batch size");
    for (std::size_t i = 0; i < inputs.size(); ++i) {
        const auto &src = inputs[i];
        const auto &out = draw.actors()[i];
        require(src.id == original[i].id && src.model == original[i].model && src.clip == original[i].clip &&
                    src.x == original[i].x && src.y == original[i].y && src.z == original[i].z &&
                    src.yaw == original[i].yaw && src.time == original[i].time &&
                    src.sampleId == original[i].sampleId && src.motionId == original[i].motionId &&
                    src.bones == original[i].bones,
                "draw mutated input");
        require(out.sampleId == src.sampleId && out.motionId == src.sampleId &&
                    out.motionIndex < batch->size() && batch->id(out.motionIndex) == src.sampleId &&
                    batch->count(out.motionIndex) > 0,
                "sample identity or palette missing");
        const auto origin = batch->origin(out.motionIndex);
        require(std::abs(origin[0] - src.x) < 1e-4 && std::abs(origin[1] - src.y) < 1e-4 &&
                    std::abs(origin[2] - src.z) < 1e-4,
                "palette origin differs from ground");
        const auto first = batch->offset(out.motionIndex), count = batch->count(out.motionIndex);
        require(first + count <= batch->used(), "palette range");
        for (std::size_t j = first; j < first + count; ++j)
            for (float v : batch->data()[j].v)
                require(std::isfinite(v), "invalid palette matrix");
    }
    draw.clear();
    bank.close();
    require(!draw.batch(), "closed draw retained palettes");
    bank.open(directory);
    require(draw.prepare(bank, frame, inputs) && !draw.batch(), "new session inherited palettes");
    bank.close(); // Abandon an in-flight job and reopen with a different directory.
    bank.open(directory / "missing-pack-test");
    require(draw.prepare(bank, frame, inputs) && !draw.batch(), "cancelled load survived reopen");
    const auto end = SDL_GetTicks() + 5000;
    while (!bank.failed() && SDL_GetTicks() < end) {
        bank.poll();
        SDL_Delay(1);
    }
    require(bank.failed() && !draw.prepare(bank, frame, inputs) && !draw.batch(),
            "missing pack was not reported");
    for (const auto &actor : draw.actors())
        require(!actor.motionId && !actor.clip.empty(), "unavailable pack lost baked animation");
    bank.close();
    bank.shutdown();
    std::cout << "Animal bank: " << "pending observed"
              << ", six resident palettes and clean reopen\n";
}
int main(int argc, char **argv) {
    SDL_SetMainReady();
    if (argc != 3) {
        std::cerr << "Usage: live-animal-test snapshot.json motion-packs-directory\n";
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
        checkDraw(snapshot, native, std::filesystem::u8path(argv[2]));
        std::cout << "Native animal projection: initial plus three advances matched\n";
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
