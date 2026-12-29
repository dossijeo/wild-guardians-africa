#pragma once
#include <json.hpp>

namespace wild {
// Keep a manual choice until a real field transition. Refreshing a view,
// opening a menu or settling a ticket must not undo the player's choice.
class FieldSpeed {
    bool idle_ = false, allowed_ = false, manual_ = false;

  public:
    static bool idleField(const nlohmann::json &view) {
        // Never trust a stale positive hint over an actual raid or actor.
        return view.contains("idleField") && view.at("idleField") == true &&
               view.contains("raid") && view.at("raid") == false && view.contains("actors") &&
               view.at("actors").is_array() && view.at("actors").empty();
    }
    static bool allowed(const nlohmann::json &view) {
        return idleField(view) && view.contains("holdFastForward") && view.at("holdFastForward") == false;
    }
    void observe(const nlohmann::json &view) {
        const bool idle = idleField(view);
        if (idle != idle_) manual_ = false;
        idle_ = idle;
        allowed_ = allowed(view);
    }
    void selectManual() { manual_ = true; }
    bool automatic() const { return !manual_ && allowed_; }
    int resolve(int current, bool suspended) const {
        if (manual_) return current;
        return allowed_ && (!suspended || current == 5) ? 5 : 1;
    }
};
} // namespace wild
