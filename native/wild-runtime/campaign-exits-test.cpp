#include "campaign-exits.h"
#include <cmath>
#include <filesystem>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
using namespace wild::motion;
static void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
int main(int argc, char **argv) {
    try {
        check(argc == 2, "packs arg");
        auto dir = std::filesystem::u8path(argv[1]);
        for (const char *species : {"lion", "warthog", "rhino", "hyena", "buffalo"}) {
            auto asset = std::make_shared<const AnimalMotion>(dir, species);
            PoseView source{};
            source.bones = asset->asset.rest.data();
            source.count = asset->asset.rest.size();
            PoseView target = source;
            target.root.v[0] = 1.;
            CampaignExits exits;
            check(exits.start(1, asset, source, 10.), "start");
            exits.beginFrame();
            auto first = exits.sample(1, target, 9.9);
            check(first.data && first.id == 1 && first.count == asset->asset.rig.jointCount(), "first/clamp");
            for (std::size_t n = 0; n < first.count; n++)
                for (float v : first.data[n].v)
                    check(std::isfinite(v), "finite");
            exits.endFrame();
            exits.beginFrame();
            check(exits.sample(1, target, 10.15).data, "mid");
            check(exits.sample(1, target, 10.15).data, "same time");
            exits.endFrame();
            exits.onHit(1, 9.99);
            exits.beginFrame();
            check(exits.sample(1, target, 10.2).data, "old hit");
            exits.endFrame();
            exits.onHit(1, 10.2);
            check(!exits.sample(1, target, 10.2).data && exits.cancelled == 1, "new hit cancel");
            check(exits.start(1, asset, source, 11.), "restart");
            exits.beginFrame();
            exits.endFrame();
            check(!exits.sample(1, target, 11.).data && exits.cancelled == 2, "missing view");
            check(exits.start(1, asset, source, 12.), "new session start");
            exits.clear();
            check(!exits.sample(1, target, 12.).data && exits.cancelled == 3, "session clear");
            check(exits.start(1, asset, source, 13.), "complete start");
            exits.beginFrame();
            check(exits.sample(1, target, 13.).data, "complete initial");
            exits.endFrame();
            exits.beginFrame();
            check(!exits.sample(1, target, 13.31).data && exits.ends == 1, "complete ordinary");
            exits.endFrame();
            std::cout << species << " exit lifecycle OK\n";
        }
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
