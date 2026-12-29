#pragma once
#include "world-controls.h"
#include <unordered_set>

namespace wild {
template <class Json> void readHudSchedule(LiveHud &h, const Json &state) {
    const bool suggest = state.value("suggestPlanting", false);
    const auto clock = state.find("dayClock");
    HudClock calendar;
    if (clock != state.end()) {
        if (!clock->is_array() || clock->size() != 2 || !clock->at(0).is_number_integer() ||
            !clock->at(1).is_number_integer() || clock->at(0) < 0 || clock->at(0) >= 1440 ||
            clock->at(1) <= 0 || clock->at(1) > std::numeric_limits<int>::max())
            throw std::invalid_argument("Invalid day clock");
        calendar = {clock->at(0).template get<int>(), clock->at(1).template get<int>()};
    }

    using namespace campaign::workforce;
    const auto it = state.find("shiftEnds");
    if (it == state.end()) {
        h.suggestPlanting = suggest;
        h.dayClock = calendar;
        h.shiftEnds = referenceShifts;
        return;
    }
    if (!it->is_array() || it->size() != 2) throw std::invalid_argument("Invalid shift schedule");
    for (const auto &end : *it)
        if (!end.is_number_integer() || end <= 0 || end > std::numeric_limits<int>::max())
            throw std::invalid_argument("Invalid shift end");
    const auto shifts = it->template get<ShiftEnds>();
    if (!invoicePeriod(shifts)) throw std::invalid_argument("Invalid shift period");
    h.suggestPlanting = suggest;
    h.dayClock = calendar;
    h.shiftEnds = shifts;
}

template <class Json, class Height> void readHudDefense(LiveHud &h, const Json &d, Height height) {
    d.at("unlocked").get_to(h.unlocked);
    d.at("enabled").get_to(h.enabled);
    d.at("capacity").get_to(h.capacity);
    d.at("cost").get_to(h.cost);
    h.seedPrices.fill(0);
    if (d.contains("seedPrices")) d.at("seedPrices").get_to(h.seedPrices);
    h.raidWave = d.value("waveIndex", -1);
    h.canCenter = d.at("canCenter");
    h.unservedCrate = d.value("unservedCrate",false);
    h.canWall = d.at("canWall");
    h.canBless = d.at("canBless");
    h.blessingTerms.reset();
    if (h.canBless && d.contains("blessingTerms")) {
        const auto &t=d.at("blessingTerms");
        h.blessingTerms=LiveHud::BlessingTerms{t.at("growth"),t.at("harvest"),t.at("wall"),t.at("neighbor")};
    }
    h.cooldown = d.at("cooldown");
    auto targets = [&](const char *name, std::vector<LiveTarget> &list, bool refund = false) {
        list.clear();
        for (const auto &row : d.at(name)) {
            LiveTarget t;
            t.id = row.at(0);
            t.x = row.at(1);
            t.z = row.at(2);
            t.y = height(t.x, t.z);
            t.radius = row.at(3);
            t.eligible = row.at(4);
            if (refund) {
                t.refund = row.at(5);
                t.blessed = row.at(6);
                if (t.refund < 0) continue;
            }
            if (std::isfinite(t.y))
                list.push_back(std::move(t));
        }
    };
    h.extraReserve=d.value("extraReserve",0);
    if (d.contains("settlement")) {
        const auto &offer=d.at("settlement");
        const auto cost=offer.at("cost").template get<std::int64_t>();
        const auto culture=offer.at("culture").template get<std::string>();
        if (h.settlementCost!=cost || h.settlementCulture!=culture) h.proposal={};
        h.settlementCost=cost;
        h.settlementCulture=culture;
        if (offer.contains("quote")) {
            const auto &q=offer.at("quote");
            auto &p=h.proposal;
            p={};
            p.x=q.at("x"); p.z=q.at("z");
            p.received=true;
            p.valid=q.at("valid");
            p.affordable=q.at("affordable");
            p.needsCenter=q.at("needsCenter");
            if (p.valid) {
                for (const auto &row:q.at("buildings")) {
                    const float x=row.at(0), z=row.at(1), radius=row.at(2);
                    const float y=height(x,z);
                    if (std::isfinite(y)) p.markers.push_back({"aim",x,y,z,radius});
                }
            }
        }
    } else {
        h.settlementCost=0;
        h.settlementCulture.clear();
        h.proposal={};
    }
    h.staffCenters.clear();
    if (d.contains("staffCenters")) targets("staffCenters", h.staffCenters);
    targets("beasts", h.beasts);
    targets("crops", h.crops);
    h.wood.clear();
    if (d.contains("wood")) targets("wood",h.wood);
    h.field.read(d,h.extra);
    h.harvest.clear();
    if (d.contains("harvest")) {
        const auto ids=d.at("harvest").template get<std::unordered_set<std::string>>();
        for (const auto &crop : h.crops)
            if (crop.eligible && ids.count(crop.id)) h.harvest.push_back(crop);
    }
    targets("blessings", h.blessings);
    h.removals.clear();
    if (h.canWall && d.contains("removals")) targets("removals", h.removals, true);
    // Older producers lack both fields; never retain a prior repair target.
    h.canRepair = false;
    h.repairs.clear();
    if (d.contains("canRepair") && d.contains("repairs")) {
        h.canRepair = d.at("canRepair");
        targets("repairs", h.repairs);
    }
}
} // namespace wild
