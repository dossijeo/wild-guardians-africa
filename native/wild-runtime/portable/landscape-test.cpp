#include <json.hpp>
#include "../live-pipe.h"
#include <chrono>
#include <fstream>
#include <iostream>
#include <thread>
#include <tuple>

namespace {
using Json = nlohmann::json;

void check(bool pass, const char *why) {
    if (!pass) throw std::runtime_error(why);
}

void compare(const WorldFrame &live, const WorldFrame &loaded) {
    check(live.chunks.size() == 25 && loaded.chunks.size() == live.chunks.size(), "Missing landscape");
    check(live.seed == loaded.seed && live.biome == loaded.biome, "Wrong region");
    check(live.bed.size == loaded.bed.size && live.bed.low == loaded.bed.low &&
          live.bed.span == loaded.bed.span && live.bed.pixels == loaded.bed.pixels, "Water bed changed");
    check(live.shore.distances == loaded.shore.distances, "Shore distances changed");
    auto prop = [](const WorldProp &p) {
        return std::tie(p.slot, p.x, p.y, p.z, p.scale, p.yaw, p.radius);
    };
    for (size_t i = 0; i < live.chunks.size(); ++i) {
        const auto &a = live.chunks[i], &b = loaded.chunks[i];
        check(a.cx == b.cx && a.cz == b.cz && a.heights == b.heights && a.colors == b.colors &&
              a.mask == b.mask && a.water == b.water, "Sector changed");
        check(a.props.size() == b.props.size(), "Vegetation count changed");
        for (size_t j = 0; j < a.props.size(); ++j)
            check(prop(a.props[j]) == prop(b.props[j]), "Vegetation changed");
    }
}

void exercise(LivePipe &pipe, const Json &sample) {
    const auto &before = sample.at("snapshot");
    pipe.openAt("engine");
    std::shared_ptr<const WorldFrame> terrain;
    auto send = [&](const Json &input) {
        std::string bytes;
        pipe.send(input.dump());
        auto until = std::chrono::steady_clock::now() + std::chrono::seconds(30);
        while (!pipe.poll(bytes)) {
            check(std::chrono::steady_clock::now() < until, "Worker timeout");
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
        auto reply = Json::parse(bytes);
        check(!reply.contains("error"), "Command failed");
        auto body = pipe.captureFrame(reply);
        terrain = body ? body->terrain : nullptr;
        return reply;
    };
    send({{"action","start"},{"snapshot",before.dump()}});
    check(!terrain, "Stale publication in new session");
    Json request = {{"action","previewVillage"},{"culture",before.at("culture")},
                    {"x",sample.at("x")},{"z",sample.at("z")}};
    const auto quote = send(request).at("expansion");
    check(!terrain && quote == sample.at("plan") && quote.at("valid") == true, "Preview differs");
    request["action"] = "foundVillage";
    const auto purchase = send(request).at("expansion");
    check(terrain && purchase.at("site") == quote.at("site"), "Missing live change");
    auto committed = terrain;
    check(send(request).at("note") == "rejected" && terrain == committed, "Replay changed terrain");
    Campaign reopened;
    reopened.snapshot = send({{"action","save"}}).at("save").get<std::string>();
    check(terrain == committed, "Coalesced publication lost terrain");
    pipe.close();
    reopened.seed = before.at("seed");
    reopened.biome = committed->biome;
    compare(*committed, generateWorld(reopened));
    std::cout << before.at("biome") << " 25 sectors match on reload\n";
}
} // namespace

int main(int argc, char **argv) try {
    check(argc == 2, "Expected expansion-terrain.json from the campaign controls");
    std::ifstream input(argv[1]);
    const auto samples = Json::parse(input);
    check(samples.is_array() && !samples.empty(), "No campaign controls");
    LivePipe pipe;
    for (const auto &sample : samples) exercise(pipe, sample);
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
