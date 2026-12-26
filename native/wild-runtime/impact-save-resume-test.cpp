#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "animation/motion-file.h"
#include "motion/confirmed-pose-adapter.h"
#include "motion/impact-tracker.h"
#include <json.hpp>
#include <fstream>
#include <filesystem>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
using Json = nlohmann::json;
static void check(bool ok, const char *message) {
    if (!ok)
        throw std::runtime_error(message);
}
static Json request(LivePipe &pipe, const Json &value, size_t *bytes = nullptr) {
    pipe.send(value.dump());
    const auto deadline = SDL_GetTicks() + 45000;
    std::string text;
    while (!pipe.poll(text)) {
        if (SDL_GetTicks() >= deadline)
            throw std::runtime_error("LivePipe timeout");
        SDL_Delay(1);
    }
    if (bytes)
        *bytes = text.size();
    auto response = Json::parse(text);
    if (response.contains("error"))
        throw std::runtime_error(response.at("error").dump());
    return response;
}
// Three independent campaign processes receive identical inputs without a renderer.
// Compare the production reply, confirmed transforms and contact metadata alone.
class LocalControl {
    LivePipe local, metadata;
    wild::motion::ImpactTracker observed;
    size_t entries = 0, releases = 0, samples = 0, referenceBytes = 0, metadataBytes = 0;
    std::filesystem::path packs;
    std::unique_ptr<wild::animation::MotionAsset> asset;
    std::unique_ptr<wild::motion::ConfirmedPoseAdapter> adapter;
    std::unique_ptr<wild::motion::PaletteBatch> batch;
    std::vector<wild::motion::ConfirmedBoneView> bones;
    size_t frames = 0, localBytes = 0, legacyBytes = 0;
    double maxError = 0;
    static wild::motion::Transform transform(const Json &v) {
        check(v.is_array() && v.size() == 10, "TRS length");
        return {v.get<std::array<double, 10>>()};
    }
    void compare(const Json &ref, const Json &raw) {
        using namespace wild::motion;
        check(ref.at("elapsed") == raw.at("elapsed") && ref.at("actors") == raw.at("actors") &&
                  ref.at("impactOwners").at("rows") == raw.at("impactOwners").at("rows"),
              "Pose transport changed simulation or actor selection");
        const auto &poses = raw.at("localPhysics"), &palettes = ref.at("palettes");
        check(poses.is_array() && poses.size() == palettes.size() && raw.at("palettes").empty() &&
                  !ref.contains("localPhysics"),
              "Missing or duplicate physical pose source");
        if (poses.empty())
            return;
        const auto &p = poses.at(0), &r = palettes.at(0);
        check(poses.size() == 1 && p.at("actorId") == "animal-2599" && r.at(0) == p.at("actorId"),
              "Unexpected impact actor");
        if (!asset) {
            for (const auto &a : ref.at("actors")) {
                if (!a.is_array() || a.at(0) != p.at("actorId"))
                    continue;
                const auto model = a.at(1).get<std::string>();
                check(model == "warthog" || model == "lion" || model == "hyena" || model == "buffalo" ||
                          model == "rhino",
                      "Unknown species");
                asset = std::make_unique<wild::animation::MotionAsset>(
                    wild::animation::loadMotionFile(packs / (model + ".wgm2")));
                check(asset->species == model, "Rig species mismatch");
                adapter = std::make_unique<ConfirmedPoseAdapter>(*asset);
                batch = std::make_unique<PaletteBatch>(1, asset->rig.jointCount(), asset->rig.nodeCount());
                break;
            }
        }
        check(bool(adapter), "Missing actor for confirmed pose");
        bones.clear();
        for (const auto &b : p.at("bones"))
            bones.push_back({b.at("name").get_ref<const std::string &>(), transform(b.at("transform"))});
        const ConfirmedPoseView pose{p.at("active").get<bool>(), 2599,         transform(p.at("root")),
                                     transform(p.at("model")),   bones.data(), bones.size()};
        batch->reset();
        if (!frames) {
            auto bad = pose;
            bad.count = 0;
            check(adapter->append(bad, *batch) == ConfirmedPaletteResult::invalid && !batch->size(),
                  "Partial skeleton accepted");
        }
        check(adapter->append(pose, *batch) == ConfirmedPaletteResult::appended, "Local pose rejected");
        for (int i = 0; i < 3; i++)
            check(batch->origin(0)[i] == r.at(i + 1).get<double>(), "Wrong instance origin");
        check(batch->used() * 16 == r.at(4).size(), "Wrong joint count");
        for (size_t i = 0; i < r.at(4).size(); i++) {
            const double error =
                std::abs(double(batch->data()[i / 16].v[i % 16]) - r.at(4).at(i).get<double>());
            check(error < 2e-5, "Confirmed palette mismatch");
            maxError = std::max(maxError, error);
        }
        ++frames;
        localBytes += poses.dump().size();
        legacyBytes += palettes.dump().size();
    }

