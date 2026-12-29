#pragma once
#include "world-frame.h"
#include "guardian-gesture-clock.h"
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
// References only live for one presentation. Use the same loaded, oriented
// mesh bounds as the camera. No extra geometry or campaign state.
struct SummonSite {
    const wild::CameraObstacles *catalog = nullptr;
    const std::vector<WorldItem> *items = nullptr;
    template<class Height>
    void clear(WorldActor &a, float tx, float tz, Height &heightAt) const {
        if (!catalog || !items || catalog->buildings.empty()) return;
        // At scale 2.4 the four baked spell clips extend at most .654 m
        // horizontally and 1.263 m below their origin, including feather motion.
        constexpr float radius=.74f, below=1.35f;
        auto safeY = [&](float x,float z,float y) {
            for (const auto &v : *items) {
                if (v.mesh.empty() || (v.mesh[0]!='u' && v.mesh[0]!='h')) continue;
                const auto it=catalog->buildings.find(v.mesh);
                if (it==catalog->buildings.end()) continue;
                const auto &b=it->second;
                const float top=v.y+v.scale*b.top+below;
                if (!(top>y) || !(b.top>0)) continue;
                const float dx=x-v.x, dz=z-v.z;
                const float w=b.x*v.scale*v.scaleX, d=b.z*v.scale;
                if (std::abs(dx)>w+d+radius || std::abs(dz)>w+d+radius) continue;
                const float c=std::cos(v.yaw), s=std::sin(v.yaw);
                const float u=std::max(0.f,std::abs(dx*c-dz*s)-w);
                const float t=std::max(0.f,std::abs(dx*s+dz*c)-d);
                if (u*u+t*t < radius*radius) y=top;
            }
            return y;
        };
        const float lifted=safeY(a.x,a.z,a.y);
        if (lifted==a.y) return;
        // Keep the original cast radius and favour the smallest change of
        // bearing. At an enclosed target rise over the original roof instead.
        constexpr float r=2.82842712f;
        constexpr float offsets[][2]={{0,r},{-r,0},{2,2},{-2,-2},{r,0},{0,-r},{2,-2}};
        for (auto &step : offsets) {
            const float x=tx+step[0], z=tz+step[1];
            float y;
            try { y=heightAt(x,z)+2.25f; }
            catch (...) { continue; }
            if (!std::isfinite(y) || safeY(x,z,y)!=y) continue;
            a.x=x; a.y=y; a.z=z;
            return;
        }
        a.y=lifted;
    }
};
// A false return leaves both outputs untouched. A successful empty projection
// resets both outputs and signals absence by actor.id.empty().
template <class Height>
bool readGuardianSummon(const nlohmann::json &gesture, double elapsed, Height heightAt, bool castActing,
                        WorldActor &actor, WorldEffect &effect, SummonSite site = {}) {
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
    const bool ritual = kind == "awakening";
    if (!ritual && kind != "shield" && kind != "growth" && kind != "multiply" && kind != "attack")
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
    if (!wild::guardian::gestureVisible(since, ritual)) {
        actor = WorldActor{};
        effect = WorldEffect{};
        return true;
    }
    WorldActor spirit;
    spirit.id = "summoned-guardian";
    spirit.model = "guardian";
    spirit.clip = ritual               ? "Spell_Awakening"
                  : kind == "shield"   ? "Spell_Shield"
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
    if (origin.is_null() && kind != "attack") site.clear(spirit, tx, tz, heightAt);
    spirit.yaw = std::atan2(tx - spirit.x, tz - spirit.z);
    if (!std::isfinite(spirit.yaw))
        return false;
    spirit.time = float(since);
    spirit.castActing = castActing;
    spirit.scale = 2.4f;
    WorldEffect cast{"cast-" + kind, spirit.x, spirit.y, spirit.z, 1.f, spirit.time, wild::guardian::gestureDuration, tx, ty, tz};
    if (ritual) {
        if (origin.is_null() || !coordinate(gesture,"yaw",spirit.yaw) ||
            !coordinate(gesture,"radius",cast.radius) || cast.radius < .8f || cast.radius > 1.8f ||
            !gesture.contains("arc")) return false;
        const auto &arc=gesture.at("arc");
        if (!coordinate(arc,"x",spirit.ritualX) || !coordinate(arc,"y",spirit.ritualY) ||
            !coordinate(arc,"z",spirit.ritualZ) || std::hypot(spirit.ritualX,spirit.ritualZ)>10.01f ||
            spirit.ritualY<0 || spirit.ritualY>6) return false;
        cast.duration=wild::guardian::ritualDuration;
        spirit.y+=.16f*std::sin(spirit.time*3.14159265f/cast.duration);
        cast.y=spirit.y;
    }
    actor = std::move(spirit);
    effect = std::move(cast);
    return true;
}
