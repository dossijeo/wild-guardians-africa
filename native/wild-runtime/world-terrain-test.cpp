#include "world-frame.h"
#include "camera-terrain.h"
#include "world-terrain-state.h"
#include <json.hpp>
#include <algorithm>
#include <array>
#include <cmath>
#include <chrono>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>
using Json = nlohmann::json;
void check(bool value, const char *why) {
    if (!value)
        throw std::runtime_error(why);
}
// Published standalone WASM, seed 712, chunk (0,0); fresh bootstrap uses
// the network variant for Manglares. These are isolated fixtures.
struct Reference {
    int props, water;
    std::array<float, 5> heights;
};
const std::array<Reference, 6> expected = {
    {{236, 1422, {3.65053701f, 3.65000010f, 3.65727997f, 4.10340929f, 5.89849329f}},
     {126, 1422, {3.65053701f, 3.65000010f, 3.65727997f, 4.10340929f, 5.89849329f}},
     {256, 15723, {3.31999993f, 3.31999993f, 3.31999993f, 3.31999993f, 3.31999993f}},
     {178, 1422, {3.65053701f, 3.65000010f, 3.65727997f, 4.10340929f, 5.89849329f}},
     {48, 1260, {4.10410357f, 3.10216570f, 3.65913963f, 13.40342140f, 36.42107773f}},
     {11, 0, {8.97432518f, 8.67059708f, 8.01281834f, 5.74506760f, 12.72445393f}}}};
