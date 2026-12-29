#pragma once
#include "workforce.h"
#include <json.hpp>
#include <unordered_map>
#include <unordered_set>

namespace wild::campaign::workforce {
using Json = nlohmann::json;

struct Terms {
    int young, older;
    double dailyRun;
    ShiftEnds ends = referenceShifts;
};

enum class HireResult { accepted, duplicate, unavailable, closedCenter, empty, expired, insufficient };
struct HireOrder {
    std::string id;
    Crew selection;
    bool additional;
    std::string center;
};

inline bool present(const Json &object, const char *key) {
    auto field = object.find(key);
    return field != object.end() && !field->is_null() && *field != false;
}

inline const Json &entrance(const Json &game,const Json &w) {
    for (const auto &v:game.at("villages"))
        if (v.at("id")==w.at("villageId")) return present(v,"entry")?v.at("entry"):v;
    throw std::logic_error("Unknown home village");
}

inline bool contains(const Json &list, const std::string &key) {
    return std::find(list.begin(), list.end(), key) != list.end();
}

// Balances settle in whole coins. Do not silently truncate an imported fraction.
inline std::int64_t coins(const Json &ledger) {
    const auto &amount = ledger.at("balance");
    const auto &text = amount.at("n").get_ref<const std::string &>();
    std::int64_t value = 0;
    auto parsed = std::from_chars(text.data(), text.data() + text.size(), value);
    if (amount.at("d") != "1" || parsed.ec != std::errc{} || parsed.ptr != text.data() + text.size() || value < 0)
        throw std::invalid_argument("Invalid settled balance");
    return value;
}

struct Roster {
    std::uint64_t nextId = 0;
    Json workers = Json::array(), people = Json::array(), selection = Json::object();
    Quote bill;
};

inline HireResult plan(const Json &game, const HireOrder &order, Terms terms, Roster &out) {
    const auto &ledger = game.at("ledger");
    const auto &pauses = game.at("pauses");
    const int day = game.at("day");
    const bool paid = game.at("hiringPaidDay") == day;
    if (order.id.empty()) throw std::invalid_argument("Missing hiring identity");
    if (contains(game.at("commandIds"), order.id) || ledger.at("entries").contains(order.id) ||
        (!order.additional && paid)) return HireResult::duplicate;
    const double time = order.additional ? game.at("time").get<double>() : 0.;
    if (order.additional) {
        if (!paid || present(game,"raid") || present(game,"result") || time >= std::max(terms.ends[0],terms.ends[1])) return HireResult::unavailable;
        for (const auto &p : pauses)
            if (p != "menu" && p != "tutorial-action") return HireResult::unavailable;
    } else if (!contains(pauses, "hiring")) return HireResult::unavailable;

    std::vector<Center> centers;
    std::unordered_map<std::string, size_t> byId;
    std::unordered_map<std::string, std::string> home;
    for (const auto &c : game.at("structures")) {
        if (c.at("kind") != "center" || c.at("status") != "intact") continue;
        const auto id = c.at("id").get<std::string>();
        if (!byId.emplace(id, centers.size()).second) throw std::invalid_argument("Repeated center");
        centers.push_back({id, c.at("created"), 0});
        if (present(c,"villageId")) home.emplace(id, c.at("villageId").get<std::string>());
    }
    if (centers.empty()) return HireResult::closedCenter;
    if (order.additional && !byId.count(order.center)) return HireResult::closedCenter;
    Roster next;
    next.bill = quote(order.selection, terms.young, terms.older, time, terms.ends);
    if (!next.bill.count) return HireResult::empty;
    if (next.bill.ended) return HireResult::expired;
    if (coins(ledger) < next.bill.cost) return HireResult::insufficient;
    std::vector<Assignment> rows;
    if (order.additional) {
        rows.push_back({order.center, order.selection});
    } else {
        for (const auto &p : game.at("plants")) {
            if (!p.at("alive").get<bool>() || present(p, "blessing") || !present(p, "centerId")) continue;
            const auto it = byId.find(p.at("centerId").get_ref<const std::string &>());
            if (it != byId.end()) ++centers[it->second].plants;
        }
        rows = assign(std::move(centers), order.selection);
    }

    std::unordered_set<std::string> reserved;
    for (const auto &worker : game.at("workers")) {
        if (!order.additional) {
            const int contract = present(worker,"contractDay") ? worker.at("contractDay").get<int>() :
                present(game,"hiringPaidDay") ? game.at("hiringPaidDay").get<int>() : day-1;
            if (contract >= day || worker.at("status") == "home") continue;
            next.workers.push_back(worker);
            next.workers.back()["contractDay"] = contract;
        } else next.workers.push_back(worker);
        reserved.insert(worker.at("personId").get<std::string>());
    }
    // Preserve the saved order within a profile. A returning worker can still
    // be finishing yesterday's task and must not be hired a second time.
    next.nextId = game.at("nextId");
    next.people = game.at("people");
    std::array<std::vector<size_t>,4> pool;
    std::array<size_t,4> used{};
    for (size_t i = 0; i < next.people.size(); ++i) {
        const auto &person = next.people[i];
        if (reserved.count(person.at("id").get_ref<const std::string &>())) continue;
        for (int p : allocationOrder)
            if (person.at("profile") == names[p]) pool[p].push_back(i);
    }
    const auto &villages = game.at("villages");
    for (const auto &row : rows) {
        const Json *village = &villages.at(0);
        const auto site = home.find(row.center);
        if (site != home.end())
            for (const auto &v : villages)
                if (v.at("id") == site->second) { village = &v; break; }
        const auto &entry = present(*village,"entry") ? village->at("entry") : *village;
        for (int p : allocationOrder) for (int i = 0; i < row.crew[p]; ++i) {
            size_t index;
            if (used[p] < pool[p].size()) index = pool[p][used[p]++];
            else {
                index = next.people.size();
                next.people.push_back({{"id","person-"+std::to_string(next.nextId++)},
                                       {"profile",names[p]}, {"recoveryUntil",0}});
            }
            const auto &person = next.people[index];
            next.workers.push_back({
                {"id","worker-"+std::to_string(next.nextId++)}, {"profile",names[p]}, {"personId",person.at("id")},
                {"contractDay",day}, {"centerId",row.center.empty() ? Json(nullptr) : Json(row.center)},
                {"villageId",village->at("id")}, {"x",entry.at("x")}, {"z",entry.at("z")},
                {"heading",0}, {"runPhase",0}, {"walkPhase",0}, {"carryPhase",0},
                {"status",row.center.empty() ? "waiting" : "arriving"}, {"taskId",nullptr},
                {"crateId",nullptr}, {"path",nullptr}, {"hits",0}, {"incapacitated",false},
                {"recovering",day <= person.at("recoveryUntil").get<int>()}, {"runRemaining",terms.dailyRun},
                {"actionRemaining",0}
            });
        }
    }
    for (int p : allocationOrder) {
        const int before = order.additional ? game.at("hiringSelection").value(names[p],0) : 0;
        next.selection[names[p]] = before + order.selection[p];
    }
    out = std::move(next);
    return HireResult::accepted;
}
} // namespace wild::campaign::workforce
