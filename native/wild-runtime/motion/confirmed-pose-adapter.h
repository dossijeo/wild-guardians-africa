#pragma once
#include "../animation/motion-asset.h"
#include "palette-batch.h"
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <string_view>
#include <vector>

namespace wild::motion {
struct ConfirmedBoneView {
    std::string_view name;
    Transform transform;
};
struct ConfirmedPoseView {
    bool active = false;
    std::uint64_t id = 0; // stable nonzero ID assigned by the campaign bridge
    Transform root, model;
    const ConfirmedBoneView *bones = nullptr;
    std::size_t count = 0;
};
enum class ConfirmedPaletteResult { appended, inactive, invalid, unavailable };

// One instance per producer. Storage is allocated once, separately from any published frame.
class ConfirmedPoseAdapter {
  public:
    explicit ConfirmedPoseAdapter(const animation::MotionAsset &asset)
        : asset_(asset), bones_(asset.rig.boneCount()) {}

    ConfirmedPaletteResult append(const ConfirmedPoseView &input, PaletteBatch &unpublished) noexcept {
        if (!input.active)
            return ConfirmedPaletteResult::inactive;
        if (!input.id || !input.bones || asset_.boneNames.size() != bones_.size() || bones_.empty() ||
            !finite(input.root) || !finite(input.model))
            return ConfirmedPaletteResult::invalid;
        std::size_t next = 0;
        unsigned auxiliary = 0;
        for (std::size_t i = 0; i < input.count; ++i) {
            const auto &b = input.bones[i];
            if (!finite(b.transform))
                return ConfirmedPaletteResult::invalid;
            // Exactly the optional physics tips omitted by actor-rig.mjs, only when absent in this rig.
            const unsigned bit = auxiliaryBit(b.name);
            if (bit && !hasBone(b.name)) {
                if (auxiliary & bit)
                    return ConfirmedPaletteResult::invalid;
                auxiliary |= bit;
                continue;
            }
            if (next >= bones_.size() || b.name != asset_.boneNames[next])
                return ConfirmedPaletteResult::invalid;
            bones_[next++] = b.transform;
        }
        if (next != bones_.size())
            return ConfirmedPaletteResult::invalid;
        const PoseView pose{input.root, input.model, bones_.data(), bones_.size()};
        // evaluate() removes root translation from matrices; append stores it as origin.
        return unpublished.append(input.id, asset_.rig, pose) ? ConfirmedPaletteResult::appended
                                                              : ConfirmedPaletteResult::unavailable;
    }

  private:
    static bool finite(const Transform &t) noexcept {
        for (double v : t.v)
            if (!std::isfinite(v))
                return false;
        return true;
    }
    static unsigned auxiliaryBit(std::string_view n) noexcept {
        return n == "LeftToeBase" ? 1u : n == "RightToeBase" ? 2u : 0u;
    }
    bool hasBone(std::string_view name) const noexcept {
        for (const auto &n : asset_.boneNames)
            if (name == n)
                return true;
        return false;
    }
    const animation::MotionAsset &asset_;
    std::vector<Transform> bones_;
};
} // namespace wild::motion
