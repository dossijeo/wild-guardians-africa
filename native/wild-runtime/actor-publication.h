#pragma once
#include "actor-catalog.h"
#include "village-acting.h"
#include <json.hpp>
#include <limits>

// Accepted campaign poses, before surface placement or a physical owner.
// Transport, publication lifetimes and error reporting stay with the host.
namespace wild::render {
inline bool actorRow(const nlohmann::json &row, WorldActor &a) {
    if (!row.is_array() || row.size() < 7) return false;
    if (!row[0].is_string() || !row[1].is_string() || !row[2].is_string())
        return false;
    a.id = row[0].get<std::string>();
    a.model = row[1].get<std::string>();
    a.clip = row[2].get<std::string>();
    for (int i = 3; i <= 6; i++)
        if (!row[i].is_number() || !std::isfinite(row[i].get<double>()) ||
            std::abs(row[i].get<double>()) > std::numeric_limits<float>::max())
            return false;
    a.x = row[3].get<float>();
    a.z = row[4].get<float>();
    a.yaw = row[5].get<float>();
    a.time = row[6].get<float>();
    if (row.size() > 7) {
        if (!row[7].is_number())
            return false;
        a.recoveryExit = row[7].get<float>();
        if (!std::isfinite(a.recoveryExit) || a.recoveryExit < 0 || a.recoveryExit > 1)
            return false;
    }
    if (a.id.rfind("worker-", 0) == 0) {
        a.faceTraits = acting::faceTraits(row.size() > 8 && row[8].is_string()
            ? row[8].get_ref<const std::string &>() : a.id);
        if (row.size() > 9) {
            if (!row[9].is_number_unsigned())
                return false;
            a.temperament = row[9].get<uint32_t>();
        }
    }
    return !a.id.empty() && !a.clip.empty() && a.time >= 0 && actors::actorIndex(a.model) >= 0 &&
           a.model != actors::actorNames[actors::guardianId];
}
} // namespace wild::render
