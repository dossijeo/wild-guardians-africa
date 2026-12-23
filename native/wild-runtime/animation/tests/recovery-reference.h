#pragma once
#include "../recovery.h"
#include "motion-file.h"
#include "../../motion/local-rotation.h"
#include "../../motion/matrix.h"
#include <json.hpp>
#include <algorithm>
#include <iostream>

namespace wild::animation {
inline RecoveryClip loadRecovery(const MotionAsset &asset, const std::filesystem::path &directory) {
    const auto json = motion_file_detail::readBounded(directory / "recovery.json", 1u << 20);
    const auto bytes = motion_file_detail::readBounded(directory / "recovery.bin", 8u << 20);
    return readRecovery(std::string(json.begin(), json.end()), bytes.data(), bytes.size(), asset.species,
                        asset.boneNames);
}
inline void checkRecovery(const MotionAsset &asset, const nlohmann::json &ref, const RecoveryClip &clip,
                          const std::size_t &newCalls) {
    const auto count = asset.boneNames.size();
    auto pose = [&](const auto &matrices) {
        if (!matrices.is_array() || matrices.size() != count)
            throw std::runtime_error("Invalid recovery input count");
        std::vector<motion::Transform> values(count);
        for (std::size_t i = 0; i < count; ++i) {
            motion::Matrix m{matrices.at(i).template get<std::array<double, 16>>()};
            physics::Quaternion q{};
            if (!motion::localRotation(m, q))
                throw std::runtime_error("Invalid recovery basis");
            std::copy_n(m.v.begin() + 12, 3, values[i].v.begin());
            std::copy(q.begin(), q.end(), values[i].v.begin() + 3);
        }
        return values;
    };
    const auto up = pose(ref.at("standing")), down = pose(ref.at("fallen"));
    std::vector<motion::Transform> local(count);
    double maxError = 0;
    const auto &samples = ref.at("samples");
    if (!samples.is_array() || samples.size() < 10)
        throw std::runtime_error("Missing recovery samples");
    for (const auto &sample : samples) {
        const double age = sample.at("age");
        const auto &expected = sample.at("local");
        const auto mark = newCalls;
        if (!sampleRecovery(clip, age, up.data(), down.data(), local.data(), count) || newCalls != mark)
            throw std::runtime_error("Invalid recovery sample or unexpected allocation");
        if (expected.size() != count)
            throw std::runtime_error("Recovery output count mismatch");
        for (std::size_t i = 0; i < count; ++i) {
            const auto m = motion::compose(local[i]);
            for (std::size_t k = 0; k < 16; ++k) {
                const double err = std::abs(m.v[k] - expected.at(i).at(k).get<double>());
                if (!(err <= 2e-5)) {
                    std::cerr << asset.species << " age=" << age << " bone=" << asset.boneNames[i]
                              << " element=" << k << " error=" << err << "\n";
                    throw std::runtime_error("Recovery matrix mismatch");
                }
                maxError = std::max(maxError, err);
            }
        }
    }
    std::cout << asset.species << " recovery samples=" << samples.size() << " bones=" << count
              << " maxError=" << maxError << " newCalls=0\n";
}
} // namespace wild::animation
