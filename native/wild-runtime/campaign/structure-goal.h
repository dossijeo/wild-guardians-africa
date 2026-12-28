#pragma once
#include "identity.h"
#include "../world-terrain-state.h"
#include "../../../src/world/wild-engine/spatial-animal-session.h"

namespace wild::campaign {
// Attack and service paths must resolve the same physical building.
inline spatial::StructureGoal centerGoal(const nlohmann::json &center) {
    const auto &hull=terrain::centerGeometry().at(center.at("culture").get_ref<const std::string &>());
    return {numericId(center.at("id").get_ref<const std::string &>()),center.at("x"),center.at("z"),
            center.value("yaw",0.),hull.at("radius"),center.at("hp"),center.at("maxHp"),center.at("status")=="collapsing"};
}
} // namespace wild::campaign
