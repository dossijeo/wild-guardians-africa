#pragma once
#include "../../motion/animal-playback.h"
#include <json.hpp>
#include <cmath>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
inline void checkActionStates(const MotionAsset &asset, const nlohmann::json &ref) {
    const auto durations = ref.at("durations").get<std::vector<double>>();
    const auto &cases = ref.at("cases");
    if (cases.size() != 24 || durations.size() != asset.clips.size())
        throw std::runtime_error("Incomplete animal actions");
    auto near = [](double x, double expected) {
        if (!std::isfinite(x) || !std::isfinite(expected) || std::abs(x - expected) > 1e-10)
            throw std::runtime_error("Animal action value mismatch");
    };
    for (const auto &test : cases) {
        const auto &a = test.at("animal");
        const auto &expected = test.at("expected");
        const auto status = a.at("status").get<std::string>();
        const auto animation = a.value("animation", std::string{});
        const auto attackId = a.value("attackId", std::string{});
        motion::AnimalState state{};
        state.id = 42;
        state.status = status;
        state.animation = animation;
        state.attackId = attackId;
        state.x = a.at("x").get<double>();
        state.z = a.at("z").get<double>();
        state.heading = a.at("heading").get<double>();
        state.attackRemaining = a.value("attackRemaining", 0.0);
        if (a.contains("motionPhase"))
            state.motionPhase = a.at("motionPhase").get<double>();
        if (a.contains("attackDuration"))
            state.attackDuration = a.at("attackDuration").get<double>();
        state.hasPath = a.contains("path");
        state.hasWaypoint = state.hasPath && !a.at("path").empty();
        if (state.hasWaypoint) {
            state.nextX = a.at("path").at(0).at("x").get<double>();
            state.nextZ = a.at("path").at(0).at("z").get<double>();
        }
        motion::Playback out{};
        motion::AnimalPose pose{};
        if (!motion::resolveAnimal(state, test.at("elapsed").get<double>(), test.at("y").get<double>(), asset,
                                   durations.data(), durations.size(), out, pose) ||
            out.asset != &asset || out.id != state.id || out.clip >= asset.clips.size() ||
            asset.clipNames.at(out.clip) != pose.name ||
            pose.name != expected.at("name").get<std::string>() ||
            pose.loop != expected.at("loop").get<bool>() || pose.key != expected.at("key").get<std::string>())
            throw std::runtime_error("Animal action mismatch");
        near(out.time, expected.at("time").get<double>());
        near(pose.time, out.time);
        const auto &v = out.root.v;
        const double s = 2 * v[4] * v[6], c = 1 - 2 * v[4] * v[4];
        const std::array<double, 16> matrix{c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, v[0], v[1], v[2], 1};
        near(v[3], 0);
        near(v[5], 0);
        near(v[4] * v[4] + v[6] * v[6], 1);
        for (int i = 7; i < 10; ++i)
            near(v[i], 1);
        for (std::size_t k = 0; k < matrix.size(); ++k)
            near(matrix[k], test.at("matrix").at(k).get<double>());
    }
}
} // namespace wild::animation
