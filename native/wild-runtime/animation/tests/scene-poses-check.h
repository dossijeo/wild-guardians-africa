#pragma once
#include "../../motion/scene-poses.h"
#include "../../motion/impact-publish.h"
#include "count-new.h"
#include <array>
#include <cstring>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void checkScenePoses(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                            const RecoveryClip &recovery, const SupportAsset &samples,
                            const SupportAsset &support, const motion::PoseView &pose,
                            const physics::Hit &hit, physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto owner = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    motion::AnimalSampler sampler(asset, support);
    motion::ImpactGroup group;
    const std::size_t joints = asset.rig.jointCount();
    motion::PaletteExchange ordinary(3, 3 * joints), physical(1, joints), scene(3, 3 * joints);
    std::vector<motion::JointMatrix> scratch(joints);
    std::array<motion::CampaignAnimal, 3> rows{};
    for (std::size_t i = 0; i < rows.size(); ++i) {
        rows[i].species = asset.species;
        auto &a = rows[i].state;
        a.id = 71 + i;
        a.status = "entering";
        a.x = 2. + i;
        a.z = 3.;
        a.heading = .2 * i;
        a.motionPhase = .15 + .21 * i;
    }
    const motion::AnimalSource sources[] = {{asset.species, &sampler}};
    const auto allocations = allocation_test::calls;
    require(owner->start(73, pose, hit, 0., hit.at) && group.attach(*owner), "Scene impact setup failed");
    require(group.ready(), "Initial impact group not ready");
    require(motion::publishAnimals(ordinary, 1, rows.data(), 2, sources, 1, hit.at, flat, nullptr),
            "Individual animal publication failed");
    require(motion::publishImpacts(physical, 1, group, flat, nullptr, scratch.data(), scratch.size()),
            "Individual impact publication failed");
    require(motion::publishScenePoses(scene, 1, rows.data(), 2, sources, 1, hit.at, group, flat, nullptr,
                                      scratch.data(), scratch.size()),
            "Mixed publication failed");
    const auto a = ordinary.acquire(), p = physical.acquire(), mixed = scene.acquire();
    require(a.batch && p.batch && mixed.batch && a.batch->size() == 2 && p.batch->size() == 1 &&
                mixed.batch->size() == 3,
            "Mixed frames missing");
    auto same = [](const motion::PaletteBatch &x, std::size_t xi, const motion::PaletteBatch &y,
                   std::size_t yi) {
        return x.id(xi) == y.id(yi) && x.origin(xi) == y.origin(yi) && x.count(xi) == y.count(yi) &&
               std::memcmp(x.data() + x.offset(xi), y.data() + y.offset(yi),
                           x.count(xi) * sizeof(motion::JointMatrix)) == 0;
    };
    require(same(*mixed.batch, 0, *a.batch, 0) && same(*mixed.batch, 1, *a.batch, 1) &&
                same(*mixed.batch, 2, *p.batch, 0),
            "Mixed rows differ from individual publications");
    // The failed duplicate must neither overwrite nor publish a partial group.
    require(!motion::publishScenePoses(scene, 2, rows.data(), 3, sources, 1, hit.at, group, flat, nullptr,
                                       scratch.data(), scratch.size()),
            "Duplicate physical id accepted");
    require(same(*mixed.batch, 2, *p.batch, 0), "Failed publication changed borrowed frame");
    require(group.detach(73), "Impact detach failed");
    require(motion::publishScenePoses(scene, 2, rows.data(), 3, sources, 1, hit.at, group, flat, nullptr,
                                      scratch.data(), scratch.size()),
            "Ordinary re-entry failed");
    require(mixed.batch->size() == 3 && same(*mixed.batch, 0, *a.batch, 0) &&
                same(*mixed.batch, 2, *p.batch, 0),
            "New publication changed borrowed frame");
    scene.release();
    const auto resumed = scene.acquire();
    require(resumed.batch && resumed.sequence == 2 && resumed.batch->size() == 3 &&
                resumed.batch->id(0) == 71 && resumed.batch->id(1) == 72 && resumed.batch->id(2) == 73,
            "Ordinary re-entry rows missing");
    require(motion::publishAnimals(ordinary, 2, rows.data(), 3, sources, 1, hit.at, flat, nullptr),
            "Ordinary comparison publication failed");
    ordinary.release();
    const auto expected = ordinary.acquire();
    require(expected.batch && expected.batch->size() == 3, "Ordinary comparison frame missing");
    for (std::size_t i = 0; i < 3; ++i)
        require(same(*resumed.batch, i, *expected.batch, i), "Re-entry palette differs");
    scene.release();
    ordinary.release();
    physical.release();
    owner->release();
    require(allocation_test::calls == allocations, "Scene publication allocated");
    (void)terrain;
    std::cout << "SCENE_POSES " << asset.species << " mixed=3 reentry=3 retained=ok\n";
}
} // namespace wild::animation
