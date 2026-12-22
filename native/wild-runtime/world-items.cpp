#include "world-items-json.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <utility>
namespace {
using Json = nlohmann::json;

float growthFraction(const std::string &species, double seconds) {
    static const std::pair<const char *, double> rules[] = {
#include "crop-rules.inc"
    };
    for (const auto &[id, duration] : rules)
        if (id == species)
            return float(std::clamp(seconds / duration, 0., 1.));
    throw std::runtime_error("Unrecognized crop");
}

// Discrete meshes change at the center of the original growth transitions.
int stage(float growth) {
    constexpr float marks[] = {.065f, .27f, .53f, .78f, 1.f};
    int i = 0;
    while (i < 4 && growth >= marks[i] + .81f * (marks[i + 1] - marks[i]))
        ++i;
    return i + 1;
}
void populateParsed(WorldFrame &frame, const Json &state, bool includeVillages) {
    auto place = [&](const Json &at, std::string mesh, float radius, float scale = 1.f, float scaleX = 1.f) {
        const float x = at.at("x").get<float>(), z = at.at("z").get<float>();
        const float yaw = at.value("yaw", 0.f);
        if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(yaw) || !std::isfinite(scale) ||
            scale <= 0 || scale > 10 || !std::isfinite(scaleX) || scaleX <= 0 || scaleX > 10)
            throw std::runtime_error("Invalid object transform");
        if (std::abs(x - frame.x) > 150 || std::abs(z - frame.z) > 150)
            return;
        const float ground = frame.heightAt(x, z);
        if (!std::isfinite(ground))
            return;
        if (frame.items.size() >= 65536)
            throw std::runtime_error("Too many visible items");
        frame.items.push_back({std::move(mesh), x, ground + .012f, z, scale, yaw, radius, scaleX});
    };
    if (includeVillages)
        for (const auto &village : state.at("villages"))
            for (const auto &unit : village.at("buildings"))
                place(unit, "unit:" + unit.at("key").get<std::string>(),
                      std::clamp(unit.value("radius", 2.f), .1f, 12.f));
    for (const auto &s : state.at("structures")) {
        const auto kind = s.at("kind").get<std::string>();
        const bool ruined = s.at("status") == "ruined";
        if (kind == "center" && !ruined)
            place(s, "house:" + s.at("culture").get<std::string>(), 4.f);
        if (kind == "wall") {
            const bool damaged = s.at("hp").get<float>() <= .5f * s.at("maxHp").get<float>();
            const auto part = ruined                   ? "_destruido"
                              : s.value("gate", false) ? "_puerta"
                              : damaged                ? "_danado"
                                                       : "_intacto";
            const auto material = s.at("material").get<std::string>();
            const float size = !s.value("gate", false)                         ? 1.f
                               : material == "reforzado"                       ? 1.6f
                               : (material == "piedra" || material == "adobe") ? 1.4f
                                                                               : 1.f;
            place(s, "wall:" + material + part, 1.15f, size, s.value("baseScaleX", 1.f));
        }
    }
    for (const auto &p : state.at("plants")) {
        if (!p.at("alive").get<bool>())
            continue;
        const auto species = p.at("species").get<std::string>();
        const float fraction = growthFraction(species, p.at("growth").get<double>());
        place(p, "crop:" + species + ":" + std::to_string(stage(fraction)), .52f,
              std::clamp(fraction / .065f, .2f, 1.f));
    }
}
} // namespace
void populateWorld(WorldFrame &frame, const Campaign &game) {
    const auto state = Json::parse(game.snapshot);
    populateParsed(frame, state, true);
}
void populatePlacedWorld(WorldFrame &frame, const nlohmann::json &placed) {
    populateParsed(frame, placed, false);
}
