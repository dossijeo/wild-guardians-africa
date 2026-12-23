#include "../motion-file.h"
#include "../../motion/animal-sampler.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <limits>
#include <stdexcept>

namespace fs = std::filesystem;
using namespace wild;
static void require(bool condition, const char *why) {
    if (!condition)
        throw std::runtime_error(why);
}
struct Snapshot {
    std::uint64_t id = 0;
    std::array<double, 3> origin{};
    std::size_t count = 0;
    std::array<motion::JointMatrix, 256> matrices{};
};
static Snapshot capture(const motion::AnimalSampler &sampler) {
    const auto p = sampler.actorPalette();
    require(p.id && p.data && p.count && p.count <= 256, "invalid palette");
    Snapshot s;
    s.id = p.id;
    s.origin = p.origin;
    s.count = p.count;
    std::memcpy(s.matrices.data(), p.data, p.count * sizeof(motion::JointMatrix));
    return s;
}
static bool same(const Snapshot &a, const Snapshot &b) {
    return a.id == b.id && a.origin == b.origin && a.count == b.count &&
           std::memcmp(a.matrices.data(), b.matrices.data(), a.count * sizeof(motion::JointMatrix)) == 0;
}
static double ground(void *, double, double) { return 0.; }
static void checkSpecies(const fs::path &directory, const char *species) {
    const std::string name(species);
    const auto asset = animation::loadMotionFile(directory / (name + ".wgm2"));
    const auto support = animation::loadSupportFile(directory / (name + ".wgs1"));
    motion::AnimalSampler shared(asset, support), first(asset, support), second(asset, support),
        clean(asset, support);
    motion::ImpactHistory a, b, refA, refB, refClean;
    const double duration = animation::actionDuration(name, "Walking");
    require(std::isfinite(duration) && duration > 0, "missing walking duration");
    physics::Hit hit{10.1, {.38, .5, .24}, {std::sqrt(1. - .25 * .25), -.25, 0.}, 0., 2.};
    // All allocations for loading, construction and fixture setup precede this point.
    const auto allocations = allocation_test::calls;
    auto sample = [&](motion::AnimalSampler &sampler, motion::ImpactHistory &history, std::uint64_t id,
                      double time, const physics::Hit *impact, double elapsed) {
        require(sampler.sampleAction(id, "Walking", time, 0., 0., 0., ground, nullptr, &history, impact,
                                     elapsed, .8),
                "sampleAction failed");
        return capture(sampler);
    };
    const double t1 = duration * .2, t2 = duration * .7;
    const auto baseA = sample(shared, a, 101, t1, nullptr, 10.);
    require(same(baseA, sample(first, refA, 101, t1, nullptr, 10.)), "baseline A differs");
    // The local path and the external slots alternate on the same sampler.
    motion::AnimalState actor{};
    actor.id = 101;
    actor.status = "waiting";
    actor.hasPath = true;
    actor.motionPhase = t1;
    require(shared.sample(actor, 10., ground, nullptr) && same(baseA, capture(shared)), "local baseline");
    const auto baseB = sample(shared, b, 202, t2, nullptr, 10.);
    require(same(baseB, sample(second, refB, 202, t2, nullptr, 10.)), "baseline B differs");
    const auto hitA = sample(shared, a, 101, t2, &hit, 10.195);
    require(same(hitA, sample(first, refA, 101, t2, &hit, 10.195)), "interleaved hit A differs");
    const auto restA = sample(clean, refClean, 101, t2, nullptr, 10.195);
    require(!same(hitA, restA), "hit A indistinguishable from unhit pose");
    const auto hitB = sample(shared, b, 202, t1, &hit, 10.195);
    require(same(hitB, sample(second, refB, 202, t1, &hit, 10.195)), "interleaved hit B differs");
    actor.motionPhase = t2;
    require(shared.sample(actor, 10.195, ground, nullptr, &hit, .8) && same(hitA, capture(shared)),
            "local capture");
    require(!shared.sampleAction(101, "Walking", t2, 0., 0., 0., ground, nullptr, nullptr, &hit, 10.195),
            "hit without owner");
    refClean.reset();
    const auto restB = sample(clean, refClean, 202, t1, nullptr, 10.195);
    require(!same(hitB, restB), "hit B indistinguishable from unhit pose");
    require(!shared.sampleAction(101, "not-a-clip", t1, 0., 0., 0., ground, nullptr, &a, &hit, 10.2, .8),
            "invalid clip accepted");
    // Reject the terrain pass after the new capture has been proposed.
    auto invalidFeet = [](void *, double x, double z) {
        return x == 0 && z == 0 ? 0. : std::numeric_limits<double>::quiet_NaN();
    };
    require(
        !shared.sampleAction(101, "Walking", t2, 0., 0., 0., invalidFeet, nullptr, &a, &hit, 10.2, .8, 10.18),
        "failed surface accepted");
    const auto retry = sample(shared, a, 101, t1, &hit, 10.2);
    require(same(retry, sample(first, refA, 101, t1, &hit, 10.2)), "failure contaminated history");
    const auto expired = sample(shared, b, 202, t1, &hit, 11.21);
    require(same(expired, sample(second, refB, 202, t1, nullptr, 11.21)), "expiry differs from clean");
    a.reset();
    refA.reset();
    const auto reset = sample(shared, a, 101, t1, nullptr, 12.);
    require(same(reset, sample(first, refA, 101, t1, nullptr, 12.)), "reset differs from independent");
    require(allocation_test::calls == allocations, "allocation during sampling");
    std::cout << species << " shared impact histories passed\n";
}
int main(int argc, char **argv) {
    if (argc != 2) {
        std::cerr << "Usage: shared-impact-test motion-packs-directory\n";
        return 2;
    }
    try {
        const auto directory = fs::u8path(argv[1]);
        for (const char *name : {"warthog", "lion", "rhino", "hyena", "buffalo"})
            checkSpecies(directory, name);
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "shared-impact-test: " << e.what() << '\n';
        return 1;
    }
}
