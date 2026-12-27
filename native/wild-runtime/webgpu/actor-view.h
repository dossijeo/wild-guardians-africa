#pragma once
#include "actor-catalog.h"
#include "../guardian-summon.h"
#include "../world-frame.h"
#include "../village-scene.h"
#include "../defense-view.h"
#include "../motion/live-hit.h"
#include "../motion/live-animal.h"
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
            nextHits.clear();
            next.clear();
            next.reserve(rows.size() + 1);
            ids.clear();
            ids.reserve(rows.size());
            for (const auto &row : rows) {
                WorldActor a;
                if (row.is_object()) {
                    if (!wild::motion::decodeLiveAnimal(row, elapsed, a))
                        return false;
                    if (row.contains("magicImpact")) {
                        motion::LiveHit hit{};
                        if (!motion::readLiveHit(row, a.sampleId, hit))
                            return false;
                        nextHits.push_back(hit);
                    } else {
                        const auto &status = row.at("status").get_ref<const std::string &>();
                        if (status == "entering")
                            a.stance = WorldActor::Stance::enter;
                        else if (status == "waiting")
                            a.stance = WorldActor::Stance::pause;
                        else if (status == "retreating")
                            a.stance = WorldActor::Stance::leave;
                    }
                } else if (row.is_array() && row.size() >= 7) {
                    if (!row[0].is_string() || !row[1].is_string() || !row[2].is_string())
                        return false;
                    a.id = row[0].get<std::string>();
                    a.model = row[1].get<std::string>();
                    a.clip = row[2].get<std::string>();
                    for (int i = 3; i <= 6; i++)
                        if (!row[i].is_number() || !std::isfinite(row[i].get<double>()) ||
                            std::abs(row[i].get<double>()) > std::numeric_limits<float>::max())
                            return false;
                    a.x = row[3].get<float>();
                    a.z = row[4].get<float>();
                    a.yaw = row[5].get<float>();
                    a.time = row[6].get<float>();
                    if (row.size() > 7) {
                        if (!row[7].is_number())
                            return false;
                        a.recoveryExit = row[7].get<float>();
                        if (!std::isfinite(a.recoveryExit) || a.recoveryExit < 0 || a.recoveryExit > 1)
                            return false;
                    }
                    if (a.id.rfind("worker-", 0) == 0) {
                        a.faceTraits = acting::faceTraits(row.size() > 8 && row[8].is_string()
                            ? row[8].get_ref<const std::string &>() : a.id);
                        if (row.size() > 9) {
                            if (!row[9].is_number_unsigned())
                                return false;
                            a.temperament = row[9].get<uint32_t>();
                        }
                    }
                } else
                    return false;
                if (a.id.empty() || a.clip.empty() || actorIndex(a.model) < 0 ||
                    a.model == actorNames[guardianId])
                    return false;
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
            const bool enabled = !state.value("reducedMotion", false);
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
            const auto hud = state.find("hud");
            const auto emotions = state.find("emotions");
            if (emotions != state.end() && !emotions->is_object())
                return false;
            if (hud != state.end() && hud->is_object()) {
                const bool raid = hud->value("raid", true);
                const bool hiring = state.value("hiring", false);
                paused = paused || state.value("paused", false);
                const bool active = !hiring && enabled && speed < 5;
                const bool bridge = active && !raid && previousDrawn && span >= 0 && span <= .25 && sessionId == session;
                const bool field = active && !raid && (gesture == state.end() || gesture->is_null());
                for (auto &row : next) {
                    if (speed >= 5 || !acting::worker(row))
                        continue;
                    if (bridge)
                        acting::projectWorkerTransition(row, actors, float(span));
                    row.blink = acting::blinkAt(row.faceTraits, elapsed);
                    row.load.field = field && acting::fieldTask(row);
                    acting::expressWork(row, raid);
                    if (emotions == state.end())
                        continue;
                    const auto mood = emotions->find(row.id);
                    if (mood == emotions->end())
                        continue;
                    if (!mood->is_array() || mood->size() != 4)
                        return false;
                    float value[4];
                    for (int i = 0; i < 4; ++i) {
                        const auto &unit = mood->at(i);
                        if (!unit.is_number_integer() || unit < 0 || unit > 255)
                            return false;
                        value[i] = unit.get<float>() / 255.f;
                    }
                    acting::applyMood(row, value[0], value[1], value[2], value[3], raid, elapsed, active);
                }
                if (sessionId != session || span < 0)
                    village = {};
                village.present(state, elapsed, {raid, hiring, paused, enabled, speed},
                                bridge && span > 0 && !paused, actors, next, nextEffects, heightAt);
            } else {
                village = {};
            }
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
