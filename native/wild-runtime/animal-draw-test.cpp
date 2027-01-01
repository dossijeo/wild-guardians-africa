// Exercise the same native campaign presenter as Android and SDL.
#define WILD_CPP_HOST 1
#include "animal-presentation.h"
#include "actor-composition.h"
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
            const auto shift=draw.batch()->contact(0);
            auto copy=actors.front();
            check(draw.rows()->apply(0,copy),"missing live row");
            struct Sloped {
                float height(float x,float z,float) const {return .1f*x-.06f*z;}
            } surface;
            wild::render::WorldInstance before{},after{};
            check(wild::render::actorContact(copy,surface,before) &&
                  wild::render::actorContact(copy,surface,after,draw.batch()),"shadow missing");
            check(before.x==copy.x && before.z==copy.z &&
                  after.x==copy.x+shift[0] && after.z==copy.z+shift[1] &&
                  std::abs(after.y-surface.height(after.x,after.z,0)-.025f)<1e-5f,"contact offset");

            check(std::hypot(shift[0],shift[1])>.1f,"contact stayed at the reservation");
            actors.front().x-=.125f;
            const auto interpolated=render(22.24);
            check(std::abs(draw.batch()->contact(0)[0]-shift[0]-.125f)<1e-5f,
                  "interpolation displaced the contact");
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
            check(draw.batch()->contact(0)==std::array<float,2>{},"contact outlived fall");
            hit.knockdown=true;
            draw.clear();
            // The session keeps magicImpact after removing the stun.
            // GuardianFall returns to Walking 0, not to the running pose.
            auto links=std::make_unique<wild::acting::BeastLinks>();
            auto interrupted=std::make_unique<wild::acting::BeastLinks>();
            auto &a=actors.front();
            a.clip="run";
            a.time=.06f;
            auto sample=[&](double now) {
                return wild::render::sampleAnimals(draw,*links,bank,frame,actors,{hit},now,true);
            };
            const double release=hit.hit.at+knockdown::seconds;
            const auto up=sample(release-.005);
            check(up.complete && up.source && up.display==up.source,"fall replaced before release");
            auto observe=[&](const PaletteBatch *src,const LiveHit &event,double at) {
                return interrupted->present(bank,frame,actors,src,{event},nullptr,0,at,true);
            };
            check(observe(up.source,hit,release-.005)==up.source,"early release");
            std::vector<JointMatrix> prior(up.source->data(),up.source->data()+up.source->used());
            hit.knockdown=false;
            a.time=.072f;
            a.yaw=3.068f;
            a.z-=.046f;
            const auto step=sample(release+.012);
            check(step.complete && step.source && step.display!=step.source &&
                  step.display->used()==prior.size(),"missing fall to retreat");
            for (size_t j=0;j<prior.size();++j)
                for (int k=0;k<12;k++)
                    check(std::abs(prior[j].v[k]-step.display->data()[j].v[k])<.08f,"fall to retreat snapped");
            check(observe(step.source,hit,release+.012)!=step.source,"missing interruption setup");
            auto fresh=hit;
            fresh.key=release+.013;
            fresh.hit.at=release+.253;
            fresh.knockdown=true;
            check(observe(step.source,fresh,release+.013)==step.source,"new hit lost priority");
            check(observe(step.source,hit,release+.014)==step.source,"interrupted link revived");
            std::memcpy(prior.data(),step.display->data(),prior.size()*sizeof(JointMatrix));
            const auto paused=sample(release+.012);
            check(paused.complete && !std::memcmp(prior.data(),paused.display->data(),prior.size()*sizeof(JointMatrix)),
                  "retreat advanced on pause");
            for (int i=1;i<=12;++i) {
                a.time+=.017f;
                const auto moving=sample(release+.012+.017*i);
                check(moving.complete && moving.source && (i<12 || moving.display==moving.source),
                      "recovery link lingered");
            }
            links->clear();
            const auto reopened=sample(release+.23);
            check(reopened.complete && reopened.display==reopened.source,"stale hit replayed on restore");
            a.z+=.046f;
            a.clip="walk";
            a.time=0;
            a.yaw=0;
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
