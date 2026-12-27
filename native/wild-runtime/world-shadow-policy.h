#pragma once
#include <string_view>

namespace wild::render {
// Fast-changing crops receive sunlight but never leave a silhouette in the
// static atlas. Use the same rule for upload, invalidation and partial redraws.
inline constexpr bool staticCaster(std::string_view mesh) noexcept {
    return mesh.substr(0, 5) != "crop:";
}
} // namespace wild::render
