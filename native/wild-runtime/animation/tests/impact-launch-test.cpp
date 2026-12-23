#include "../motion-file.h"
#include "../../motion/animal-sampler.h"
#include "../../motion/impact-launch.h"
#include "../../physics/collider-asset.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <filesystem>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;
using namespace wild;
static void require(bool value, const char *why) {
    if (!value)
        throw std::runtime_error(why);
}
static double slope(void *, double x, double z) { return .015 * x - .01 * z; }
static void check(const fs::path &directory, const std::string &name) {
    const auto asset = animation::loadMotionFile(directory / (name + ".wgm2"));
    const auto support = animation::loadSupportFile(directory / (name + ".wgs1"));
    const auto bytes =
        animation::motion_file_detail::readBounded(directory / (name + ".wgc1"), 72 + 32 + 4096 * 36);
    const auto colliders = physics::readColliders(bytes.data(), bytes.size());
    motion::AnimalSampler sampler(asset, support);
    motion::ImpactLaunch launch(asset, colliders);
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> evaluated(asset.rig.jointCount());
    const double x = 2., z = 3., yaw = .37, y = slope(nullptr, x, z);
    physics::Hit hit{10.1,
                     {x + .38, y + .5, z + .24},
                     {std::cos(yaw) * .9682458366, -.25, -std::sin(yaw) * .9682458366},
                     y,
                     2.};
    const auto before = allocation_test::calls;
    for (const char *clip : {"Walking", "Running"}) {
        const double duration = animation::actionDuration(name, clip);
        require(std::isfinite(duration) && duration > 0, "missing duration");
        for (int i = 0; i < 8; ++i) {
            require(sampler.sampleAction(71, clip, duration * (.1 + .1 * i), x, z, yaw, slope, nullptr),
                    "sampleAction failed");
            const auto pose = sampler.launchPose();
            const auto palette = sampler.actorPalette();
            require(pose.bones && pose.count == asset.rig.boneCount() && palette.id == 71 &&
                        palette.count == evaluated.size(),
                    "missing standing pose");
            require(std::abs(pose.root.v[0] - x) < 1e-8 && std::abs(pose.root.v[1] - y) < 1e-8 &&
                        std::abs(pose.root.v[2] - z) < 1e-8,
                    "incorrect world root");
            require(
                asset.rig.evaluate(pose, scratch.data(), scratch.size(), evaluated.data(), evaluated.size()),
                "standing evaluation failed");
            for (std::size_t j = 0; j < evaluated.size(); ++j)
                for (std::size_t k = 0; k < 16; ++k)
                    require(std::isfinite(evaluated[j].v[k]) && std::isfinite(palette.data[j].v[k]) &&
                                std::abs(evaluated[j].v[k] - palette.data[j].v[k]) < 2e-5f,
                            "launch pose differs from drawn palette");
            require(launch.prepare(pose, hit, yaw) && launch.ready(), "launch preparation failed");
            const auto &links = launch.links();
            const auto &frame = launch.frame();
            const auto &fitted = launch.fitted();
            require(links.size() == 14 && frame.size() == 14 && fitted.volumes.size() == 14,
                    "wrong body count");
            for (std::size_t b = 0; b < 14; ++b) {
                require(links[b].bone < asset.rig.nodeCount() && std::isfinite(frame[b].length) &&
                            frame[b].length > 0 && std::isfinite(fitted.launch.parts[b].radius) &&
                            fitted.launch.parts[b].radius > 0 &&
                            (fitted.volumes[b].samples == 0 ||
                             (fitted.volumes[b].samples >= 8 && fitted.volumes[b].radius > 0)),
                        "invalid real body");
                for (double v : frame[b].start)
                    require(std::isfinite(v), "invalid body position");
            }
        }
        require(!sampler.sampleAction(71, "invalid-clip", 0., x, z, yaw, slope, nullptr),
                "invalid action accepted");
        require(!sampler.launchPose().bones, "failed sampling retained borrowed pose");
        require(sampler.sampleAction(71, clip, duration * .23, x, z, yaw, slope, nullptr), "retry failed");
        auto bad = hit;
        bad.intensity = std::numeric_limits<double>::quiet_NaN();
        require(!launch.prepare(sampler.launchPose(), bad, yaw) && !launch.ready(), "bad impact accepted");
        motion::ImpactHistory history;
        require(sampler.sampleAction(71, clip, duration * .23, x, z, yaw, slope, nullptr, &history, &hit,
                                     10.195, .8),
                "impact sample failed");
        require(!sampler.launchPose().bones, "impact retained standing pose");
    }
    require(allocation_test::calls == before, "allocation during launch loop");
    std::cout << name << " launch pose and 14 bodies passed\n";
}
int main(int argc, char **argv) {
    if (argc != 2) {
        std::cerr << "Usage: impact-launch-test motion-packs-directory\n";
        return 2;
    }
    try {
        const auto directory = fs::u8path(argv[1]);
        for (const char *name : {"warthog", "lion", "rhino", "hyena", "buffalo"})
            check(directory, name);
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "impact-launch-test: " << e.what() << '\n';
        return 1;
    }
}
