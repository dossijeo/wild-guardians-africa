#pragma once
#include <string_view>

namespace wild {
// Indices in the engine's authored mechanism table. Masonry arches have
// fixed jambs only. Simulation and presentation resolve the same asset.
inline int gateModel(std::string_view material) {
    return material=="zarzas"?1:material=="empalizada"?2:material=="reforzado"?3:0;
}
} // namespace wild
