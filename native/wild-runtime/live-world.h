#pragma once
#include "world-controls.h"
#include "world-renderer.h"
#include "live-pipe.h"
#include <json.hpp>
#include <optional>

// Rendering samples two consecutive publications. Never advance the local
// presentation past the last state the authority actually committed.
class LiveWorld {
    using Json = nlohmann::json;
    LivePipe pipe;
    Profile profile;
    std::vector<WorldActor> before, after, visible;
    std::string sent;
    Json queued;
    double elapsed = 0, accumulated = 0;
    float blend = 1, period = .05f, notice = 0;
    bool english = false, stopped = false;
    size_t units = 0;
    void message(LiveHud &h, const char *es, const char *en, float duration = 3) {
        h.message = english ? en : es;
        notice = duration;
    }
    void send(Json request) {
        sent = request.at("action").get<std::string>();
        pipe.send(request.dump());
    }
    void receive(Campaign &game, WorldFrame &frame, WorldControls &controls, const Json &j) {
        auto &h = controls.live;
        if (j.contains("error"))
            throw std::runtime_error(j.at("error").get<std::string>());
        const auto note = j.value("note", "");
        if (sent != "advance" || !note.empty())
            SDL_Log("Campaign %s day=%d time=%.2f actors=%zu note=%s", sent.c_str(), j.at("day").get<int>(),
                    j.at("time").get<double>(), j.at("actors").size(), note.c_str());
        game.day = j.at("day");
        game.time = j.at("time");
        game.nights = j.at("nights");
        game.money = int(j.at("money").get<double>());
        h.energy = j.at("energy");
        game.workers = j.at("workers");
        h.youngWage = j.at("wages").at(0);
        h.olderWage = j.at("wages").at(1);
        h.hiring = j.at("hiring");
        h.center = j.at("center");
        h.extra = j.at("extra");
        h.raid = j.at("raid");
        const auto at = j.at("elapsed").get<double>();
        period = std::clamp(float(at - elapsed) / h.speed, .016f, .25f);
        elapsed = at;
        h.active = true;
        if (sent != "advance")
            h.busy = false;
        if (sent == "extra" && note.empty())
            controls.extraAccepted();
        if (!note.empty()) {
            if (sent == "save")
                message(h, "No se puede guardar en este instante", "Cannot save at this moment");
            else if (sent == "hire" || sent == "extra")
                message(h, "Revisa el equipo y el presupuesto", "Check your crew and budget");
            else if (note.find("saldo") != std::string::npos || note.find("dinero") != std::string::npos)
                message(h, "Saldo insuficiente", "Insufficient funds");
            else
                message(h, "Ese lugar no está disponible", "That spot is unavailable");
        }
        if (j.contains("save")) {
            try {
                profile.saveCopy(j.at("save").get<std::string>());
                message(h, "Copia guardada en Continuar", "Copy saved in Continue");
                SDL_Log("Campaign saved to a new slot");
            } catch (const std::exception &error) {
                SDL_Log("Save: %s", error.what());
                message(h, "No se pudo guardar la copia", "Could not save this copy");
            }
        }
        if (!j.at("result").is_null() || (!j.at("pauses").empty() && !h.hiring)) {
            stopped = true;
            h.paused = true;
            message(h, "Campaña detenida. Consulta Información", "Campaign stopped. Open Information", 60);
        }
        before = visible;
        after.clear();
        for (const auto &a : j.at("actors")) {
            WorldActor actor;
            actor.id = a.at(0);
            actor.model = a.at(1);
            actor.clip = a.at(2);
            actor.x = a.at(3);
            actor.z = a.at(4);
            actor.yaw = a.at(5);
            actor.time = a.at(6);
            if (a.size() > 7)
                actor.recoveryExit = a.at(7);
            actor.y = frame.heightAt(actor.x, actor.z) + .025f;
            if (std::isfinite(actor.y))
                after.push_back(actor);
        }
        blend = (h.hiring || h.paused) ? 1 : 0;
        // The buildings of the village remain static. Only the player's
        // structures and living plants change between consecutive commands.
        auto placed = j.at("placed");
        if ((sent == "recommended" || sent == "center") && note.empty()) {
            for (const auto &s : placed.at("structures"))
                if (s.at("kind") == "center" && s.at("status") == "intact") {
                    controls.focusCenter(s.at("x").get<float>(), s.at("z").get<float>());
                    break;
                }
        }
        game.buildings = int(placed.at("structures").size());
        game.plants = int(placed.at("plants").size());
        placed["villages"] = Json::array();
        Campaign changes;
        changes.snapshot = placed.dump();
        frame.items.resize(units);
        populateWorld(frame, changes);
        const double t = game.time;
        frame.night = t >= 300       ? float(1 - std::exp(-(t - 300) * 2.4))
                      : game.day > 1 ? float(std::exp(-t * 2.4))
                                     : 0;
        if (frame.night < .0001f)
            frame.night = 0;
        if (frame.night > .9999f)
            frame.night = 1;
    }
    void interpolate(const WorldFrame &frame, float dt) {
        blend = std::min(1.f, blend + dt / period);
        visible = after;
        if (blend >= 1)
            return;
        for (auto &a : visible) {
            auto prev =
                std::find_if(before.begin(), before.end(), [&](const auto &b) { return a.id == b.id; });
            if (prev == before.end() || std::hypot(a.x - prev->x, a.z - prev->z) > 4)
                continue;
            const float tail = 1 - blend;
            a.x += (prev->x - a.x) * tail;
            a.z += (prev->z - a.z) * tail;
            a.yaw += std::remainder(prev->yaw - a.yaw, 6.2831853f) * tail;
            if (a.clip == prev->clip && a.time >= prev->time)
                a.time += (prev->time - a.time) * tail;
            const auto y = frame.heightAt(a.x, a.z);
            if (std::isfinite(y))
                a.y = y + .025f;
        }
    }
    void fail(LiveHud &h, const std::exception &e) {
        SDL_Log("Campaign stopped: %s", e.what());
        pipe.close();
        stopped = true;
        h.paused = true;
        h.hiring = false;
        h.busy = false;
        h.available = false;
        message(h, "No se pudo continuar. Se conserva el original",
                "Cannot continue. The original slot is safe", 10);
    }

