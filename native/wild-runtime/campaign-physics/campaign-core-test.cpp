#include "campaign-core.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
static void check(bool v, const char *m) {
    if (!v)
        throw std::runtime_error(m);
}
int main(int argc, char **argv) {
    try {
        check(argc == 2 || argc == 5, "usage: test <motion-packs> [real-contact.json sourceTime since]");
        Driver *d = wg_create();
        check(d, "create");
        auto **group = wg_group_input(1);
        check(group, "native pointer group");
        group[0] = nullptr;
        check(!wg_step_group(1, 0., 1), "invalid group accepted");
        try {
            check(wg_set_motion_path(d, argv[1]), "motion path");
            std::string row;
            int cx = 0, cz = 0;
            float height = 0;
            if (argc == 5) {
                std::ifstream in(argv[2], std::ios::binary);
                check(bool(in), "contact fixture");
                row.assign(std::istreambuf_iterator<char>(in), {});
                const auto j = nlohmann::json::parse(row);
                cx = int(std::floor(j.at("x").get<double>() / 48 + .5));
                cz = int(std::floor(j.at("z").get<double>() / 48 + .5));
                height = j.at("magicImpact").at("ground").get<float>();
            }
            for (int z = cz - 2; z <= cz + 2; ++z)
                for (int x = cx - 2; x <= cx + 2; ++x) {
                    float *tile = wg_tile(d, x, z);
                    check(tile, "tile");
                    std::fill_n(tile, 49 * 49, height);
                }
            double *cam = wg_camera_data();
            check(cam, "camera data");
            std::fill_n(cam, 25 + 64 * 4, 0.);
            cam[6] = 1;
            cam[7] = cam[12] = cam[17] = cam[22] = 1;
            cam[23] = .1;
            cam[24] = 100;
            check(wg_camera_open(0), "camera open");
            wg_camera_project(0, 0, -1);
            check(std::isfinite(cam[0]) && std::isfinite(cam[1]), "camera project");
            if (argc == 5) {

                char *dst = wg_input(d, static_cast<unsigned>(row.size()));
                check(dst, "input bounds");
                std::memcpy(dst, row.data(), row.size());
                double source = std::stod(argv[3]), since = std::stod(argv[4]);
                check(wg_start(d, static_cast<unsigned>(row.size()), source, since), "start impact");
                bool fall = false, recovery = false, complete = false;
                for (int i = 0; i < 2400; ++i) {
                    const int phase = wg_step(d, since + i / 60., 4);
                    check(phase >= 0, "step");
                    if (!phase)
                        continue;
                    check(wg_origin(d), "origin");
                    check(wg_joints(d) > 0 && wg_palette(d), "palette");
                    fall |= phase == 1;
                    recovery |= phase == 3 || phase == 4;
                    if (phase == 5) {
                        check(wg_exit_bones(d) > 0, "exit bones");
                        const auto *o = wg_origin(d);
                        check(wg_exit(d, o[0], o[2]), "exit");
                        complete = true;
                        break;
                    }
                }
                check(fall && recovery && complete, "impact recovery incomplete");
                std::cout << "impact and recovery passed\n";
            } else
                std::cout << "camera, native driver and 25 terrain tiles passed; no real contact fixture "
                             "supplied\n";
        } catch (...) {
            wg_destroy(d);
            throw;
        }
        wg_destroy(d);
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
