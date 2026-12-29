#pragma once
#include "worker-view.h"
#include <unordered_set>

extern "C" int spatial_body_upsert(double id, double x, double z, double radius, int kind, int flags);
extern "C" int spatial_body_admit(double id, double x, double z, double radius, int kind, int flags);
extern "C" int spatial_body_remove(double id);

namespace wild::campaign::workforce {
// Session-thread only. Share one spatial body id allocator across all actor
// types. Workers without space at the village door stay under contract,
// but have neither a body nor a visible pose until first admission.
class Arrivals {
    std::unordered_map<std::string,std::uint64_t> bodies;
    std::unordered_set<std::string> waiting;

    // A confirmed actor is restored in place. New ones must also pass the
    // spatial occupancy and navigation reservation checks.
    bool place(const Json &w, std::uint64_t &nextBody, bool confirmed) {
        if (nextBody == 0 || nextBody >= (1ull << 53)) throw std::overflow_error("Body id out of range");
        const auto &id = w.at("id").get_ref<const std::string &>();
        const auto x = w.at("x").get<double>(), z = w.at("z").get<double>();
        auto record = bodies.emplace(id,nextBody);
        if (!record.second) throw std::invalid_argument("Duplicate worker body");
        const auto install = confirmed ? spatial_body_upsert : spatial_body_admit;
        const int result = install(double(nextBody), x, z, model::workerRadius, 0, 1);
        if (result <= 0) {
            bodies.erase(record.first);
            if (confirmed || result < 0) throw std::runtime_error("Worker admission failed");
            return false;
        }
        ++nextBody;
        return true;
    }

  public:
    Arrivals() = default;
    Arrivals(const Arrivals &) = delete;
    Arrivals &operator=(const Arrivals &) = delete;
    ~Arrivals() {
        for (const auto &row : bodies) spatial_body_remove(double(row.second));
    }
    void restore(const Json &worker, std::uint64_t &nextBody) {
        if (worker.at("status") == "home" || worker.at("status") == "gone" ||
            (worker.at("status") == "waiting" && !present(worker,"centerId"))) return;
        const auto &id = worker.at("id").get_ref<const std::string &>();
        if (waiting.count(id)) throw std::invalid_argument("Duplicate queued worker");
        const bool queued = worker.value("nativeRouteAdmission","") == "pending-farm-arrival-resources";
        if (!place(worker,nextBody,!queued)) waiting.emplace(id);
    }
    void request(Json &worker) {
        const auto &id = worker.at("id").get_ref<const std::string &>();
        if (worker.at("status") != "arriving" || bodies.count(id) || !waiting.emplace(id).second)
            throw std::invalid_argument("Invalid worker arrival");
        worker["running"] = false;
        worker["gateWaiting"] = false;
        worker["destinationId"] = nullptr;
        worker["idleState"] = nullptr;
    }
    bool pending(const std::string &id) const { return waiting.count(id) != 0; }
    std::uint64_t body(const std::string &id) const {
        auto it = bodies.find(id);
        return it == bodies.end() ? 0 : it->second;
    }
    void release(const std::string &id) {
        waiting.erase(id);
        auto it = bodies.find(id);
        if (it != bodies.end()) {
            if (spatial_body_remove(double(it->second))!=1) throw std::runtime_error("Worker body missing on exit");
            bodies.erase(it);
        }
    }
    // Retry in contract order, including workers on different entrances.
    // The intent system may veto a body even when the point looks clear.
    void admit(const Json &workers, std::uint64_t &nextBody) {
        if (waiting.empty()) return;
        for (const auto &w : workers) {
            const auto &id = w.at("id").get_ref<const std::string &>();
            if (pending(id) && place(w,nextBody,false)) waiting.erase(id);
        }
    }
    template<class Observe=model::IgnoreContacts>
    Json visibleRows(const Json &game, Observe observe={}) const {
        return model::workerRows(game, [&](const std::string &id){ return body(id) != 0; },observe);
    }
};
} // namespace wild::campaign::workforce