  public:
    void close() {
        pipe.close();
        before.clear();
        after.clear();
        visible.clear();
        queued = nullptr;
        sent.clear();
        elapsed = accumulated = 0;
        blend = 1;
        stopped = false;
        notice = 0;
    }
    void open(Campaign &game, WorldFrame &frame, Profile storage, bool en, LiveHud &h) {
        close();
        english = en;
        profile = std::move(storage);
        units = 0;
        while (units < frame.items.size() && frame.items[units].mesh.rfind("unit:", 0) == 0)
            ++units;
        auto s = Json::parse(game.snapshot);
        h = {};
        h.available = units > 0 && s.at("result").is_null() && s["workerPhysicsCheckpoint"].is_null() &&
                      (!s["workerNativeAuthorityCheckpoint"].is_null() || s.at("elapsed") == 0);
        // Initial static preview. Actual pose clocks come with the first publication.
        auto add = [&](const auto &a, bool animal) {
            if (a.at("status") == "home" || a.at("status") == "gone")
                return;
            WorldActor actor;
            actor.id = a.at("id");
            actor.model = a.at(animal ? "species" : "profile");
            actor.clip = animal ? "walk" : "idle";
            actor.x = a.at("x");
            actor.z = a.at("z");
            actor.yaw = a.value("heading", 0.f);
            actor.y = frame.heightAt(actor.x, actor.z) + .025f;
            if (std::isfinite(actor.y))
                after.push_back(actor);
        };
        for (auto &w : s.at("workers"))
            add(w, false);
        if (s.at("raid").is_object())
            for (auto &a : s.at("raid").at("animals"))
                add(a, true);
    }
    void command(WorldControls &controls, const Campaign &game) {
        auto &h = controls.live;
        const auto action = std::exchange(controls.action, {});
        if (action.empty() || h.busy || stopped)
            return;
        try {
            if (action == "play" && h.available && !pipe.running()) {
                h.busy = true;
                pipe.open();
                send({{"action", "start"}, {"snapshot", game.snapshot}});
            } else if (h.active) {
                if (action == "pause") {
                    h.paused = !h.paused;
                    accumulated = 0;
                    return;
                }
                if (action == "speed") {
                    h.speed = h.speed == 1 ? 2 : h.speed == 2 ? 5 : 1;
                    return;
                }
                h.busy = true;
                queued = {{"action", action},
                          {"x", controls.pointX},
                          {"z", controls.pointZ},
                          {"crop", controls.crop},
                          {"crew", controls.crew}};
            }
        } catch (const std::exception &e) {
            fail(h, e);
        }
    }
    bool update(Campaign &game, WorldFrame &frame, WorldControls &controls, WorldRenderer &renderer,
                bool info, float dt) {
        auto &h = controls.live;
        bool changed = false;
        if (notice > 0 && (notice -= dt) <= 0)
            h.message.clear();
        try {
            std::string response;
            if (pipe.poll(response)) {
                receive(game, frame, controls, Json::parse(response));
                changed = true;
            }
            if (pipe.running() && !stopped) {
                if (h.active && !h.paused && !info && !h.hiring && !controls.bloqueaReloj())
                    accumulated = std::min(.2, accumulated + dt);
                else
                    accumulated = 0;
                if (!pipe.busy()) {
                    if (!queued.is_null()) {
                        send(std::move(queued));
                        queued = nullptr;
                    } else if (accumulated >= .032) {
                        const auto seconds = std::min(.15, accumulated * h.speed);
                        send({{"action", "advance"}, {"seconds", seconds}});
                        accumulated -= seconds / h.speed;
                    }
                }
            }
        } catch (const std::exception &e) {
            fail(h, e);
        }
        interpolate(frame, info || h.paused ? 0 : dt);
        return renderer.update(visible, frame.night, changed ? &frame.items : nullptr);
    }
};\n