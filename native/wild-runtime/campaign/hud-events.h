#pragma once
#include <json.hpp>
#include <cmath>
#include <string>
#include <unordered_set>

namespace wild::campaign::presentation {

// One-shot facts, outside the save and the replaceable visual snapshot.
// Critical damage is a first warning per structure per day, even after repair.
class HudEvents {
    using Json = nlohmann::json;
    std::unordered_set<std::string> warned;
    int day = 0;
  public:
    template<class Surface>
    void publish(Json &reply, Json &game, const Json &events, Surface surface) {
        const int today = game.at("day");
        if (today != day) {
            warned.clear();
            day = today;
        }
        Json out;
        if (auto payments = game.find("_commandPayments"); payments != game.end()) {
            // String on the wire so JS never rounds an integer settlement.
            for (const auto &amount : *payments) out["payments"].push_back(amount.dump());
            game.erase(payments);
        }
        for (const auto &event : events) {
            const auto &type = event.at("type");
            if (type == "SpellActivated") {
                const auto &kind = event.at("kind");
                if (kind == "growth" || kind == "multiply" || kind == "shield") out["spell"] = kind;
            }
            else if (type == "RaidSpawned") out["raid"] = true;
            else if (type == "NightStarted") out["nightfall"] = true;
            else if (type == "CampaignWon") out["victory"] = true;
            else if (type == "GameOver") out["defeat"] = true;
            else if (type == "Dawn" && event.at("result").is_null() && event.at("completedNights") > 0)
                out["dawn"] = event.at("completedNights");
            else if (type == "StructureRuined")
                out["collapse"] = event.value("structureKind", "") == "center" || (out.contains("collapse") && out.at("collapse") == true);
            else if (type == "StructureHit" && event.contains("structureHit")) {
                const auto &hit = event.at("structureHit");
                if (hit.at("hp") <= hit.value("criticalThreshold", hit.at("maxHp").get<double>() * .3) &&
                    warned.insert(event.at("targetId").get<std::string>()).second)
                    out["critical"] = true;
            } else if (type == "CropPlaced" || type == "PlacementCommitted" ||
                       type == "VillageFounded" || type == "WallChainBuilt") {
                const Json *point = event.contains("presentation") ? &event.at("presentation") : nullptr;
                if (!point && type == "CropPlaced") {
                    const auto &plants = game.at("plants");
                    for (auto i = plants.rbegin(); i != plants.rend(); ++i)
                        if (i->at("id") == event.at("targetId")) { point = &*i; break; }
                }
                if (!point) continue;
                const float x = point->at("x"), z = point->at("z"), ground = surface(x,z);
                if (std::isfinite(ground)) out["ring"] = Json::array({x, ground + .12f, z, type == "CropPlaced"});
            }
        }
        if (!out.is_null()) reply["hudFeedback"] = std::move(out);
    }
};
} // namespace wild::campaign::presentation
