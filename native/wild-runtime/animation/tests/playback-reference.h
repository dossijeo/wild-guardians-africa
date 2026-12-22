#pragma once
#include "../motion-asset.h"
#include "../../motion/playback.h"
#include "../../motion/palette-upload.h"
#include <json.hpp>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
inline void checkPlayback(const MotionAsset &asset, const nlohmann::json &ref) {
    try {
        auto fail = [](const char *m) { throw std::runtime_error(m); };
        auto num = [&](const nlohmann::json &v) {
            if (!v.is_number())
                fail("expected number");
            const auto n = v.get<double>();
            if (!std::isfinite(n))
                fail("nonfinite reference");
            return n;
        };
        if (ref.at("species").get<std::string>() != asset.species)
            fail("species mismatch");
        const auto &clips = ref.at("clips");
        if (!clips.is_array() || clips.size() != asset.clips.size() ||
            asset.clipNames.size() != asset.clips.size() || asset.rest.size() != asset.rig.boneCount() ||
            !asset.rig.jointCount())
            fail("invalid asset or clips");
        const std::size_t joints = asset.rig.jointCount(), bones = asset.rig.boneCount();
        if (joints > 1024 || bones > 4096)
            fail("asset too large");
        for (std::size_t c = 0; c < clips.size(); c++) {
            const auto &clip = clips.at(c);
            if (clip.at("name").get<std::string>() != asset.clipNames[c])
                fail("clip mismatch");
            const auto &samples = clip.at("samples");
            if (!samples.is_array() || samples.size() != 5)
                fail("expected five samples");
            std::array<motion::Playback, 5> actors{};
            for (std::size_t i = 0; i < 5; i++) {
                const auto &s = samples.at(i);
                const auto &root = s.at("root");
                const auto &model = s.at("model");
                const auto &expected = s.at("expected");
                if (!root.is_array() || root.size() != 10 || !model.is_array() || model.size() != 10 ||
                    !expected.is_array() || expected.size() != joints * 16)
                    fail("invalid sample dimensions");
                actors[i].id = i + 1;
                actors[i].asset = &asset;
                actors[i].clip = c;
                actors[i].time = num(s.at("time"));
                if (actors[i].time < 0)
                    fail("negative time");
                for (std::size_t k = 0; k < 10; k++) {
                    actors[i].root.v[k] = num(root.at(k));
                    actors[i].model.v[k] = num(model.at(k));
                }
            }
            motion::PoseArena arena(5, bones * 5);
            motion::PaletteBatch batch(5, joints * 5, asset.rig.nodeCount());
            if (!motion::samplePlayback(actors.data(), actors.size(), arena, batch) || arena.size() != 5 ||
                batch.size() != 5 || batch.used() != joints * 5)
                fail("playback failed");
            std::vector<std::uint8_t> bytes(batch.used() * sizeof(motion::JointMatrix) + 1);
            std::array<std::uint32_t, 5> offsets{};
            if (!motion::copyPalette(batch, bytes.data() + 1, bytes.size() - 1, offsets.data(),
                                     offsets.size()))
                fail("palette copy failed");
            for (std::size_t i = 0; i < 5; i++) {
                if (batch.id(i) != i + 1 || batch.offset(i) != i * joints || batch.count(i) != joints ||
                    offsets[i] != i * joints * 4)
                    fail("palette layout mismatch");
                const auto origin = batch.origin(i);
                for (std::size_t k = 0; k < 3; k++)
                    if (!std::isfinite(origin[k]) || std::abs(origin[k] - actors[i].root.v[k]) > 2e-5)
                        fail("origin mismatch");
                const auto &expected = samples.at(i).at("expected");
                for (std::size_t k = 0; k < joints * 16; k++) {
                    float value;
                    std::memcpy(&value, bytes.data() + 1 + (i * joints * 16 + k) * sizeof(float),
                                sizeof(value));
                    const double refValue = num(expected.at(k));
                    if (!std::isfinite(value) || std::abs(double(value) - refValue) > 2e-5)
                        fail("palette reference mismatch");
                }
            }
        }
    } catch (const std::runtime_error &) {
        throw;
    } catch (const std::exception &e) {
        throw std::runtime_error(std::string("invalid playback reference: ") + e.what());
    }
}
} // namespace wild::animation
