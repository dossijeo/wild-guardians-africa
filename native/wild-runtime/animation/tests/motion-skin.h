#pragma once
#include "../../actor-assets.h"
#include "../motion-asset.h"
#include <filesystem>
#include <stdexcept>
#include <string>

namespace wild::animation {
// Test-only: decode each package locally so its bulk storage is released here.
inline void checkSkinOrder(const MotionAsset &asset, const std::filesystem::path &wga) {
    ActorPackage package;
    ActorUpload upload;
    std::string error;
    if (!readActorPackage(wga, package, upload, error))
        throw std::runtime_error("Unable to read WGA: " + error);
    if (asset.jointNames.empty() || package.clips.empty())
        throw std::runtime_error("Missing motion joints or WGA clips");
    for (const auto &clip : package.clips) {
        if (clip.bones.size() != asset.jointNames.size())
            throw std::runtime_error("WGA joint count differs in clip " + clip.name);
        for (std::size_t i = 0; i < clip.bones.size(); ++i)
            if (clip.bones[i] != asset.jointNames[i])
                throw std::runtime_error("WGA joint order differs in clip " + clip.name + " at joint " +
                                         std::to_string(i));
    }
}
} // namespace wild::animation
