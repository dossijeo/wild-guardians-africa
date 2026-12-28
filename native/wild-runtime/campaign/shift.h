#pragma once
#include "worker-view.h"
#include "campaign-draws.h"

namespace wild::campaign::workforce {
// Triggered when the daily shift starts, never when adding extra workers.
// Uses the same generated crop durations as the placement view.
inline double duration(const std::string &species) {
    static constexpr std::pair<const char *,double> crops[] = {
#include "crop-rules.inc"
    };
    for (auto [id, seconds] : crops) if (species == id) return seconds;
    throw std::invalid_argument("Unknown crop");
}

inline void publishEvent(Json &game, Json event) {
    auto &sequence = game.at("sequence");
    event["id"] = "event-" + std::to_string(sequence.get<std::uint64_t>());
    sequence = sequence.get<std::uint64_t>() + 1;
    event["simulationTime"] = game.at("elapsed");
    // The command collects the events of its committed draft only. History
    // is bounded independently and must never be replayed as live effects.
    if (auto batch=game.find("_commandEvents"); batch!=game.end()) batch->push_back(event);
    if (!game.contains("events")) return;
    auto &events = game.at("events");
    events.push_back(std::move(event));
    if (events.size() > 200) events.erase(events.begin());
}

inline void enqueueTask(Json &game, const std::string &center, const std::string &kind,
                        const std::string &target) {
    auto &id = game.at("nextId");
    auto &seq = game.at("sequence");
    game.at("tasks").push_back({{"id","task-"+std::to_string(id.get<std::uint64_t>())}, {"created",seq},
                                {"centerId",center}, {"kind",kind}, {"targetId",target}, {"workerId",nullptr},
                                {"blocked",false}});
    id = id.get<std::uint64_t>()+1;
    seq = seq.get<std::uint64_t>()+1;
}

// Both the growth boundary and a manual request can reach the same
// plant. Preserve the active task, including its worker and service time.
inline bool enqueueFieldOnce(Json &game,const Json &plant,const char *kind) {
    const auto &id=plant.at("id");
    for (const auto &task:game.at("tasks"))
        if (task.at("kind")==kind && task.at("targetId")==id) return false;
    enqueueTask(game,plant.at("centerId"),kind,id);
    return true;
}

inline void requestHarvest(Json &game, Json &plant) {
    if (plant.value("harvestRequested",false)) return;
    plant["harvestRequested"] = true;
    publishEvent(game, {{"type","HarvestRequested"},{"targetId",plant.at("id")},{"count",1},{"automatic",true}});
}

inline void rebuildTasks(Json &game) {
    std::unordered_set<std::string> committed;
    auto &workers = game.at("workers");
    for (auto &worker : workers) {
        if (worker.at("status") == "acting" && worker.at("contractDay") < game.at("day") &&
            present(worker,"taskId"))
            committed.insert(worker.at("taskId").get<std::string>());
        if (present(worker,"idleState") && worker.at("idleState").value("mode","") == "walk") {
            worker["path"] = nullptr;
            worker["destinationId"] = nullptr;
        }
        worker["idleState"] = nullptr;
        worker["running"] = false;
    }
    auto &tasks = game.at("tasks");
    Json kept = Json::array();
    std::unordered_map<std::string,std::string> owners;
    std::unordered_set<std::string> assigned;
    for (const auto &task : tasks) {
        const auto id = task.at("id").get<std::string>();
        if (!committed.count(id)) {
            if (task.at("kind")=="repair") {
                kept.push_back(task);
                kept.back()["workerId"]=nullptr;
            }
            continue;
        }
        kept.push_back(task);
        if (present(task,"workerId")) owners.emplace(id,task.at("workerId").get<std::string>());
        assigned.insert(task.at("kind").get<std::string>() + "/" + task.at("targetId").get<std::string>());
    }
    tasks.swap(kept);
    for (auto &worker : workers) {
        if (present(worker,"taskId")) {
            const auto it = owners.find(worker.at("taskId").get<std::string>());
            if (it != owners.end() && it->second == worker.at("id")) continue;
        }
        worker["taskId"] = nullptr;
        worker["taskApproach"] = nullptr;
        auto &status = worker.at("status");
        if (status == "walking" || status == "acting") status = "idle";
    }
    auto enqueue = [&](const std::string &center, const std::string &kind, const std::string &target) {
        if (!assigned.insert(kind + "/" + target).second) return;
        enqueueTask(game,center,kind,target);
    };
    std::unordered_map<std::string,const Json *> centers;
    for (const auto &c : game.at("structures"))
        if (c.at("kind") == "center" && c.at("status") == "intact")
            centers.emplace(c.at("id").get<std::string>(), &c);
    for (auto &plant : game.at("plants")) {
        if (!plant.at("alive").get<bool>() || present(plant,"blessing") || !present(plant,"centerId")) continue;
        const auto center = plant.at("centerId").get<std::string>();
        if (!centers.count(center)) continue;
        const auto id = plant.at("id").get<std::string>();
        const auto &water = plant.at("water");
        for (size_t i = 0; i < water.size(); ++i)
            if (water[i].at("status") == "due") {
                enqueue(center, i ? "water" : "initial", id);
                break;
            }
        if (plant.at("growth").get<double>() < duration(plant.at("species"))) continue;
        requestHarvest(game,plant);
        if (!present(game,"raid")) enqueue(center, "harvest", id);
    }
    for (const auto &crate : game.at("crates")) {
        if (present(crate,"delivered") || present(crate,"carrierId")) continue;
        std::string best;
        double distance = std::numeric_limits<double>::infinity();
        for (const auto &[id,c] : centers) {
            const double x = c->at("x").get<double>() - crate.at("x").get<double>();
            const double z = c->at("z").get<double>() - crate.at("z").get<double>();
            const double d = x*x + z*z;
            if (d < distance || (d == distance && id < best)) {
                distance = d;
                best = id;
            }
        }
        if (!best.empty()) enqueue(best, "crate", crate.at("id"));
    }
}

inline Json *dailyRecord(Json &game) {
    auto &a = game["awakenings"];
    if (a.is_object() && !a.value("enabled",true)) return nullptr;
    const int day = game.at("day");
    if (a.is_null())
        a = {{"version",1},{"progress",0},{"lastEvaluatedDay",day-1},{"total",0},{"destroyed",0},
             {"streak",0},{"history",Json::array()}};
    auto &today = a["current"];
    if (today.is_null() || today.at("day") < day) {
        a["lastEvaluatedDay"] = std::max(a.at("lastEvaluatedDay").get<int>(),day-1);
        today = {{"day",day},{"opportunity",0},{"productive",0},{"delivered",0},{"seedBasis",0},
                 {"wages",0},{"seeds",0},{"repairs",0},{"losses",0},{"cropValueLost",0},
                 {"exposed",0},{"threat",0},{"eventsCompleted",0},{"deliveryIds",Json::array()},
                 {"opportunityIds",Json::array()},{"lossIds",Json::array()},{"eventIds",Json::array()},
                 {"raidIds",Json::array()}};
    }
    return &today;
}

inline void post(Json &ledger,const std::string &id,std::int64_t amount) {
    const auto balance=coins(ledger);
    if (id.empty() || ledger.at("entries").contains(id) || amount < -balance ||
        amount > std::numeric_limits<std::int64_t>::max()-balance)
        throw std::logic_error("Invalid campaign transaction");
    ledger.at("balance")={{"n",std::to_string(balance+amount)},{"d","1"}};
    ledger.at("entries")[id]={{"n",std::to_string(amount)},{"d","1"}};
}

inline void charge(Json &draft,const std::string &id,std::int64_t cost) {
    if (cost<0 || contains(draft.at("commandIds"),id)) throw std::logic_error("Invalid campaign debit");
    post(draft.at("ledger"),id,-cost);
    draft.at("commandIds").push_back(id);
}

// The caller owns a draft of the confirmed campaign. No business rejection
// mutates it. Publish only after all roster, ledger and task updates succeed.
inline HireResult hire(Json &draft, const HireOrder &order, Terms terms) {
    Roster next;
    const auto status = plan(draft, order, terms, next);
    if (status != HireResult::accepted) return status;
    const auto cost = next.bill.cost;
    charge(draft,order.id,cost);
    draft.at("workers").swap(next.workers);
    draft.at("people").swap(next.people);
    draft.at("hiringSelection").swap(next.selection);
    draft.at("nextId") = next.nextId;
    Json event{{"type","HiringConfirmed"}, {"count",next.bill.count}, {"cost",cost}};
    if (order.additional) {
        event["additional"] = true;
        event["centerId"] = order.center;
    } else {
        draft.at("hiringPaidDay") = draft.at("day");
        draft.at("initialPreparation") = false;
        auto &pauses = draft.at("pauses");
        pauses.erase(std::remove(pauses.begin(),pauses.end(),"hiring"),pauses.end());
        rebuildTasks(draft);
        // Consume one campaign draw, exactly once, also after loading a save.
        Draws random{draft.at("rng").get<std::uint32_t>()};
        const double minutes=model::calendar::dayStartMinutes + random.next()*model::calendar::daySpanMinutes;
        draft.at("dayPlan") = {{"at",minutes/model::calendar::minutesPerSecond}, {"done",false}};
        draft.at("rng") = random.state;
        auto &step = draft.at("tutorial").at("step");
        if (step == "hire") step = "observe";
    }
    if (auto *today=dailyRecord(draft)) (*today)["wages"]=today->at("wages").get<std::int64_t>()+cost;
    publishEvent(draft, std::move(event));
    return status;
}
} // namespace wild::campaign::workforce
