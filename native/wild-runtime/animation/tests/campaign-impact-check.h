#pragma once
#include "../../motion/campaign-impact.h"
#include "../../motion/campaign-animal.h"
#include "../../motion/live-hit.h"
#include "../../physics/terrain-detail.h"
#include "../../world-frame.h"
#include <fstream>
#include <iostream>

namespace wild::motion {
// Only the last ordinary sample is taken from the campaign. The owner has
// no access to the observed fall, its completion time or requests from Draw.
inline void checkCampaignImpact(const std::filesystem::path &packs, const nlohmann::json &row, double at,
                                double since, const WorldFrame &frame, const char *output) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    CampaignAnimal animal{};
    LiveHit hit{};
    require(readCampaignAnimal(row, animal) == AnimalRead::ready && readLiveHit(row, animal.state.id, hit),
            "Bad live impact input");
    ImpactAssets assets(packs, std::make_shared<const AnimalMotion>(packs, std::string(animal.species)));
    auto owner = std::make_unique<CampaignImpact>(assets);
    std::vector<physics::TerrainTile> tiles;
    for (const auto &c : frame.chunks)
        tiles.push_back({c.cx, c.cz, c.heights.data(), c.heights.size()});
    const physics::TerrainView view{tiles.data(), tiles.size()};
    physics::terrain_detail::Sampler ground(view);
    const auto sample = [](void *ctx, double x, double z) noexcept {
        double y, dx, dz;
        return static_cast<physics::terrain_detail::Sampler *>(ctx)->sample(x, z, y, dx, dz)
                   ? y
                   : std::numeric_limits<double>::quiet_NaN();
    };
    // Two schedules exercise a full cycle with zero skin reads and a
    // consumer that only samples at some of the authority updates.
    std::array<double, 3> end{};
    unsigned completed = 0;
    for (int pass = 0; pass < 2; ++pass) {
        require(owner->start(animal, hit.hit, hit.radius, hit.key, at, since, sample, &ground),
                "Cannot start campaign impact");
        bool falling = false, recovering = false;
        unsigned reads = 0;
        for (unsigned n = 1; n <= 400; ++n) {
            const auto time = since + n * .05;
            require(owner->update(time, pass ? 1 : 6, view, sample, &ground), "Campaign step failed");
            if (!owner->ready()) {
                require(!owner->palette(sample, &ground).data, "Stale campaign palette");
                require(owner->update(time, 6, view, sample, &ground) && owner->ready(), "Campaign debt");
            }
            std::array<double, 3> origin{};
            require(owner->origin(sample, &ground, origin) && std::isfinite(origin[0]) &&
                        std::isfinite(origin[1]) && std::isfinite(origin[2]),
                    "Missing body origin");
            if (pass && n % 5 == 0) {
                const auto p = owner->palette(sample, &ground);
                require(p.id == hit.id && p.count && p.data && p.origin == origin,
                        "Skin changed body origin");
                ++reads;
            }
            const auto phase = owner->phase();
            falling |= phase == ImpactPhase::falling;
            recovering |= phase == ImpactPhase::rising || phase == ImpactPhase::generic;
            if (phase == ImpactPhase::complete) {
                require(falling && recovering, "Incomplete campaign cycle");
                if (pass)
                    require(reads && n == completed &&
                                std::hypot(origin[0] - end[0], origin[2] - end[2]) < .001,
                            "Body depends on drawing");
                completed = n;
                end = origin;
                break;
            }
        }
        require(owner->phase() == ImpactPhase::complete, "Campaign impact timed out");
        owner->reset();
        require(!owner->ready() && !owner->palette(sample, &ground).data, "Pose survived reset");
    }
    std::cout << "HEADLESS_IMPACT actor=" << hit.id << " elapsed=" << completed * .05 << " x=" << end[0]
              << " z=" << end[2] << '\n';
    if (output) {
        const auto path = std::filesystem::u8path(output);
        require(!std::filesystem::exists(path), "Refusing to overwrite campaign input");
        nlohmann::json fixture = {
            {"row", row}, {"at", at}, {"since", since}, {"nativeEnd", end}, {"seconds", completed * .05}};
        for (const auto &c : frame.chunks)
            fixture["tiles"].push_back({c.cx, c.cz, c.heights});
        std::ofstream out(path, std::ios::binary);
        out << fixture.dump();
        out.close();
        require(!out.fail(), "Cannot save campaign input");
    }
}
} // namespace wild::motion
