#pragma once
#include "../../motion/animal-sampler.h"
#include <json.hpp>
#include <iostream>
#include <limits>
#include <stdexcept>
namespace wild::animation {
inline void checkImpactPoses(const MotionAsset &asset, const SupportAsset &data, const nlohmann::json &rows,
                             const std::size_t &newCalls) {
    motion::AnimalSampler player(asset, data);
    struct Query {
        std::size_t calls = 0;
        bool reject = false;
    };
    auto surface = [](void *context, double x, double z) {
        auto &q = *static_cast<Query *>(context);
        if (++q.calls > 1 && q.reject)
            return std::numeric_limits<double>::quiet_NaN();
        return 1.4 + .025 * x - .035 * z;
    };
    auto point = [](const nlohmann::json &p) {
        return std::array<double, 3>{p.at("x").get<double>(), p.at("y").get<double>(),
                                     p.at("z").get<double>()};
    };
    double worst = 0;
    std::size_t active = 0, retried = 0;
    for (const auto &row : rows) {
        const auto &a = row.at("animal");
        motion::AnimalState s{};
        const auto status = a.at("status").get<std::string>();
        s.id = a.at("id").get<std::uint64_t>();
        s.status = status;
        s.x = a.at("x").get<double>();
        s.z = a.at("z").get<double>();
        s.heading = a.at("heading").get<double>();
        s.motionPhase = a.at("motionPhase").get<double>();
        const double elapsed = row.at("elapsed").get<double>(), radius = a.at("radius").get<double>();
        physics::Hit hit{};
        const physics::Hit *input = nullptr;
        double key = 0;
        if (a.contains("magicImpact")) {
            const auto &h = a.at("magicImpact");
            hit = {h.at("impactAt").get<double>(), point(h.at("point")), point(h.at("direction")),
                   h.at("ground").get<double>(), h.at("intensity").get<double>()};
            key = h.at("at").get<double>();
            input = &hit;
        }
        if (input && elapsed >= hit.at && elapsed - hit.at <= 1.1) {
            ++active;
            // A rejected terrain sample must leave neither a stale palette nor a new hit in history.
            Query bad{0, true};
            if (player.sample(s, elapsed, surface, &bad, input, radius, key + 1) || bad.calls != 2 ||
                player.batch().size() != 0)
                throw std::runtime_error("Rejected impact leaked");
            ++retried;
        }
        Query good;
        const auto before = newCalls;
        if (!player.sample(s, elapsed, surface, &good, input, radius, key) || newCalls != before ||
            good.calls != data.feet.size() + 1)
            throw std::runtime_error("Impact pose, allocation or terrain count");
        const auto &batch = player.batch();
        const auto &world = row.at("world");
        if (batch.size() != 1 || batch.id(0) != s.id || batch.used() * 16 != world.size())
            throw std::runtime_error("Impact pose layout");
        const auto origin = batch.origin(0);
        for (std::size_t k = 0; k < world.size(); k++) {
            const auto c = k % 16;
            const double actual = batch.data()[k / 16].v[c] + (c >= 12 && c <= 14 ? origin[c - 12] : 0.);
            const double error = std::abs(actual - world.at(k).get<double>());
            if (!std::isfinite(error) || error > 2e-5) {
                std::cerr << asset.species << " elapsed=" << elapsed << " status=" << status << " k=" << k
                          << " error=" << error << '\n';
                throw std::runtime_error("Impact world matrix differs");
            }
            worst = std::max(worst, error);
        }
    }
    if (rows.size() != 20 || active != 12 || retried != active)
        throw std::runtime_error("Missing impact samples");
    std::cout << asset.species << " hitPoses=" << rows.size() << " retried=" << retried
              << " newCalls=0 maxPoseError=" << worst << '\n';
}
} // namespace wild::animation
