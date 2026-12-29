#pragma once
#include <json.hpp>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <functional>
#include <limits>
#include <string>
#include <vector>

namespace wild::social {
// Presentation only. Pairs use person IDs, never the current shift's worker ID.
class Bonds {
    using Json = nlohmann::json;
    static constexpr std::size_t limit = 256;
    static constexpr double radius = 3.6;
    struct Pair {
        std::string a, b;
        double value;
        bool matches(const std::string &x, const std::string &y) const {
            return (a == x && b == y) || (a == y && b == x);
        }
    };
    std::vector<Pair> pairs;
    double last = std::numeric_limits<double>::quiet_NaN();

    // Borrow JSON strings only during observe(). Reuse the scratch storage.
    struct Person {
        const std::string *id;
        const Json *center;
        double x, z;
        bool working;
    };
    struct Cell {
        double x, z;
        std::array<std::size_t, 8> members{};
        std::size_t count = 0;
    };
    std::vector<Person> people;
    std::vector<Cell> cells;
    // Open addressing, zero for empty, otherwise index + 1. Iteration order
    // comes from cells and members, independently of the hash functions.
    std::vector<std::size_t> locations, credited;

    static const Json *field(const Json &object, const char *name) {
        const auto it = object.find(name);
        return it == object.end() ? nullptr : &*it;
    }
    static bool truthy(const Json *v) {
        if (!v || v->is_null()) return false;
        if (v->is_boolean()) return v->get<bool>();
        if (v->is_number()) {
            const double n = v->get<double>();
            return n != 0 && !std::isnan(n);
        }
        if (v->is_string()) return !v->get_ref<const std::string &>().empty();
        return true;
    }
    static bool paused(const Json *v) {
        if (!v) return false;
        if (v->is_array()) return !v->empty();
        if (v->is_string()) return truthy(v);
        return v->is_object() && truthy(field(*v, "length"));
    }
    static double number(const Json *v) {
        return v && v->is_number() ? v->get<double>() : std::numeric_limits<double>::quiet_NaN();
    }
    static bool valid(const std::string &id) {
        // JavaScript length counts UTF-16 code units. JSON strings are UTF-8.
        if (id.empty() || id.size() > 240) return false;
        std::size_t units = 0;
        for (unsigned char c : id) {
            if (!c) return false;
            if ((c & 0xc0) != 0x80) units += c >= 0xf0 ? 2 : 1;
        }
        return units <= 80;
    }
    static bool sameCenter(const Json *a, const Json *b) {
        if (a == b) return true;
        if (!a || !b || !a->is_primitive() || !b->is_primitive()) return false;
        if (a->is_number() && b->is_number()) return number(a) == number(b);
        return a->type() == b->type() && *a == *b;
    }
    std::size_t cellSlot(double x, double z) const {
        const auto mask = locations.size() - 1;
        auto slot = (std::hash<double>{}(x) * 31u + std::hash<double>{}(z)) & mask;
        while (locations[slot]) {
            const auto &c = cells[locations[slot] - 1];
            if (c.x == x && c.z == z) break;
            slot = (slot + 1) & mask;
        }
        return slot;
    }
    std::size_t creditSlot(const std::string &id) const {
        const auto mask = credited.size() - 1;
        auto slot = std::hash<std::string>{}(id) & mask;
        while (credited[slot] && *people[credited[slot] - 1].id != id)
            slot = (slot + 1) & mask;
        return slot;
    }

  public:
    Bonds() = default;
    double get(const std::string &a, const std::string &b) const {
        for (const auto &p : pairs)
            if (p.matches(a, b)) return p.value;
        return 0;
    }
    void add(const std::string &a, const std::string &b, double amount) {
        if (!valid(a) || !valid(b) || a == b) return;
        auto it = std::find_if(pairs.begin(), pairs.end(),
                               [&](const Pair &p) { return p.matches(a, b); });
        if (it != pairs.end()) {
            it->value = std::min(it->value + amount, 1.);
            // A refreshed pair becomes newest even when already saturated.
            std::rotate(it, it + 1, pairs.end());
            return;
        }
        if (pairs.size() == limit) pairs.erase(pairs.begin());
        pairs.push_back({a, b, std::min(0. + amount, 1.)});
    }
    void observe(const nlohmann::json &state) {
        const double now = number(field(state, "elapsed")), dt = now - last;
        if (truthy(field(state, "raid")) || truthy(field(state, "result")) ||
            paused(field(state, "pauses"))) {
            last = now;
            return;
        }
        if (dt >= 0 && dt < 1) return;
        last = now;
        if (!(dt >= 1 && dt <= 1.25)) return;
        const auto *workers = field(state, "workers");
        if (!workers || !workers->is_array() || workers->empty()) return;
        std::size_t size = 2;
        while (size / 2 < workers->size()) size *= 2;
        locations.assign(size, 0);
        credited.assign(size, 0);
        people.clear();
        cells.clear();
        for (const auto &w : *workers) {
            const auto *id = field(w, "personId"), *status = field(w, "status");
            if (!id || !id->is_string() || !status || !status->is_string()) continue;
            const auto &person = id->get_ref<const std::string &>();
            const auto &job = status->get_ref<const std::string &>();
            if (!valid(person) || truthy(field(w, "incapacitated")) || truthy(field(w, "gateWaiting")) ||
                truthy(field(w, "fallRemaining")) || truthy(field(w, "recovery")) ||
                (job != "acting" && job != "carrying" && job != "idle" && job != "waiting")) continue;
            const double x = number(field(w, "x")), z = number(field(w, "z"));
            if (!std::isfinite(x) || !std::isfinite(z)) continue;
            const double cx = std::floor(x / radius), cz = std::floor(z / radius);
            auto &index = locations[cellSlot(cx, cz)];
            if (!index) {
                cells.push_back({cx, cz});
                index = cells.size();
            }
            auto &cell = cells[index - 1];
            if (cell.count == cell.members.size()) continue;
            cell.members[cell.count++] = people.size();
            people.push_back({&person, field(w, "centerId"), x, z, job == "acting"});
        }
        for (const auto &cell : cells) for (std::size_t n = 0; n < cell.count; ++n) {
            const auto first = cell.members[n];
            const auto &a = people[first];
            const auto slot = creditSlot(*a.id);
            if (credited[slot]) continue;
            double best = radius * radius;
            auto other = people.size();
            for (int i = -1; i <= 1; ++i) for (int j = -1; j <= 1; ++j) {
                const auto index = locations[cellSlot(cell.x + i, cell.z + j)];
                if (!index) continue;
                const auto &nearby = cells[index - 1];
                for (std::size_t k = 0; k < nearby.count; ++k) {
                    const auto candidate = nearby.members[k];
                    const auto &b = people[candidate];
                    if (*a.id == *b.id || credited[creditSlot(*b.id)] || !sameCenter(a.center, b.center))
                        continue;
                    const double dx = a.x - b.x, dz = a.z - b.z;
                    const double d = dx * dx + dz * dz;
                    if (d >= .64 && d < best) {
                        best = d;
                        other = candidate;
                    }
                }
            }
            if (other == people.size()) continue;
            const auto &b = people[other];
            credited[slot] = first + 1;
            credited[creditSlot(*b.id)] = other + 1;
            add(*a.id, *b.id, dt / (a.working || b.working ? 45. : 100.));
        }
        people.clear();
    }
};
} // namespace wild::social
