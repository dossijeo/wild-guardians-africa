#pragma once
#include "../motion-asset.h"
#include <json.hpp>
#include <cmath>
#include <stdexcept>
#include <string>
#include <unordered_set>
#include <vector>

namespace wild::animation {
inline void checkMotionAsset(const MotionAsset &asset, const nlohmann::json &ref) {
    auto require = [](bool ok, const char *message) {
        if (!ok)
            throw std::runtime_error(message);
    };
    auto number = [&](const nlohmann::json &value) {
        require(value.is_number(), "reference requires number");
        const double x = value.get<double>();
        require(std::isfinite(x), "nonfinite reference");
        return x;
    };
    auto transform = [&](const nlohmann::json &src, motion::Transform &dst) {
        require(src.is_array() && src.size() == 10, "invalid reference transform");
        for (std::size_t k = 0; k < 10; ++k)
            dst.v[k] = number(src.at(k));
    };
    auto close = [&](double x, double y) {
        require(std::isfinite(x) && std::isfinite(y) && std::abs(x - y) <= 2e-5, "motion reference mismatch");
    };
    require(ref.is_object() && ref.at("species").is_string() &&
                ref.at("species").get<std::string>() == asset.species,
            "species mismatch");
    const auto bones = asset.rig.boneCount();
    require(ref.at("boneNames").get<std::vector<std::string>>() == asset.boneNames, "bone order mismatch");
    require(asset.rest.size() == bones && asset.boneNames.size() == bones &&
                asset.clipNames.size() == asset.clips.size(),
            "asset counts mismatch");
    require(ref.at("nodes").is_array() && ref.at("nodes").size() == asset.rig.nodeCount() &&
                ref.at("joints").is_array() && ref.at("joints").size() == asset.rig.jointCount(),
            "rig counts mismatch");
    const auto &clips = ref.at("clips");
    require(clips.is_array() && clips.size() == asset.clips.size(), "clip count mismatch");
    std::unordered_set<std::string> seen;
    for (const auto &item : clips) {
        require(item.at("name").is_string(), "invalid clip name");
        const auto name = item.at("name").get<std::string>();
        require(!name.empty() && seen.insert(name).second, "duplicate reference clip");
        std::size_t index = 0;
        while (index < asset.clipNames.size() && asset.clipNames[index] != name)
            ++index;
        require(index < asset.clipNames.size(), "missing asset clip");
        const auto &rest = item.at("rest");
        require(rest.is_array() && rest.size() == bones, "invalid clip rest");
        for (std::size_t i = 0; i < bones; ++i) {
            motion::Transform r;
            transform(rest.at(i), r);
            for (std::size_t k = 0; k < 10; ++k)
                close(asset.rest[i].v[k], r.v[k]);
        }
        const auto &samples = item.at("samples");
        require(samples.is_array() && !samples.empty(), "missing clip samples");
        std::vector<motion::Transform> result(bones);
        for (const auto &sample : samples) {
            const double time = number(sample.at("time"));
            require(time >= 0 && asset.clips[index].sample(time, asset.rest.data(), result.data(), bones),
                    "clip sample rejected");
            const auto &expected = sample.at("bones");
            require(expected.is_array() && expected.size() == bones, "clip bone count");
            for (std::size_t i = 0; i < bones; ++i) {
                motion::Transform r;
                transform(expected.at(i), r);
                for (std::size_t k = 0; k < 10; ++k)
                    close(result[i].v[k], r.v[k]);
            }
        }
    }
    require(seen.size() == asset.clipNames.size(), "clip identities incomplete");
    const auto &samples = ref.at("samples");
    require(samples.is_array() && samples.size() == 3, "three palette samples required");
    std::vector<motion::Transform> input(bones);
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> output(asset.rig.jointCount());
    for (const auto &sample : samples) {
        motion::PoseView pose;
        transform(sample.at("root"), pose.root);
        transform(sample.at("model"), pose.model);
        const auto &source = sample.at("bones");
        require(source.is_array() && source.size() == bones, "pose bone count");
        for (std::size_t i = 0; i < bones; ++i)
            transform(source.at(i), input[i]);
        pose.bones = input.data();
        pose.count = bones;
        require(asset.rig.evaluate(pose, scratch.data(), scratch.size(), output.data(), output.size()),
                "rig rejected pose");
        const auto &expected = sample.at("expected");
        require(expected.is_array() && expected.size() == output.size() * 16, "palette count mismatch");
        for (std::size_t k = 0; k < expected.size(); ++k)
            close(output[k / 16].v[k % 16], number(expected.at(k)));
    }
}
} // namespace wild::animation
