#pragma once
#include "../motion-asset.h"
#include "../../motion/palette-batch.h"
#include "../../motion/rise-ground.h"
#include <array>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <string_view>

namespace raid_test {
inline std::array<double, 3> hipPoint(const wild::animation::MotionAsset &asset,
                                      const wild::motion::PaletteBatch &batch, std::uint64_t id) {
    using namespace wild;
    if (!id || asset.boneNames.size() != asset.rig.boneCount())
        throw std::runtime_error("Invalid hip rig or actor identity");
    const auto &nodes = asset.rig.nodes();
    const auto &joints = asset.rig.joints();
    std::size_t ordinal = 0, hipNode = nodes.size(), found = 0;
    for (std::size_t i = 0; i < nodes.size(); ++i) {
        if (!nodes[i].bone)
            continue;
        std::string_view name = asset.boneNames[ordinal++];
        if (name.rfind("mixamorig", 0) == 0) {
            name.remove_prefix(9);
            if (!name.empty() && (name[0] == ':' || name[0] == '_'))
                name.remove_prefix(1);
        }
        if (name == "Hips") {
            hipNode = i;
            ++found;
        }
    }
    if (found != 1)
        throw std::runtime_error("Missing or duplicate hip bone");
    std::size_t hip = joints.size();
    for (std::size_t i = 0; i < joints.size(); ++i)
        if (joints[i].node == hipNode) {
            if (hip != joints.size())
                throw std::runtime_error("Duplicate hip joint");
            hip = i;
        }
    if (hip == joints.size())
        throw std::runtime_error("Hip bone is not a skin joint");
    std::size_t row = batch.size();
    for (std::size_t i = 0; i < batch.size(); ++i)
        if (batch.id(i) == id) {
            if (row != batch.size())
                throw std::runtime_error("Duplicate actor");
            row = i;
        }
    if (row == batch.size() || batch.count(row) != joints.size() || batch.offset(row) > batch.used() ||
        batch.count(row) > batch.used() - batch.offset(row) || !batch.data())
        throw std::runtime_error("Missing or invalid actor palette");
    const auto &bind = joints[hip].inverseBind;
    motion::Transform pivot{};
    if (!motion::shiftRise(pivot, bind, {-bind.v[12], -bind.v[13], -bind.v[14]}))
        throw std::runtime_error("Singular hip inverse bind");
    const auto &m = batch.data()[batch.offset(row) + hip].v;
    const auto origin = batch.origin(row);
    std::array<double, 3> result{};
    for (int k = 0; k < 3; ++k) {
        double residual = bind.v[12 + k];
        for (int j = 0; j < 3; ++j)
            residual += bind.v[4 * j + k] * pivot.v[j];
        if (!std::isfinite(residual) || std::abs(residual) >= 1e-8)
            throw std::runtime_error("Invalid hip bind pivot");
        result[k] = origin[k] + m[12 + k];
        for (int j = 0; j < 3; ++j)
            result[k] += double(m[4 * j + k]) * pivot.v[j];
        if (!std::isfinite(result[k]))
            throw std::runtime_error("Invalid hip position");
    }
    return result;
}
} // namespace raid_test
