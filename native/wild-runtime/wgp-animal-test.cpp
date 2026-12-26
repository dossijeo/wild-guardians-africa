#include "animal-draw.h"
#include "campaign-exit-queue.h"
#include "campaign-physics/palette-view.h"
#include <chrono>
#include <cmath>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <thread>
#include <vector>
using namespace wild::motion;
using wild::campaign::ExitView;
using Json = nlohmann::json;
float WorldFrame::heightAt(float, float) const { return 0.f; }
static void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
int main(int argc, char **argv) {
    try {
        check(argc == 2, "packs arg");
        AnimalBank bank;
        bank.open(std::filesystem::absolute(std::filesystem::u8path(argv[1])));
        for (const char *species : {"lion", "warthog", "rhino", "hyena", "buffalo"}) {
            auto limit = std::chrono::steady_clock::now() + std::chrono::seconds(10);
            while (!bank.request(species)) {
                bank.poll();
                check(!bank.failed() && std::chrono::steady_clock::now() < limit, "bank load");
                std::this_thread::sleep_for(std::chrono::milliseconds(2));
            }
            auto asset = bank.share(species);
            check(bool(asset), "asset missing");
            WorldFrame frame;
            WorldActor actor;
            actor.id = "animal-1";
            actor.model = species;
            actor.clip = "walk";
            actor.sampleId = 1;
            actor.x = 3;
            actor.z = 4;
            actor.time = .25f;
            std::vector<WorldActor> actors{actor};
            AnimalDraw draw;
            check(draw.prepare(bank, frame, actors, {}, 1.), "ordinary sample");
            const auto *batch = draw.batch();
            check(batch && batch->size() == 1, "ordinary palette");
            const auto count = batch->count(0);
            const auto origin = batch->origin(0);
            check(count > 0 && count <= 80, "joint count");
            std::vector<std::uint8_t> bytes(24 + 64 * count);
            std::memcpy(bytes.data(), origin.data(), 24);
            std::memcpy(bytes.data() + 24, batch->data() + batch->offset(0), 64 * count);
            Json reply = {{"actors", Json::array({Json::array({"animal-1", species})})},
                          {"impactOwners",
                           {{"rows", Json::array({{{"id", "animal-1"},
                                                   {"species", species},
                                                   {"palette", false},
                                                   {"joints", count}}})}}}};
            std::vector<wild::campaign::PaletteView> decoded;
            check(wild::campaign::decodePalettes(reply, bytes, bytes.size(), decoded) && decoded.size() == 1,
                  "WGP decode");
            check(decoded[0].origin[0] == origin[0] && decoded[0].origin[2] == origin[2], "WGP origin");
            for (std::size_t n = 0; n < count; n++)
                for (int k = 0; k < 16; k++)
                    check(decoded[0].bones[n * 16 + k] == batch->data()[batch->offset(0) + n].v[k],
                          "WGP matrix mismatch");
            ExitView exit;
            exit.id = actor.id;
            exit.species = species;
            exit.at = 2.;
            exit.transforms.resize(asset->asset.rest.size() + 2);
            for (std::size_t i = 0; i < asset->asset.rest.size(); i++)
                exit.transforms[i + 2] = asset->asset.rest[i];
            CampaignExitQueue q;
            check(q.offer(exit), "offer");
            bool ready = false;
            auto share = [&](const std::string &) {
                return ready ? asset : std::shared_ptr<const AnimalMotion>{};
            };
            auto start = [&](auto id, auto a, const PoseView &pose, double t) {
                return draw.exits.start(id, std::move(a), pose, t);
            };
            check(q.process(actors, {}, 2.05, share, start) == 0 && q.size() == 1, "late bank retention");
            check(q.offer(exit) && q.size() == 1, "dedup");
            ready = true;
            check(q.process(actors, {}, 2.10, share, start) == 0 && q.size() == 0, "start after residency");
            check(draw.prepare(bank, frame, actors, {}, 2.1) && draw.exits.draws > 0, "exit render row");
            ActorPalette pending{1, {0, 0, 0}, nullptr, 0};
            check(draw.prepare(bank, frame, actors, {}, 2.15, &pending, 1) && draw.exits.cancelled > 0,
                  "new physical owner");
            check(q.offer(exit), "offer for hit");
            LiveHit hit{1, {2.2, {0, 0, 0}, {1, 0, 0}, 0, 1}, 2.2, .7};
            check(q.process(actors, {hit}, 2.2, share, start) == 0 && !q.size(), "new hit discard");
            check(q.offer(exit), "offer for disappearance");
            check(q.process({}, {}, 2.2, share, start) == 0 && !q.size(), "absent discard");
            check(q.offer(exit), "offer for expiry");
            check(q.process(actors, {}, 2.31, share, start) == 0 && !q.size(), "expiry discard");
            check(q.offer(exit), "offer for session");
            q.clear();
            draw.clear();
            check(!q.size(), "session clear");
            std::cout << species << " WGP/exit queue OK\n";
        }
        bank.close();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