Campaign fresh(int biome) {
    const std::vector<std::string> names = {"sabana",   "gran-rio",   "manglares",
                                            "volcanes", "gran-canon", "desierto"};
    Json state = {
        {"biome", names.at(biome)},
        {"seed", "712"},
        {"initialPreparation", true},
        {"villages", Json::array({{{"id", "village-1"}, {"x", 0}, {"z", 0}, {"buildings", Json::array()}}})},
        {"structures", Json::array()},
        {"suppressed", Json::array()}};
    Campaign game;
    game.biome = biome;
    game.seed = "712";
    game.snapshot = state.dump();
    return game;
}
int main() {
    try {
        for (int biome = 0; biome < 6; biome++) {
            auto game = fresh(biome);
            const auto before = game.snapshot;
            const auto frame = generateWorld(game);
            check(frame.chunks.size() == 25, "Expected 25 chunks");
            {
                // Starting with only the focus resident must not change the
                // picture, nor admit the other 24 tiles into the route graph.
                wild::terrain::World map(wild::terrain::World::Use::Campaign);
                const auto state = Json::parse(before);
                map.open(state);
                const auto live = captureExpansion({map, state.at("villages")});
                using namespace wild::terrain;
                const CameraWindow home{};
                check(home.next(31,0)==home && home.next(33,0)==CameraWindow{1,0} &&
                      CameraWindow{1,0}.next(18,0)==CameraWindow{1,0}, "Camera hysteresis");
                check(CameraWindow::containing(-24.01f,-24)==CameraWindow{-1,0}, "Negative seam");
                CameraRequests requests;
                auto fetch = [&](CameraWindow center, std::shared_ptr<const CameraTerrain> previous) {
                    requests.replace(std::make_shared<CameraTerrain>(center,live,previous));
                    int steps = 0;
                    while (requests.run()) check(++steps<=25,"Unbounded camera work");
                    bool failed = false;
                    auto result = requests.take(failed);
                    check(result && !failed && result->frame.chunks.size()==25 && !result->previous &&
                          result->frame.chunks[12].cx==center.x && result->frame.chunks[12].cz==center.z,
                          "Camera window publication");
                    return result;
                };
                auto first = fetch({1,0},{});
                auto away = fetch({7,-4},first);
                check(!map.covers(336,-192) && std::isfinite(away->frame.heightAt(336,-192)) &&
                      !std::isfinite(away->frame.heightAt(0,0)), "Camera cannot move campaign residency");
                auto again = fetch({1,0},away);
                check(again->frame.bed.pixels==first->frame.bed.pixels, "Visual water round trip");
                for (size_t i=0;i<25;++i) {
                    const auto &a=first->frame.chunks[i], &b=again->frame.chunks[i];
                    check(a.heights==b.heights && a.colors==b.colors && a.mask==b.mask &&
                          a.water==b.water && a.props.size()==b.props.size(), "Visual sector round trip");
                }
                requests.replace(std::make_shared<CameraTerrain>(CameraWindow{8,-4},live,away));
                check(requests.run(),"Expected pending camera work");
                requests.replace();
                bool failed=false;
                check(!requests.run() && !requests.take(failed) && !failed, "Home cancels distant work");
                const auto restored = captureExpansion({map,state.at("villages")});
                check(restored.bed.pixels==live.bed.pixels && map.cx==0 && map.cz==0,
                      "Home terrain changed during visual travel");
                check(live.chunks.size() == frame.chunks.size() && live.bed.pixels == frame.bed.pixels &&
                      live.bed.low == frame.bed.low && live.bed.span == frame.bed.span, "Water changed on refresh");
                for (size_t i = 0; i < frame.chunks.size(); ++i) {
                    const auto &a = live.chunks[i], &b = frame.chunks[i];
                    check(a.cx == b.cx && a.cz == b.cz && a.heights == b.heights && a.colors == b.colors &&
                          a.mask == b.mask && a.water == b.water && a.props.size() == b.props.size(),
                          "Visual query differed from resident tile");
                }
            }
            check(frame.x == 0 && frame.z == 0 && game.snapshot == before,
                  "Pre-bootstrap snapshot changed or focus invented");
            const auto it = std::find_if(frame.chunks.begin(), frame.chunks.end(),
                                         [](const WorldChunk &c) { return c.cx == 0 && c.cz == 0; });
            check(it != frame.chunks.end(), "Missing focus chunk");
            check(it->heights.size() == 2401 && it->colors.size() == 7203 && it->mask.size() == 4900,
                  "Invalid buffer lengths");
            check(it->props.size() == size_t(expected[biome].props) &&
                      it->water.size() == size_t(expected[biome].water),
                  "WASM prop/water counts differ");
            const auto &bed = frame.bed;
            bool wet = false;
            for (const auto &chunk : frame.chunks) {
                if (chunk.water.empty())
                    continue;
                wet = true;
                check(bed.size == 481 && bed.pixels.size() == 481 * 481 * 4, "Missing water bed");
                // Endpoints and the center must align with the absolute terrain lattice.
                for (int iz : {0, 24, 48})
                    for (int ix : {0, 24, 48}) {
                        int x = chunk.cx * 48 - 24 + ix, z = chunk.cz * 48 - 24 + iz;
                        size_t pixel = size_t((2 * z + 240) * bed.size + 2 * x + 240) * 4;
                        check(bed.pixels.at(pixel + 3) == 255, "Water bed hole at chunk edge");
                        float height =
                            bed.low + (256 * bed.pixels[pixel] + bed.pixels[pixel + 1]) * bed.span / 65535.f;
                        if (biome == 2)
                            check(height <= 3.341f, "Wetland bed above surface");
                        else
                            check(std::abs(height - chunk.heights.at(iz * 49 + ix)) <
                                      bed.span / 65535.f + .001f,
                                  "Bed diverged from terrain");
                    }
            }
            check(wet == !bed.pixels.empty(), "Unexpected water texture");
            const std::array<int, 5> sample = {0, 25, 1200, 2375, 2400};
            for (size_t i = 0; i < sample.size(); i++)
                check(std::abs(it->heights.at(sample[i]) - expected[biome].heights[i]) < .0002f,
                      "WASM height differs");
            check(std::abs(frame.heightAt(0, 0) - it->heights[24 * 49 + 24]) < 1e-5f,
                  "Grid interpolation differs");
            check(std::abs(frame.heightAt(.25f, .25f) -
                           (it->heights[24 * 49 + 24] +
                            .25f * (it->heights[24 * 49 + 25] - it->heights[24 * 49 + 24]) +
                            .25f * (it->heights[25 * 49 + 24] - it->heights[24 * 49 + 24]))) < 1e-5f,
                  "Triangle interpolation differs");
            check(std::isnan(frame.heightAt(10000, 10000)), "Outside frame must be unknown");
            std::cout << "PASS biome " << biome << " original seed 712 against WASM\n";
        }
        Profile profile{
            std::filesystem::temp_directory_path() /
            ("wild-spatial-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()))};
        check(std::filesystem::create_directory(profile.root), "Expected an isolated profile");
        struct Cleanup {
            std::filesystem::path path;
            ~Cleanup() {
                std::error_code ec;
                std::filesystem::remove_all(path, ec);
            }
        } cleanup{profile.root};
        for (int biome = 0; biome < 6; biome++)
            for (int culture = 0; culture < 5; culture++) {
                auto draft = profile.prepareStart(biome, culture, true);
                const auto &game = draft->preview();
                const auto state = Json::parse(game.snapshot);
                const auto &village = state.at("villages").at(0);
                check(game.biome == biome && game.culture == culture && game.day == 1 &&
                          state.at("elapsed") == 0,
                      "Invalid site identity");
                check(!village.at("buildings").empty() && village.at("entry").is_object(),
                      "Missing initial site");
                const auto before = game.snapshot;
                auto frame = generateWorld(game);
                populateWorld(frame, game);
                check(frame.x == village.at("x").get<float>() && frame.z == village.at("z").get<float>(),
                      "Expected village focus");
                check(frame.items.size() == village.at("buildings").size() && frame.chunks.size() == 25,
                      "Missing objects");
                const bool hasAmbientWater = biome == 1 || biome == 2 || biome == 4;
                check((frame.shore.at(frame.x, frame.z) >= 0) == hasAmbientWater, "Listener sample");
                check(frame.shore.at(frame.x + 500, frame.z) < 0, "Outside listener samples");
                if (hasAmbientWater) {
                    const auto &grid = frame.shore.distances;
                    check(grid.size() == 3600 && *std::min_element(grid.begin(), grid.end()) == 0 &&
                          *std::max_element(grid.begin(), grid.end()) > 0, "Missing shore gradient");
                }
                check(game.snapshot == before, "Exploring changed game");
                if (culture == 0) {
                    const auto saved = draft->finish();
                    check(profile.load(saved.id).snapshot == before, "Round trip changed saved bytes");
                }
            }
        bool damaged = false;
        check(profile.list(damaged).size() == 6 && !damaged, "Cancelled draft published");
        std::cout << "PASS 30 village layouts, focus and read-only load\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << "\n";
        return 1;
    }
}
