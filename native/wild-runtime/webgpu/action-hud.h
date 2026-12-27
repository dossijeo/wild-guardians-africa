#pragma once
#include "../hud-defense.h"
#include <json.hpp>

namespace wild::webgpu {
// The host owns the campaign and the camera. Only presentation state and confirmed
// target IDs live here. A command string is only serialized on an actual selection.
class ActionHud {
    WorldControls controls;
    Campaign view;
    std::string command;
    bool available = false, drawn = false;
    int storageNotice = 0;

  public:
    template <class Height> bool apply(const nlohmann::json &state, Height height) {
        if (!state.contains("hud")) {
            available = false;
            drawn = false;
            return true;
        }
        try {
            const auto &h = state.at("hud");
            auto &live = controls.live;
            live.center = h.at("center");
            live.energy = h.at("energy");
            if (live.energy < 0 || live.energy > 100)
                return false;
            live.extra = h.value("extra", false);
            live.raid = h.value("raid", false);
            live.message = h.value("note", std::string{});
            if (h.contains("wages")) {
                live.youngWage = h.at("wages").at(0);
                live.olderWage = h.at("wages").at(1);
            }
            view.workers = h.value("workers", 0);
            view.plants = h.value("plants", 0);
            readHudDefense(live, h.at("defense"), height);
            available = true;
            return true;
        } catch (...) {
            return false;
        }
    }
    void saveNotice(int status) { storageNotice = status; }
    void reset() {
        storageNotice = 0;
        controls = WorldControls{};
        drawn = false;
    }
    bool targeting() const { return drawn && controls.targeting(); }
    bool aim(float x, float y) { return drawn && controls.sessionAim(x, y); }
    template <class Height> void preview(std::vector<WorldEffect> &out, Height heightAt) const {
        if (targeting())
            controls.appendPreview(out, heightAt);
    }
    bool modal() const { return drawn && controls.bloqueaReloj(); }
    int hit(float x, float y) const { return drawn ? controls.sessionHit(x, y) : 0; }
    int key(int code) { return drawn ? controls.sessionKey(code) : -1; }
    void extraAccepted() { controls.extraAccepted(); }
    bool draw(WildUI &ui, int w, int h, int day, double time, int money, bool en, bool playing, bool paused,
              int speed, const WorldCamera &cam) {
        drawn = playing && available && w >= 320 && h >= 240;
        if (!drawn)
            return false;
        view.day = day;
        view.time = time;
        view.money = money;
        controls.live.paused = paused;
        controls.live.speed = speed;
        const bool notice = storageNotice && controls.live.message.empty();
        if (notice) {
            controls.live.saveConfirmation = storageNotice > 0;
            controls.live.message = storageNotice > 0 ? (en ? "Copy saved" : "Copia guardada")
                                                     : (en ? "Could not save" : "No se pudo guardar");
        }
        controls.drawSessionHud(ui, view, en, w, h, cam);
        if (notice) {
            controls.live.message.clear();
            controls.live.saveConfirmation = false;
        }
        return true;
    }
    void guided(WildUI &ui, int w, int h, bool en, int tool) const {
        if (!tool || !available || w < 320 || h < 240)
            return;
        const HudActions column(w, h, false);
        for (int id : {10, 17, 13, 14, 21, 23}) {
            const bool enabled = id == (tool == 1 ? 13 : tool == 2 ? 14 : -1);
            const auto begin = ui.vertices.size();
            column.draw(ui, id, en, controls.live.energy, false, enabled);
            if (!enabled)
                for (auto k = begin; k < ui.vertices.size(); ++k)
                    ui.vertices[k].a *= .48f;
        }
    }
    template <class Host> const char *input(Host &host, int id, float x, float y) {
        if (!drawn)
            return nullptr;
        storageNotice = 0;
        if (id == 22) {
            if (const auto *b = controls.threat()) host.moveCamera(5, b->x, b->z, 0, 0);
            return nullptr;
        }
        controls.sessionInput(view, id, x / host.hudSpace.scale, y / host.hudSpace.scale, [&](float &gx, float &gz) {
            return pickWorldGround(host.drawnCamera, host.drawnWidth, host.drawnHeight, x, y, gx, gz,
                                   [&](float px, float pz) { return host.heightAt(px, pz); });
        });
        auto &c = controls;
        // A new aim replaces the previous cast's rejection, even while the clock is paused.
        if (c.targeting() && c.action.empty())
            c.live.message.clear();
        if (c.back)
            return "{\"action\":\"back\"}";
        if (c.action.empty())
            return nullptr;
        nlohmann::json out = {{"action", c.action}};
        if (c.action == "extra")
            out["crew"] = c.crew;
        if (c.action == "center" || c.action == "plant" || c.action == "wall" || c.action == "shield") {
            out["x"] = c.pointX;
            out["z"] = c.pointZ;
        }
        if (c.action == "plant")
            out["crop"] = c.crop;
        if (c.action == "wall") {
            out["startX"] = c.startX;
            out["startZ"] = c.startZ;
            out["material"] = c.material;
        }
        if (c.action == "attack" || c.action == "growth" || c.action == "multiply" ||
            c.action == "bless" || c.action == "repair")
            out["targetId"] = c.targetId;
        command = out.dump();
        return command.c_str();
    }
};
} // namespace wild::webgpu
