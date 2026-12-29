// Exercise the same native campaign presenter as Android and SDL.
#define WILD_CPP_HOST 1
#include "animal-draw.h"
#include <cstring>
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
        actors.front().x=23.75f; // adjacent terrain tile during the fall
        actors.front().z=-24.25f;
        hit={1,{20.24,{23.75,1.,-24.25},{1.,0.,0.},0.,1.},20.,.7,true};
        for (const char *name:{"lion","warthog","hyena","rhino","buffalo"}) {
            actors.front().model=name;
            while (!bank.request(name)) {
                bank.poll();
                check(!bank.failed() && std::chrono::steady_clock::now()<until,"missing species");
                std::this_thread::sleep_for(std::chrono::milliseconds(2));
            }
            check(bool(bank.impact(name)),"missing impact assets");
            auto render=[&](double at) {
                check(draw.prepare(bank,frame,actors,{hit},at) && draw.batch() && draw.rows() &&
                      draw.rows()->valid(actors),"lost articulated actor");
                const auto *joints=draw.batch()->data();
                return std::vector<JointMatrix>(joints,joints+draw.batch()->used());
            };
            const auto still=render(20.1);
            auto same=[&](const auto &a,const auto &b) {
                return !a.empty() && a.size()==b.size() &&
                       !std::memcmp(a.data(),b.data(),a.size()*sizeof(JointMatrix));
            };
            check(same(still,render(20.239999)),"premature fall");
            const auto fallen=render(22.24);
            actors.front().x-=.125f;
            const auto interpolated=render(22.24);
            check(fallen.size()==interpolated.size(),"interpolated row missing");
            for (std::size_t i=0;i<fallen.size();++i)
                check(std::abs(interpolated[i].v[12]-fallen[i].v[12]-.125f)<1e-5f,
                      "interpolation displaced the physical pose");
            actors.front().x+=.125f;
            const auto rise=render(24.74);
            check(!same(still,fallen) && !same(fallen,rise) && !same(still,rise),"missing fall or rise");
            draw.clear();
            check(same(rise,render(24.74)),"reopening changed rise");
            hit.knockdown=false;
            check(same(still,render(26.79)),"standing pose not restored");
            hit.knockdown=true;
            draw.clear();
        }
        bank.close();
        std::cout << "animal draw frame route OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
