#pragma once
#include "world-controls.h"
#include <unordered_set>

namespace wild {
template <class Json, class Height> void readHudDefense(LiveHud &h, const Json &d, Height height) {
    d.at("unlocked").get_to(h.unlocked);
    d.at("enabled").get_to(h.enabled);
    d.at("capacity").get_to(h.capacity);
    d.at("cost").get_to(h.cost);
    h.seedPrices.fill(0);
    if (d.contains("seedPrices")) d.at("seedPrices").get_to(h.seedPrices);
    h.canCenter = d.at("canCenter");
    h.unservedCrate = d.value("unservedCrate",false);
    h.canWall = d.at("canWall");
    h.canBless = d.at("canBless");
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
    h.staffCenters.clear();
    if (d.contains("staffCenters")) targets("staffCenters", h.staffCenters);
    targets("beasts", h.beasts);
    targets("crops", h.crops);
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