  public:
    explicit LocalControl(std::filesystem::path directory) : packs(std::move(directory)) {
        local.open();
        metadata.open();
    }
    Json paired(LivePipe &reference, const Json &command) {
        using wild::motion::OwnerEvent;
        size_t fullBytes = 0, compactBytes = 0;
        auto result = request(reference, command, &fullBytes);
        auto ownerRequest = command;
        if (command.at("action") == "start")
            ownerRequest["impactMetadataOnly"] = 1;
        const auto info = request(metadata, ownerRequest, &compactBytes);
        check(info.at("palettes") == Json::array() && !info.contains("localPhysics") &&
                  !info.contains("physicsPose") && !info.contains("physicsPoses"),
              "Pose data escaped metadata mode");
        for (auto key : {"elapsed", "day", "money", "actors", "pauses", "result", "note"})
            check(result.at(key) == info.at(key), "Divergent metadata response");
        for (auto key : {"seq", "rows"})
            check(result.at("impactOwners").at(key) == info.at("impactOwners").at(key),
                  "Missing or stale physical ownership");
        check(result.contains("save") == info.contains("save"), "Save policy changed");
        const auto event = observed.observe(info, 2599);
        check(event != OwnerEvent::invalid && event != OwnerEvent::unmatched,
              "Tracker cannot follow the metadata stream");
        entries += event == OwnerEvent::entered;
        releases += event == OwnerEvent::released;
        if (!result.at("palettes").empty()) {
            referenceBytes += fullBytes;
            metadataBytes += compactBytes;
            ++samples;
        }
        auto alternate = command;
        if (command.at("action") == "start")
            alternate["localPhysics"] = 1;
        compare(result, request(local, alternate));
        return result;
    }
    void finish() {
        local.close();
        metadata.close();
        check(entries == 1 && releases == 1 && samples == frames && metadataBytes < referenceBytes,
              "Expected one complete impact with smaller replies");
        std::cout << "IMPACT_METADATA frames=" << samples << " referenceBytes=" << referenceBytes
                  << " metadataBytes=" << metadataBytes << " entries=" << entries << " releases=" << releases
                  << '\n';
        check(frames > 2, "No pose sequence");
        std::cout << "LOCAL_TRS frames=" << frames << " maxError=" << maxError << " localBytes=" << localBytes
                  << " legacyBytes=" << legacyBytes << '\n';
    }
};
int main(int argc, char **argv) {
    try {
        check(argc == 3, "usage: test <real raid snapshot.json> <packs>");
        SDL_SetMainReady();
        check(SDL_Init(0), "SDL init failed");
        std::ifstream input(std::filesystem::u8path(argv[1]), std::ios::binary);
        check(bool(input), "fixture unavailable");
        const std::string snapshot((std::istreambuf_iterator<char>(input)), {});
        LivePipe original;
        original.open();
        LocalControl control(std::filesystem::u8path(argv[2]));
        const Json start = {
            {"action", "start"}, {"snapshot", snapshot}, {"nativeAnimals", 1}, {"traceImpact", 1}};
        Json view = control.paired(original, start);
        std::string target;
        for (const auto &animal : view.at("defense").at("beasts"))
            if (animal.at(0) == "animal-2599" && animal.at(3) > 0 && animal.at(4) == true)
                target = animal.at(0).get<std::string>();
        check(!target.empty(), "expected eligible animal-2599 absent");
        wild::motion::ImpactTracker prior;
        check(prior.observe(view, 2599) == wild::motion::OwnerEvent::waiting, "initial tracking failed");
        view = control.paired(original, {{"action", "attack"}, {"targetId", target}});
        auto state = prior.observe(view, 2599);
        check(state == wild::motion::OwnerEvent::waiting, "unexpected owner at attack");
        bool entered = false;
        for (int i = 1; i <= 80 && !entered; ++i) {
            view = control.paired(original, {{"action", "advance"}, {"seconds", .05}, {"requestId", i}});
            state = prior.observe(view, 2599);
            check(state != wild::motion::OwnerEvent::invalid && state != wild::motion::OwnerEvent::unmatched,
                  "original owner observation rejected");
            entered = state == wild::motion::OwnerEvent::entered;
        }
        check(entered, "real collision did not reach physical ownership");
        const auto denied = control.paired(original, {{"action", "save"}});
        check(!denied.contains("save") && denied.at("note") == "save-unavailable" &&
                  denied.at("elapsed") == view.at("elapsed") && denied.at("palettes") == view.at("palettes"),
              "in-flight save was not safely declined");
        check(prior.observe(denied, 2599) == wild::motion::OwnerEvent::active, "save disturbed impact owner");
        bool released = false;
        for (int i = 0; i < 80; i++) {
            view =
                control.paired(original, {{"action", "advance"}, {"seconds", .25}, {"requestId", 100 + i}});
            const auto event = prior.observe(view, 2599);
            check(event != wild::motion::OwnerEvent::invalid && event != wild::motion::OwnerEvent::unmatched,
                  "impact lost on save rejection");
            released |= event == wild::motion::OwnerEvent::released;
            if (released && view.at("palettes").empty())
                break;
        }
        check(released && view.at("palettes").empty(), "impact failed to release");
        const Json before = view;
        const Json saved = control.paired(original, {{"action", "save"}});
        check(saved.contains("save") && saved.at("save").is_string(), "checkpoint save unavailable");
        const std::string checkpoint = saved.at("save").get<std::string>();
        const Json savedState = Json::parse(checkpoint);
        check(savedState.contains("workerNativeAuthorityCheckpoint"), "native checkpoint absent");
        check(saved.at("elapsed") == before.at("elapsed"), "save advanced the simulation");
        control.finish();
        LivePipe reopened;
        reopened.open();
        const Json first = request(
            reopened,
            {{"action", "start"}, {"snapshot", checkpoint}, {"nativeAnimals", 1}, {"traceImpact", 1}});
        check(first.at("day") == saved.at("day") && first.at("elapsed") == saved.at("elapsed") &&
                  first.at("money") == saved.at("money"),
              "campaign state differs on reopen");
        std::cout << "before=" << before.at("impactOwners").dump()
                  << "\nsave=" << saved.at("impactOwners").dump()
                  << "\nfirst=" << first.at("impactOwners").dump()
                  << "\nfirstActors=" << first.at("actors").size()
                  << "\nfirstPalettes=" << first.at("palettes").size() << '\n';
        check(first.at("impactOwners").at("session") != before.at("impactOwners").at("session"),
              "reopen reused diagnostic session");
        wild::motion::ImpactTracker fresh;
        auto firstEvent = fresh.observe(first, 2599);
        check(firstEvent == wild::motion::OwnerEvent::waiting && first.at("palettes").empty(),
              "fresh tracker invented an impact source");
        std::cout << "freshTrackerEvent=" << int(firstEvent) << '\n';
        Json next = request(reopened, {{"action", "advance"}, {"seconds", .05}, {"requestId", 1}});
        check(next.at("elapsed").get<double>() > first.at("elapsed").get<double>(), "clock regressed");
        const auto nextEvent = fresh.observe(next, 2599);
        check(nextEvent == wild::motion::OwnerEvent::waiting && next.at("palettes").empty(),
              "invalid subsequent owner observation");
        std::cout << "next=" << next.at("impactOwners").dump() << " nextTrackerEvent=" << int(nextEvent)
                  << "\nPASS checkpoint campaign and diagnostic reentry\n";
        original.close();
        reopened.close();
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
