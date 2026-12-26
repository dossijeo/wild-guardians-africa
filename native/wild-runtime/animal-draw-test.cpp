#include "animal-draw.h"
#include <chrono>
#include <cmath>
#include <filesystem>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <thread>
#include <vector>
using namespace wild::motion;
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
        auto until = std::chrono::steady_clock::now() + std::chrono::seconds(10);
        while (!bank.request("lion")) {
            bank.poll();
            check(!bank.failed() && std::chrono::steady_clock::now() < until, "bank load");
            std::this_thread::sleep_for(std::chrono::milliseconds(2));
        }
        auto asset = bank.share("lion");
        check(bool(asset), "shared asset");
        WorldFrame frame;
        WorldActor actor;
        actor.id = "animal-1";
        actor.model = "lion";
        actor.clip = "walk";
        actor.sampleId = 1;
        std::vector<WorldActor> actors{actor};
        AnimalDraw draw;
        PoseView source{};
        source.bones = asset->asset.rest.data();
        source.count = asset->asset.rest.size();
        check(draw.exits.start(1, asset, source, 10.), "exit start");
        check(draw.prepare(bank, frame, actors, {}, 10.), "exit draw");
        check(draw.batch() && draw.rows() && draw.exits.draws == 1, "mixed row");
        check(draw.prepare(bank, frame, actors, {}, 10.1), "repeat exit draw");
        check(draw.exits.draws == 2, "mixed repeat");
        ActorPalette pending{1, {0, 0, 0}, nullptr, 0};
        check(draw.prepare(bank, frame, actors, {}, 10.15, &pending, 1), "physical pending");
        check(!draw.batch() && !draw.rows() && draw.exits.cancelled == 1, "physical owns transition");
        JointMatrix matrix{};
        matrix.v[0] = matrix.v[5] = matrix.v[10] = matrix.v[15] = 1;
        ActorPalette body{1, {0, 0, 0}, &matrix, 1};
        check(draw.prepare(bank, frame, actors, {}, 10.2, &body, 1), "physical draw");
        check(draw.batch() && draw.batch()->size() == 1 && draw.rows()->valid(actors), "physical row");
        auto bad = body;
        bad.origin[0] = 1;
        check(!draw.prepare(bank, frame, actors, {}, 10.2, &bad, 1) && !draw.batch(), "mismatch reject");
        check(draw.exits.start(1, asset, source, 11.), "second hit start");
        LiveHit hit{1, {11., {0., 0., 0.}, {1., 0., 0.}, 0., 1.}, 11., .7};
        check(draw.prepare(bank, frame, actors, {hit}, 11.01), "second hit draw");
        check(draw.exits.cancelled == 2 && !draw.exits.sample(1, source, 11.01).data,
              "second hit cancels exit");
        check(draw.exits.start(1, asset, source, 12.), "session start");
        draw.clear();
        check(!draw.exits.sample(1, source, 12.).data, "session clear");
        bank.close();
        std::cout << "animal draw frame route OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
