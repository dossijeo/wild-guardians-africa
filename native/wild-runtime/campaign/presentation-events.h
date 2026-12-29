#pragma once
#include "shift.h"
#include "../guardian-gesture-clock.h"

namespace wild::campaign::presentation {
using workforce::Json;

// Only a confirmed cast starts a gesture. Active crop bonuses survive a save,
// but historical events must never summon the guardian a second time.
template<class Height>
inline void updateGesture(Json &gesture,const Json &events,double now,Height heightAt) {
    for (const auto &event:events) {
        if ((event.at("type")=="BlessingRemoved" || event.at("type")=="BlessingDestroyed") &&
            !gesture.is_null() && gesture.at("kind")=="awakening" &&
            event.at("targetId")==gesture.at("targetId")) gesture=nullptr;
        if (event.at("type")!="SpellActivated") continue;
        const auto &p=event.at("presentation");
        Json contact=p.value("contact",Json(nullptr));
        if (contact.is_null()) {
            const float x=event.at("x"),z=event.at("z");
            const float y=heightAt(x,z);
            if (!std::isfinite(y)) continue;
            contact={{"x",x},{"y",y},{"z",z}};
        }
        gesture={{"kind",event.at("kind")},{"at",p.at("elapsed")},
                 {"origin",p.value("origin",Json(nullptr))},{"contact",std::move(contact)}};
    }
    if (!gesture.is_null() && !guardian::gestureVisible(now-gesture.at("at").get<double>(),
                                                      gesture.at("kind")=="awakening")) gesture=nullptr;
}

inline int dueAct(const Json &game) {
    if (game.at("result")=="defeat" || game.value("postgame",false)) return 0;
    const auto reached=std::min(10,game.at("completedNights").get<int>()/10);
    // Legacy saves predate chapters. Never replay a whole backlog on load.
    if (!workforce::present(game,"cinematicSeenAct")) return 0;
    const int seen=game.at("cinematicSeenAct");
    if (seen>=reached) return 0;
    if (reached==10) return game.at("result")=="victory"?10:0;
    return workforce::contains(game.at("pauses"),"hiring")?seen+1:0;
}

inline bool cinematic(Json &game,const Json &input) {
    const auto &act=input.at("act");
    if (!act.is_number_integer() || act<1 || act>10 || act!=dueAct(game)) return false;
    auto &pauses=game.at("pauses");
    auto pause=std::find(pauses.begin(),pauses.end(),"campaign-cinematic");
    if (input.at("action")=="cinematicStart") {
        if (pause==pauses.end()) pauses.push_back("campaign-cinematic");
    } else {
        if (pause==pauses.end()) return false;
        pauses.erase(pause);
        game["cinematicSeenAct"]=act;
    }
    return true;
}

inline int dawnVariant(const Json &game) {
    if (!workforce::present(game,"awakenings")) return 0;
    const auto &history=game.at("awakenings").at("history");
    if (history.empty()) return 0;
    const auto &summary=history.back();
    if (!workforce::present(summary,"facts") || summary.at("day")!=game.at("completedNights")) return 0;
    const auto &facts=summary.at("facts");
    const double losses=facts.at("losses"),exposed=facts.at("exposed");
    if (losses>=2 || (losses>0 && losses*4>=exposed)) return 2;
    if (exposed>0 && facts.at("threat")>=1 && losses==0 && summary.at("defense")>0) return 3;
    return summary.at("positive")>=18?4:1;
}

inline const char *cue(const Json &event) {
    const auto &kind=event.at("type");
    if (kind=="RaidSpawned") return "game_attack_alert";
    if (kind=="RaidEnded") return "game_attack_over";
    if (kind=="CropPlaced") return "ui_buy";
    if (kind=="CropPicked") return "farm_crop_to_crate";
    if (kind=="CrateDelivered") return "eco_crop_sold";
    if (kind=="CrateDropped") return "farm_crate_move";
    if (kind=="HarvestRequested" && !event.value("automatic",false)) return "ui_click";
    if (kind=="SpellActivated" || kind=="BlessingApplied") return "spirit_power_activate";
    if (kind=="GuardianMagicHit") return "beast_take_damage";
    if (kind=="RepairApplied") return "build_repair";
    return nullptr;
}

inline void publish(Json &reply,const Json &game,const Json &events,std::uint64_t sequence,bool starting,bool music) {
    auto &cues=reply["cues"]=Json::array();
    auto facts=Json::array();
    if (!starting) for (const auto &event:events) {
        if (const auto *name=cue(event); name && !workforce::contains(cues,name)) cues.push_back(name);
        if (!music) continue;
        const auto &type=event.at("type");
        int value=0;
        auto id=event.at("id").get<std::string>();
        if (type=="RaidSpawned" || type=="RaidWaveSpawned") {
            const auto &raid=event.at("raidFacts");
            id=raid.at("id").get<std::string>();
            if (type=="RaidWaveSpawned") id+=":"+std::to_string(raid.at("waveIndex").get<int>());
        } else if (type=="VillageFounded") id=event.value("targetId",id);
        else if (type=="Dawn") value=dawnVariant(game);
        else if (type=="AgriculturalEventApplied") {
            const auto &kind=event.at("kind");
            if (!event.at("targets").empty()) {
                if (kind=="favorable" || kind=="fertile" || kind=="season") value=1;
                if (kind=="frost" || kind=="plague") value=-1;
            }
        } else if (type!="NightStarted" && type!="RaidEnded" && type!="BlessingThreatened" &&
                   type!="BlessingDestroyed" && type!="AwakeningReady" && type!="BlessingApplied" &&
                   type!="CampaignWon" && type!="GameOver" && type!="PostgameStarted") continue;
        facts.push_back(Json::array({type,id,value}));
    }
    if (!music) return;
    const auto *a=workforce::present(game,"awakenings")?&game.at("awakenings"):nullptr;
    reply["music"]={{"sequence",sequence},{"starting",starting},{"facts",std::move(facts)},
        {"postgame",game.value("postgame",false)},{"blessed",a && a->value("total",0)>0},
        {"ready",a && a->value("progress",0.)>=workforce::model::blessing.maximum},{"act",dueAct(game)}};
}
} // namespace wild::campaign::presentation
