#pragma once
#include <json.hpp>

namespace wild::campaign {
// The initial slot is written before the first simulation command. All later
// saves must carry the checkpoint of the authority that can restore them.
inline bool nativeSlot(const nlohmann::json &game) {
    if (!game.is_object()) return false;
    for (const char *key : {"villages", "structures", "workers", "plants"})
        if (!game.contains(key) || !game.at(key).is_array()) return false;
    for (const char *key : {"day", "elapsed", "time"})
        if (!game.contains(key) || !game.at(key).is_number()) return false;
    auto present=[&](const char *key) {
        const auto it=game.find(key);
        return it!=game.end() && !it->is_null();
    };
    if (!game.contains("saveVersion") || game.at("saveVersion")!=1 || present("result") || present("raid") ||
        present("workerPhysicsCheckpoint") || game.contains("workerNativeAuthorityCheckpoint")) return false;
    const auto &villages=game.at("villages");
    if (villages.empty()) return false;
    for (const auto &v:villages) {
        if (!v.contains("buildings") || !v.at("buildings").is_array() || v.at("buildings").empty() ||
            !v.contains("entry") || !v.at("entry").is_object()) return false;
    }
    if (game.contains("wildSession")) return game.at("wildSession")==1;
    return game.at("day")==1 && game.at("elapsed")==0 && game.at("time")==0 &&
           game.contains("initialPreparation") && game.at("initialPreparation")==true && game.at("structures").empty() &&
           game.at("workers").empty() && game.at("plants").empty();
}
} // namespace wild::campaign
