#pragma once
#include "native-slot.h"
#include "raid-entry.h"
#include "shield.h"
#include "work-routes.h"

namespace wild::campaign {
// A reservation belongs to its world generation. Rebuild the live wave
// from the alarm boundary, after cargo and work have been relinquished.
// Only accepted orders and integer step cuts enter this short record.
class Encounter {
    using Json=nlohmann::json;
    Json origin,steps;
  public:
    void open(const Json &game) {
        origin=game;
        origin.erase("_commandEvents");
        origin.erase("workerNativeAuthorityCheckpoint");
        origin["wildSession"]=1;
        steps=Json::array();
    }
    void close() {
        origin=nullptr;
        steps=nullptr;
    }
    void moved(simtime::Tick micros) {
        if (micros) steps.push_back(micros);
    }
    void cast(const Json &input,const std::string &command) {
        Json order={{"action",input.at("action")},{"command",command}};
        for (auto k:{"x","z","targetId","attackView"}) if (input.contains(k)) order[k]=input.at(k);
        steps.push_back(std::move(order));
    }
    void save(Json &copy,const Json &gesture) const {
        if (origin.is_null()) throw std::logic_error("Missing alarm boundary");
        copy["wildEncounter"]={{"version",1},{"origin",origin},{"steps",steps},{"gesture",gesture}};
    }
    [[noreturn]] static void reject() { throw std::invalid_argument("Invalid combat checkpoint"); }
    Json load(Json &snapshot) {
        if (!nativeSlot(snapshot)) reject();
        auto &record=snapshot.at("wildEncounter");
        origin=std::move(record.at("origin"));
        steps=std::move(record.at("steps"));
        if (!nativeSlot(origin) || !origin.contains("wildSession") || workforce::present(origin,"raid") ||
            !origin.at("pauses").empty() || origin.at("elapsed")>snapshot.at("elapsed")) reject();
        return origin;
    }

    void restore(Json &game,const Json &saved,raids::Wave &wave,std::uint64_t &nextBody,raids::Wave::Flight flight) {
        const auto limit=simtime::ticks(saved.at("elapsed"));
        const bool daytime=saved.at("raid").at("daytime");
        for (const auto &w:game.at("workers"))
            if (w.at("status")!="home" && w.at("status")!="gone" &&
                (w.at("status")!="returning" || !w.value("seekingShelter",false))) reject();
        flight.routes.seekShelter(game,flight.arrivals);
        if (!wave.enter(game,daytime,nextBody)) reject();
        for (const auto &step:steps) {
            if (!workforce::present(game,"raid")) reject();
            if (step.is_number_integer()) {
                const auto dt=step.get<simtime::Tick>();
                const auto now=simtime::ticks(game.at("elapsed"));
                if (now>limit || dt<=0 || dt>limit-now ||
                    wave.advanceMicros(game,dt,nextBody,flight)!=dt) reject();
                continue;
            }
            if (!step.is_object() || !step.contains("command") || !step.at("command").is_string()) reject();
            const auto &id=step.at("command").get_ref<const std::string &>();
            if (step.at("action")=="shield") {
                if (!shield::cast(game,step,id)) reject();
            } else if (step.at("action")=="attack") {
                if (!wave.attack(game,step,id,flight)) reject();
            } else reject();
        }
        // Never publish reconstructed events. The next frame is a fresh
        // session, with the original physics, balances and pending actions.
        if (!workforce::present(game,"raid")) reject();
        for (auto key:{"raid","day","time","elapsed","rng","nextId","sequence","structures","workers",
                       "dayPlan","nightPlan","completedNights","suppressed","nativePowers","hiringPaidDay",
                       "plants","crates","tasks","ledger","commandIds","spells","cooldowns","events",
                       "biome","villages","culture","awakenings","guardianAttackStartedAt",
                       "seed","terrainVersion","wildEngineWorldVersion","eventPlan","people","postgame"}) {
            const auto a=game.find(key);
            const auto b=saved.find(key);
            if ((a==game.end())!=(b==saved.end()) || (a!=game.end() && *a!=*b)) reject();
        }
    }
};
} // namespace wild::campaign
