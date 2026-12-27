#pragma once
#include "world-frame.h"
#include <json.hpp>
#include <cmath>
#include <limits>
#include <string>
#include <utility>

namespace guardian_summon_detail {
inline bool number(const nlohmann::json &j, double &out) {
    if (!j.is_number())
        return false;
    out = j.get<double>();
    return std::isfinite(out);
}
inline bool coordinate(const nlohmann::json &object, const char *key, float &out) {
    if (!object.is_object() || !object.contains(key))
        return false;
    double n;
    if (!number(object.at(key), n) || std::abs(n) > double(std::numeric_limits<float>::max()))
        return false;
    out = static_cast<float>(n);
    return std::isfinite(out);
}
} // namespace guardian_summon_detail
// A false return leaves both outputs untouched. A successful empty projection
// resets both outputs and signals absence by actor.id.empty().
template <class Height>
bool readGuardianSummon(const nlohmann::json &gesture, double elapsed, Height heightAt, bool castActing,
                        WorldActor &actor, WorldEffect &effect) {
    using namespace guardian_summon_detail;
    if (!std::isfinite(elapsed))
        return false;
    if (gesture.is_null()) {
        actor = WorldActor{};
        effect = WorldEffect{};
        return true;
    }
    if (!gesture.is_object() || !gesture.contains("at") || !gesture.contains("kind") ||
        !gesture.contains("contact") || !gesture.contains("origin") || !gesture.at("kind").is_string())
        return false;
    double at;
    if (!number(gesture.at("at"), at))
        return false;
    const auto &kind = gesture.at("kind").get_ref<const std::string &>();
    if (kind != "shield" && kind != "growth" && kind != "multiply" && kind != "attack")
        return false;
    float tx, ty, tz, ox = 0, oy = 0, oz = 0;
    const auto &contact = gesture.at("contact");
    const auto &origin = gesture.at("origin");
    if (!coordinate(contact, "x", tx) || !coordinate(contact, "y", ty) || !coordinate(contact, "z", tz))
        return false;
    if (!origin.is_null() &&
        (!coordinate(origin, "x", ox) || !coordinate(origin, "y", oy) || !coordinate(origin, "z", oz)))
        return false;
    const double since = elapsed - at;
    if (!std::isfinite(since))
        return false;
    // A subtracted timestamp can round just below 2.2 in double while
    // both published float clocks have already reached the end.
    constexpr float duration = 2.2f;
    if (since < 0 || since >= duration || float(since) >= duration) {
        actor = WorldActor{};
        effect = WorldEffect{};
        return true;
    }
    WorldActor spirit;
    spirit.id = "summoned-guardian";
    spirit.model = "guardian";
    spirit.clip = kind == "shield"     ? "Spell_Shield"
                  : kind == "growth"   ? "Spell_Grow"
                  : kind == "multiply" ? "Spell_Multiply"
                                       : "Spell_Attack";
    spirit.x = origin.is_null() ? tx - 2.f : ox;
    spirit.z = origin.is_null() ? tz + 2.f : oz;
    if (!std::isfinite(spirit.x) || !std::isfinite(spirit.z))
        return false;
    spirit.y = origin.is_null() ? heightAt(spirit.x, spirit.z) + 2.25f : oy;
    if (!std::isfinite(spirit.y)) {
        actor = WorldActor{};
        effect = WorldEffect{};
        return true;
    }
    spirit.yaw = std::atan2(tx - spirit.x, tz - spirit.z);
    if (!std::isfinite(spirit.yaw))
        return false;
    spirit.time = float(since);
    spirit.castActing = castActing;
    spirit.scale = 2.4f;
    WorldEffect cast{"cast-" + kind, spirit.x, spirit.y, spirit.z, 1.f, spirit.time, duration, tx, ty, tz};
    actor = std::move(spirit);
    effect = std::move(cast);
    return true;
}
