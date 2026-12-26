#include "native-solver.h"
#include <json.hpp>
#include <array>
#include <cmath>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <stdexcept>
#include <string>
#include <unordered_map>
using Json = nlohmann::json;
using Solver = wild::campaign::NativeSolver;
struct Actor {
    Solver::Handle handle;
    std::string species;
};
static void require(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
static double number(const Json &v) {
    require(v.is_number(), "expected number");
    const auto n = v.get<double>();
    require(std::isfinite(n), "nonfinite number");
    return n;
}
static std::int64_t integer(const Json &v) {
    require(v.is_number_integer(), "expected integer");
    return v.get<std::int64_t>();
}
int main(int argc, char **argv) {
    std::size_t event = 0;
    try {
        require(argc == 3, "usage: solver-replay <motion-packs> <events.json>");
        std::ifstream in(argv[2], std::ios::binary | std::ios::ate);
        require(bool(in), "cannot read events");
        require(in.tellg() > 0 && in.tellg() <= 33 * 1024 * 1024, "invalid recording size");
        in.seekg(0);
        Json doc = Json::parse(in);
        require(doc.is_object() && doc.value("version", 0) == 1 && doc.contains("events") &&
                    doc["events"].is_array(),
                "invalid event document");
        Solver solver(argv[1]);
        std::unordered_map<std::int64_t, Actor> actors;
        std::size_t groups = 0, comparisons = 0, different = 0, firstEvent = 0;
        double maxError = 0;
        struct Difference {
            std::size_t event;
            std::int64_t id;
            int axis;
            double delta;
        };
        std::array<Difference, 8> samples{};
        std::size_t sampleCount = 0;
        auto lookup = [&](const Json &value) -> Actor & {
            const auto id = integer(value);
            require(id > 0, "invalid logical id");
            auto it = actors.find(id);
            require(it != actors.end(), "unknown or released logical id");
            return it->second;
        };
        for (const auto &e : doc["events"]) {
            ++event;
            require(e.is_array() && !e.empty() && e[0].is_string(), "invalid event");
            const std::string kind = e[0];
            if (kind == "create") {
                require(e.size() == 3 && e[2].is_string(), "invalid create");
                const auto id = integer(e[1]);
                const auto species = e[2].get<std::string>();
                require(id > 0 && !species.empty() && !actors.count(id), "invalid create identity");
                const auto h = solver.create();
                require(h != 0, "create failed");
                actors.emplace(id, Actor{h, species});
            } else if (kind == "tile") {
                require(e.size() == 5 && e[4].is_array() && e[4].size() == 2401, "invalid tile");
                const auto x = integer(e[2]), z = integer(e[3]);
                require(x >= INT32_MIN && x <= INT32_MAX && z >= INT32_MIN && z <= INT32_MAX,
                        "tile coordinate out of range");
                std::array<float, 2401> tile{};
                for (std::size_t i = 0; i < tile.size(); ++i) {
                    double n = number(e[4][i]);
                    tile[i] = static_cast<float>(n);
                    require(std::isfinite(tile[i]), "height out of range");
                }
                require(solver.tile(lookup(e[1]).handle, int(x), int(z), tile.data(), tile.size()),
                        "tile failed");
            } else if (kind == "clearBoxes") {
                require(e.size() == 2, "invalid clearBoxes");
                require(solver.clearBoxes(lookup(e[1]).handle), "clearBoxes failed");
            } else if (kind == "box") {
                require(e.size() == 8, "invalid box");
                require(solver.box(lookup(e[1]).handle, number(e[2]), number(e[3]), number(e[4]),
                                   number(e[5]), number(e[6]), number(e[7])),
                        "box failed");
            } else if (kind == "start" || kind == "strike") {
                require(e.size() == 5 && e[2].is_object(), "invalid contact event");
                auto &a = lookup(e[1]);
                require(e[2].value("species", std::string{}) == a.species, "contact species mismatch");
                const auto row = e[2].dump();
                const bool ok =
                    kind == "start"
                        ? solver.start(a.handle, row.data(), row.size(), number(e[3]), number(e[4]))
                        : solver.strike(a.handle, row.data(), row.size(), number(e[3]), number(e[4]));
                require(ok, "contact rejected");
            } else if (kind == "group") {
                require(e.size() == 4 && e[1].is_array() && e[3].is_array(), "invalid group");
                const auto count = e[1].size();
                require(count > 0 && count <= 128 && e[3].size() == count * 4, "invalid group size");
                std::array<Solver::Handle, 128> handles{};
                std::array<int, 128> phases{};
                std::array<double, 512> values{};
                for (std::size_t i = 0; i < count; ++i)
                    handles[i] = lookup(e[1][i]).handle;
                require(solver.step(handles.data(), count, number(e[2]), 32, phases.data(), values.data()),
                        "group step failed");
                ++groups;
                for (std::size_t i = 0; i < count; ++i) {
                    const double expected = number(e[3][4 * i]);
                    require(expected >= 1 && expected <= 5 && std::floor(expected) == expected &&
                                phases[i] == expected,
                            "phase divergence");
                    const auto p = solver.pose(handles[i]);
                    require(p.origin && p.joints && p.count > 0 && p.count <= 256, "missing pose");
                    for (int k = 0; k < 3; ++k) {
                        const double expectedPos = number(e[3][4 * i + 1 + k]),
                                     actual = values[4 * i + 1 + k];
                        require(std::isfinite(actual), "nonfinite origin");
                        const double d = std::abs(actual - expectedPos);
                        require(std::isfinite(d), "origin difference overflow");
                        ++comparisons;
                        if (d > 0) {
                            ++different;
                            if (!firstEvent)
                                firstEvent = event;
                            if (sampleCount < samples.size())
                                samples[sampleCount++] = {event, integer(e[1][i]), k, d};
                        }
                        maxError = std::max(maxError, d);
                    }
                }
            } else if (kind == "retains") {
                require(e.size() == 4, "invalid retains");
                const auto expected = integer(e[3]);
                require(expected >= -1 && expected <= 1, "invalid retains result");
                require(solver.retains(lookup(e[1]).handle, number(e[2])) == expected, "retains divergence");
            } else if (kind == "reset" || kind == "release") {
                require(e.size() == 2, "invalid reset/release");
                const auto id = integer(e[1]);
                auto &a = lookup(e[1]);
                const bool ok = kind == "reset" ? solver.reset(a.handle) : solver.release(a.handle);
                require(ok, "reset/release failed");
                if (kind == "release")
                    actors.erase(id);
            } else
                throw std::runtime_error("unknown event");
        }
        require(groups && comparisons, "no group results to compare");
        require(actors.empty(), "incomplete solver lifecycle");
        std::cout << std::setprecision(17) << "events=" << event << " groups=" << groups
                  << " coordinates=" << comparisons << " different=" << different
                  << " firstPositionDifference=" << firstEvent << " maxPositionDifference=" << maxError
                  << '\n';
        for (std::size_t i = 0; i < sampleCount; ++i) {
            const auto &s = samples[i];
            std::cout << "event=" << s.event << " id=" << s.id << " axis=" << s.axis
                      << " delta=" << s.delta << '\n';
        }
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "first divergence event=" << event << " reason=" << e.what() << '\n';
        return 1;
    }
}
