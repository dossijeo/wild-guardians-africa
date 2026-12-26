#include "native-solver.h"
#include <json.hpp>
#include <array>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
static void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
int main(int argc, char **argv) {
    try {
        check(argc == 2 || argc == 5, "usage: native-solver-test <motion-packs> [contact.json source since]");
        wild::campaign::NativeSolver solver(argv[1]);
        auto old = solver.create();
        check(old, "create");
        check(solver.release(old), "release");
        auto h = solver.create();
        check(h && h != old, "generation");
        check(!solver.reset(old), "stale handle accepted");
        check(!solver.pose(old).joints, "stale pose");
        wild::campaign::NativeSolver other(argv[1]);
        auto foreign = other.create();
        check(foreign && foreign != h && !solver.reset(foreign), "foreign handle accepted");
        other.close();
        if (argc == 5) {
            std::ifstream in(argv[2], std::ios::binary);
            check(bool(in), "contact fixture");
            std::string row((std::istreambuf_iterator<char>(in)), {});
            const auto j = nlohmann::json::parse(row);
            const int cx = int(std::floor(j.at("x").get<double>() / 48 + .5)),
                      cz = int(std::floor(j.at("z").get<double>() / 48 + .5));
            std::array<float, 49 * 49> tile;
            tile.fill(j.at("magicImpact").at("ground").get<float>());
            for (int z = cz - 2; z <= cz + 2; ++z)
                for (int x = cx - 2; x <= cx + 2; ++x)
                    check(solver.tile(h, x, z, tile.data(), tile.size()), "tile");
            const double source = std::stod(argv[3]), since = std::stod(argv[4]);
            check(solver.start(h, row.data(), row.size(), source, since), "start");
            check(!solver.start(h, row.data(), row.size(), source, since), "duplicate start");
            int phase = 0;
            bool falling = false, rising = false, done = false;
            for (int i = 0; i < 2400; ++i) {
                check(solver.step(&h, 1, since + i / 60., 4, &phase), "group step");
                const auto p = solver.pose(h);
                check(p.origin && p.joints && p.count, "pose");
                falling |= phase == 1;
                rising |= phase == 3 || phase == 4;
                if (phase == 5) {
                    const auto e = solver.exit(h, p.origin[0], p.origin[2]);
                    check(e.transforms && e.bones, "exit");
                    done = true;
                    break;
                }
            }
            check(falling && rising && done, "recovery incomplete");
            check(solver.reset(h), "reset");
            check(!solver.pose(h).joints, "reset pose");
            std::cout << "real contact: group fall, recovery, pose and exit passed\n";
        }
        solver.close();
        check(!solver.create() && !solver.reset(h), "closed session");
        std::cout << "opaque handles and shutdown passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
