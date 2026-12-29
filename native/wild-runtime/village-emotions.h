#pragma once
#include <json.hpp>
#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace wild::social {
// Presentation history belongs to the confirmed campaign, never to a draw call.
class Emotions {
    using Json = nlohmann::json;
    static constexpr double never = -std::numeric_limits<double>::infinity();
    struct Memory {
        double fatigue = 0, joy = never, worry = never, relief = never, strength = 0;
        bool exposed = false, seen = false;
    };
    std::unordered_map<std::string, Memory> memory;
    double last = never;

    static const Json &field(const Json &row, const char *key) {
        static const Json absent;
        const auto it = row.find(key);
        return it == row.end() ? absent : *it;
    }
    static bool truth(const Json &value) {
        if (value.is_null()) return false;
        if (value.is_boolean()) return value.get<bool>();
        if (value.is_number()) return value.get<double>() != 0;
        if (value.is_string()) return !value.get_ref<const std::string &>().empty();
        return true;
    }
    static const std::string &person(const Json &row) {
        const auto &id = field(row, "personId");
        return (id.is_string() ? id : row.at("id")).get_ref<const std::string &>();
    }
    static double ease(double value) {
        const double t = std::clamp(value, 0., 1.);
        return t*t*(3-2*t);
    }
    static double pulse(double t, double duration) {
        return t >= duration || t <= 0 ? 0 : ease(t/.36)*ease((duration-t)/(duration*.7));
    }
    static int channel(double value) { return int(std::round(value*255)); }

  public:
    template<class Bonds>
    void update(const Json &state, const Json &events, const Bonds &bonds, Json &out) {
        const double now = state.at("elapsed").get<double>();
        const double delta = last == never ? 0 : now-last;
        last = now;
        const bool ended = truth(field(state, "result"));
        if (delta < 0 || ended) memory.clear();
        if (ended) return;
        const auto &workers = field(state, "workers");
        const auto &pauses = field(state, "pauses");
        const double dt = delta > 0 && delta <= .25 && pauses.empty() ? delta : 0.;
        const bool raid = truth(field(state, "raid"));
        bool safe = false;
        // These views borrow event IDs only for this observation.
        std::vector<std::string_view> happy, injured;
        for (const auto &event : events) {
            const auto &kind = field(event, "type");
            const bool reward = kind == "CropPicked" || kind == "CrateDelivered";
            if (reward || kind == "WorkerHit" || kind == "WorkerIncapacitated") {
                const auto &id = field(event, reward ? "workerId" : "targetId");
                if (id.is_string()) (reward ? happy : injured).emplace_back(id.get_ref<const std::string &>());
            } else if (kind == "RaidEnded") safe = true;
        }
        // Keep the first eight casualties in worker order, including off-duty victims.
        std::array<const Json *, 8> casualties;
        unsigned count = 0;
        if (!injured.empty()) for (const auto &w : workers) {
            const std::string_view id = w.at("id").get_ref<const std::string &>();
            if (std::find(injured.begin(), injured.end(), id) == injured.end()) continue;
            casualties[count++] = &w;
            if (count == casualties.size()) break;
        }
        Json *rows = nullptr;
        for (const auto &w : workers) {
            const auto &status = field(w, "status");
            if (status == "home" || status == "gone") continue;
            const auto &id = person(w);
            const auto &worker = w.at("id").get_ref<const std::string &>();
            auto &m = memory[id];
            m.seen = true;
            const bool busy = !truth(field(w, "gateWaiting")) && (status == "acting" || status == "carrying");
            const bool resting = status == "idle" || status == "waiting";
            m.fatigue = std::clamp(m.fatigue + dt*(busy ? 1./34 : resting ? -1./14 : -1./70), 0., 1.);
            if (raid) {
                m.joy = m.relief = never;
                m.exposed = true;
            } else if (safe && m.exposed) {
                m.relief = now;
                m.exposed = false;
            }
            // Native injury covers fall, rise and exit. Accept the JS fields too.
            if (truth(field(w, "incapacitated")) || truth(field(w, "injury")) ||
                truth(field(w, "fallRemaining")) || truth(field(w, "recovery")) ||
                truth(field(w, "recoveryExitRemaining"))) continue;
            if (!raid && now-m.joy > 1.2 &&
                std::find(happy.begin(), happy.end(), std::string_view(worker)) != happy.end()) m.joy = now;
            for (unsigned i = 0; i < count; ++i) {
                const auto &victim = *casualties[i];
                if (victim.at("id") == worker) continue;
                const double bond = bonds.get(id, person(victim));
                const double distance = std::hypot(w.at("x").get<double>()-victim.at("x").get<double>(),
                                                   w.at("z").get<double>()-victim.at("z").get<double>());
                if (distance > 5+7*bond) continue;
                const double strength = (.46+.54*bond)*(1-.35*distance/(5+7*bond));
                if (now-m.worry > 1 || strength > m.strength) {
                    m.worry = now;
                    m.strength = strength;
                }
            }
            const std::array<int,4> values{channel(pulse(now-m.joy,4.5)), channel(m.fatigue),
                                           channel(pulse(now-m.worry,7)*m.strength), channel(pulse(now-m.relief,8))};
            if (values[0] || values[1] || values[2] || values[3]) {
                if (!rows) rows = &out["emotions"];
                (*rows)[worker] = values;
            }
        }
        // Retain map nodes across publications but forget people who have left.
        for (auto it = memory.begin(); it != memory.end();) {
            if (!it->second.seen) it = memory.erase(it);
            else { it->second.seen = false; ++it; }
        }
    }
};
} // namespace wild::social
