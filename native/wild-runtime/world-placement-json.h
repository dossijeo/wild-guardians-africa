#pragma once
#include "world-placement.h"
#include "crop-pose.h"
#include "campaign/crop-growth.h"
#include "world-gate.h"
#include "../../src/world/wild-engine/spatial-worker-session.h"
#include "../../src/world/wild-engine/spatial-gate-mechanisms-native.h"
#include <json.hpp>
#include "receiver-art.h"
#include <algorithm>
#include <cmath>
#include <iterator>
#include <string>
#include <utility>
#include <vector>
namespace wild {
namespace placement_detail {
using Json = nlohmann::json;
inline const Json *field(const Json &v, const char *name) {
    if (!v.is_object())
        return nullptr;
    auto i = v.find(name);
    return i == v.end() ? nullptr : &*i;
}
inline bool text(const Json &v, const char *name, std::string &out) {
    const auto *p = field(v, name);
    if (!p || !p->is_string())
        return false;
    out = p->get<std::string>();
    return true;
}
inline bool number(const Json &v, const char *name, double &out) {
    const auto *p = field(v, name);
    if (!p || !p->is_number())
        return false;
    out = p->get<double>();
    return std::isfinite(out);
}
inline bool optionalNumber(const Json &v, const char *name, double fallback, double &out) {
    const auto *p = field(v, name);
    if (!p) {
        out = fallback;
        return true;
    }
    if (!p->is_number())
        return false;
    out = p->get<double>();
    return std::isfinite(out);
}
inline bool optionalBool(const Json &v, const char *name, bool fallback, bool &out) {
    const auto *p = field(v, name);
    if (!p) {
        out = fallback;
        return true;
    }
    if (!p->is_boolean())
        return false;
    out = p->get<bool>();
    return true;
}
inline bool fraction(const std::string &species, double seconds, float &out) {
    const auto duration = campaign::growthSeconds(species);
    if (duration <= 0.) return false;
    out = float(std::clamp(seconds / duration, 0., 1.));
    return true;
}
} // namespace placement_detail
// Invalid data leaves out untouched. Unresident ground omits only that item.
// Memory allocation failures are outside the invalid-data contract.
template <class Height>
bool placeWorld(std::vector<WorldItem> &out, const nlohmann::json &state, bool includeVillages, float focusX,
                float focusZ, Height heightAt) {
    using namespace placement_detail;
    if (!state.is_object() || !std::isfinite(focusX) || !std::isfinite(focusZ) || out.size() > 65536)
        return false;
    const auto *structures = field(state, "structures"), *plants = field(state, "plants"),
               *villages = field(state, "villages");
    if (!structures || !structures->is_array() || !plants || !plants->is_array() ||
        (includeVillages && (!villages || !villages->is_array())))
        return false;
    // Reuse the caller's capacity across live updates. Discard only the new suffix on failure.
    struct Rollback {
        std::vector<WorldItem> &items;
        size_t keep;
        ~Rollback() { items.resize(keep); }
    } rollback{out, out.size()};
    auto place = [&](const Json &a, std::string mesh, float radius, float scale = 1.f, float scaleX = 1.f) {
        double xd, zd, yd;
        if (!number(a, "x", xd) || !number(a, "z", zd) || !optionalNumber(a, "yaw", 0, yd))
            return false;
        const float x = float(xd), z = float(zd), yaw = float(yd);
        if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(yaw) || !std::isfinite(radius) ||
            !std::isfinite(scale) || scale <= 0 || scale > 10 || !std::isfinite(scaleX) || scaleX <= 0 ||
            scaleX > 10)
            return false;
        if (std::abs(x - focusX) > 150 || std::abs(z - focusZ) > 150)
            return true;
        const float ground = heightAt(x, z);
        if (!std::isfinite(ground))
            return true;
        if (out.size() >= 65536)
            return false;
        out.push_back({std::move(mesh), x, ground + .012f, z, scale, yaw, radius, scaleX});
        return true;
    };
    auto buildings = [&](const Json &rows) {
        if (!rows.is_array()) return false;
        for (const auto &unit : rows) {
            std::string key;
            double radius;
            if (!text(unit,"key",key) || !optionalNumber(unit,"radius",2,radius) ||
                !place(unit,"unit:"+key,std::clamp(float(radius),.1f,12.f))) return false;
        }
        return true;
    };
    if (const auto *layout=field(state,"villageLayout")) {
        if (layout->empty() || !buildings(*layout)) return false;
    } else if (includeVillages) {
        for (const auto &v : *villages) {
            const auto *units=field(v,"buildings");
            if (!units || !buildings(*units)) return false;
        }
    }
    for (const auto &s : *structures) {
        std::string kind, status;
        if (!text(s, "kind", kind) || !text(s, "status", status))
            return false;
        const bool ruined = status == "ruined";
        if (kind == "center" && !ruined) {
            const auto prior=out.size();
            std::string culture;
            if (!text(s, "culture", culture) || !place(s, "house:" + culture, 4.f))
                return false;
            if (status=="collapsing" && out.size()>prior) {
                double descent;
                if (!optionalNumber(s,"descent",0,descent) || descent<0 || descent>1) return false;
                out.back().y-=float(descent)*receiver::house(culture).roof;
            }
        }
        if (kind == "wall") {
            double hp, maxHp, xscale;
            bool gate;
            std::string material;
            if (!number(s, "hp", hp) || !number(s, "maxHp", maxHp) || !optionalBool(s, "gate", false, gate) ||
                !text(s, "material", material) || !optionalNumber(s, "baseScaleX", 1, xscale))
                return false;
            const bool damaged = float(hp) <= .5f * float(maxHp);
            const char *part = ruined ? "_destruido" : gate ? "_puerta" : damaged ? "_danado" : "_intacto";
            const float size = !gate                                           ? 1.f
                               : material == "reforzado"                       ? 1.6f
                               : (material == "piedra" || material == "adobe") ? 1.4f
                                                                               : 1.f;
            const auto prior = out.size();
            if (!place(s, "wall:" + material + part, 1.15f, size, float(xscale)))
                return false;
            const int model = gate && !ruined ? gateModel(material) : 0;
            if (model && out.size() > prior) {
                double travel;
                if (!optionalNumber(s, "gateTravel", 0, travel) || travel < 0 ||
                    travel > spatial::gateTravelMicros || out.size() >= 65536)
                    return false;
                // Both parts share the frame's floor sample, including on slopes.
                // Keep the pivot stationary under the original local width scale.
                auto panel = out.back();
                panel.mesh += "_hoja";
                const auto &joint = gateMeshModels[model-1];
                const float hx = float(joint.hx) * panel.scale * panel.scaleX;
                const float hz = float(joint.hz) * panel.scale;
                const float yaw = panel.yaw;
                panel.yaw -= float(travel / spatial::gateTravelMicros * 1.5707963267948966);
                const float dc = std::cos(yaw) - std::cos(panel.yaw);
                const float ds = std::sin(yaw) - std::sin(panel.yaw);
                panel.x += hx * dc + hz * ds;
                panel.z += hz * dc - hx * ds;
                out.push_back(std::move(panel));
            }
        }
    }
    for (const auto &p : *plants) {
        const auto *alive = field(p, "alive");
        if (!alive || !alive->is_boolean())
            return false;
        if (!alive->get<bool>())
            continue;
        std::string species;
        double growth;
        float g;
        if (!text(p, "species", species) || !number(p, "growth", growth) || !fraction(species, growth, g))
            return false;
        const auto id = std::find(std::begin(render::cropIds), std::end(render::cropIds), species);
        if (id == std::end(render::cropIds)) return false;
        const auto pose = render::cropPose(unsigned(id - render::cropIds), growth, campaign::growthSeconds(species));
        const auto before = out.size();
        if (!place(p, "crop:" + species + (pose.bridge ? ":b" : ":") + std::to_string(pose.stage),
                   .52f, std::clamp(g / .065f, .2f, 1.f))) return false;
        if (out.size() != before) out.back().cropPose = pose.key;
    }
    rollback.keep = out.size();
    return true;
}
} // namespace wild
