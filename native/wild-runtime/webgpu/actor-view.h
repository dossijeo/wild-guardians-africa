#pragma once
#include "actor-catalog.h"
#include "../guardian-summon.h"
#include "../world-frame.h"
#include "../village-scene.h"
#include "../defense-view.h"
#include "../actor-publication.h"
#include "../animal-publication.h"
#include "../campaign-physics/palette-view.h"
#include "../campaign-physics/exit-view.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <charconv>
#include <limits>
#include <string>
#include <vector>
namespace wild::webgpu {
inline bool canonicalAnimalId(const std::string &id) noexcept {
    if (id.size() < 8 || id.compare(0, 7, "animal-") || id[7] == '0')
        return false;
    std::uint64_t value = 0;
    const char *begin = id.data() + 7, *end = id.data() + id.size();
    const auto parsed = std::from_chars(begin, end, value);
    return parsed.ec == std::errc{} && parsed.ptr == end && value != 0;
}
// Check optional stage directions before changing the observer or contact
// history. Invalid packets leave the last accepted view in place.
inline bool validVillage(const nlohmann::json &state, double elapsed) {
    auto number = [](const auto &v) { return v.is_number() && std::isfinite(v.template get<float>()); };
    if (const auto i = state.find("village"); i != state.end()) {
        if (!i->is_array() || i->size() > 24)
            return false;
        for (const auto &row : *i) {
            if (!row.is_array() || row.size() != 5 || !row[0].is_string() ||
                row[0].get_ref<const std::string &>().size() > 24 ||
                !number(row[1]) || !number(row[2]) || !number(row[3]) || !number(row[4]) ||
                row[3] < 0 || row[4] <= 0)
                return false;
        }
    }
    if (const auto i = state.find("rests"); i != state.end()) {
        if (!i->is_object())
            return false;
        for (const auto &r : *i)
            if (!r.is_array() || r.size() != 2 || !number(r[0]) || !number(r[1]) ||
                std::abs(r[0].get<float>()) > 1 || std::abs(r[1].get<float>()) > 1)
                return false;
    }
    if (const auto i = state.find("exchange"); i != state.end()) {
        if (!i->is_object() || !i->at("from").is_string() || !i->at("to").is_string() ||
            !number(i->at("at")) || i->at("at") < 0 || i->at("at") > elapsed ||
            (i->contains("affinity") && !number(i->at("affinity"))))
            return false;
    }
    return true;
}
struct ActorView {
    acting::VillageScene village;
    bool animateAnimals = false;
    double elapsed = 0;
    std::string session;
    std::vector<motion::LiveHit> hits, nextHits;
    std::vector<WorldActor> actors, next;
    std::vector<WorldEffect> effects, nextEffects;
    std::vector<std::string> ids;
    // Validated exits from this publication only; never carried into the next frame.
    std::vector<wild::campaign::ExitView> exits;
    template <class Height>
    bool build(const nlohmann::json &state, const std::vector<uint8_t> &binary, Height heightAt,
               bool previousDrawn = false, int speed = 1, bool paused = false) {
        try {
            if (!state.is_object() || !state.contains("actors") || !state.contains("elapsed") ||
                !state.at("elapsed").is_number())
                return false;
            const auto &rows = state.at("actors");
            const double elapsed = state.at("elapsed").get<double>();
            if (!rows.is_array() || !std::isfinite(elapsed) || elapsed < 0)
                return false;
            if (rows.size() > 10000 || !validVillage(state, elapsed))
                return false;
            std::size_t paletteBytes = 0;
            std::vector<wild::campaign::ExitView> newExits;
            std::vector<wild::campaign::PaletteView> physical;
            if (!wild::campaign::decodeExits(state, binary, paletteBytes, newExits) ||
                !wild::campaign::decodePalettes(state, binary, paletteBytes, physical))
                return false;
            const auto owners = state.find("impactOwners");
            if (owners != state.end()) {
                if (!owners->is_object() || !owners->contains("rows") || !owners->at("rows").is_array())
                    return false;
                for (const auto &owner : owners->at("rows")) {
                    if (!owner.is_object() || !owner.contains("id") || !owner.at("id").is_string() ||
                        !owner.contains("species") || !owner.at("species").is_string() ||
                        !owner.contains("phase") || !owner.at("phase").is_string() ||
                        !owner.contains("since") || !owner.at("since").is_number())
                        return false;
                    const auto &id = owner.at("id").get_ref<const std::string &>();
                    const auto &species = owner.at("species").get_ref<const std::string &>();
                    const auto &phase = owner.at("phase").get_ref<const std::string &>();
                    const double since = owner.at("since").get<double>();
                    if (!canonicalAnimalId(id) || !isAnimal(actorIndex(species)) ||
                        (phase != "falling" && phase != "rolling" && phase != "recovering") ||
                        !std::isfinite(since) || since < 0 || since > elapsed)
                        return false;
                }
            }
            std::string sessionId =
                owners != state.end() ? owners->value("session", std::string{}) : std::string{};
            const auto hud = state.find("hud");
            const bool enabled = !state.value("reducedMotion", false);
            const bool animate = render::animalActing(enabled, hud != state.end() && hud->is_object() &&
                                                      hud->value("raid", false), speed);
            nextHits.clear();
            next.clear();
            next.reserve(rows.size() + 1);
            ids.clear();
            ids.reserve(rows.size());
            for (const auto &row : rows) {
                WorldActor a;
                if (row.is_object()) {
                    if (!render::animalRow(row, elapsed, a, nextHits, animate)) return false;
                } else if (!render::actorRow(row, a)) {
                    return false;
                }
                ids.push_back(a.id);
                const bool owned = owners != state.end() &&
                                   std::any_of(owners->at("rows").begin(), owners->at("rows").end(),
                                               [&](const auto &owner) { return owner.at("id") == a.id; });
                if (owned) {
                    if (a.sampleId || a.id.rfind("animal-", 0) != 0)
                        return false;
                    auto p = std::find_if(physical.begin(), physical.end(),
                                          [&](const auto &v) { return v.id == a.id; });
                    if (p == physical.end())
                        continue; // Valid owner with omitted pose: never invent one.
                    if (p->species != a.model || std::abs(p->origin[1]) > std::numeric_limits<float>::max())
                        return false;
                    a.y = static_cast<float>(p->origin[1]);
                    a.yaw = 0;
                    a.bones = std::move(p->bones);
                } else {
                    a.y = heightAt(a.x, a.z) + .025f;
                    if (!std::isfinite(a.y))
                        continue;
                }
                next.push_back(std::move(a));
            }
            std::sort(ids.begin(), ids.end());
            if (std::adjacent_find(ids.begin(), ids.end()) != ids.end())
                return false;
            nextEffects.clear();
            const auto published = state.find("effects");
            if (published != state.end() && !readDefenseEffects(*published, heightAt, nextEffects))
                return false;
            const auto gesture = state.find("gesture");
            if (gesture != state.end()) {
                WorldActor actor;
                WorldEffect cast;
                if (!readGuardianSummon(*gesture, elapsed, heightAt, enabled && speed < 5, actor, cast))
                    return false;
                if (!actor.id.empty()) {
                    if (std::binary_search(ids.begin(), ids.end(), actor.id))
                        return false;
                    next.push_back(std::move(actor));
                    nextEffects.push_back(std::move(cast));
                }
            }
            // The browser coalesces updates before rendering. Bridge two displayed
            // publications only, never two worker messages waiting for a frame.
            const double span = elapsed - this->elapsed;
            const auto emotions = state.find("emotions");
            if (emotions != state.end() && !emotions->is_object())
                return false;
            if (hud != state.end() && hud->is_object()) {
                const bool raid = hud->value("raid", true);
                const bool hiring = state.value("hiring", false);
                paused = paused || state.value("paused", false);
                if (sessionId != session || span < 0)
                    village = {};
                village.present(state, elapsed, {raid, hiring, paused, enabled, speed},
                                {span, 0, previousDrawn && sessionId == session}, actors, next, nextEffects, heightAt);
            } else {
                village = {};
            }
            if (!wild::render::groundCrates(state, next, heightAt)) return false;
            animateAnimals = animate;
            effects.swap(nextEffects);
            actors.swap(next);
            hits.swap(nextHits);
            this->elapsed = elapsed;
            session = std::move(sessionId);
            exits.swap(newExits);
            return true;
        } catch (...) {
            return false;
        }
    }
};
} // namespace wild::webgpu
