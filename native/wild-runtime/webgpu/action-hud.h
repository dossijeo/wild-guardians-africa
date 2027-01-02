#pragma once
#include "../hud-defense.h"
#include "../session-command-adapter.h"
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
    wild::campaign::WallIssue wallIssue;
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
            if (storageNotice==-2 && live.message=="rejected") live.message.clear();
            readHudSchedule(live, h);
            if (h.contains("wages")) {
                live.youngWage = h.at("wages").at(0);
                live.olderWage = h.at("wages").at(1);
            }
            view.workers = h.value("workers", 0);
            view.plants = h.value("plants", 0);
            readHudDefense(live, h.at("defense"), height);
            live.health.read(h,height);
            controls.setReducedMotion(state.value("reducedMotion", false));
            available = true;
            return true;
        } catch (...) {
            return false;
        }
    }
    bool raidView(render::EventFrame &frame, WorldCamera &cam, int width, int height,
                  float dt, bool reduced, bool blocked, bool paused, bool held = false) const {
        if (!available) { frame.cancel(); return false; }
        blocked = blocked || controls.targeting() || modal();
        if (frame.notify(controls.live,cam,width,height,blocked || paused || held))
            frame.alert(cam,*controls.threat(),controls.live.beasts,width,height);
        if (blocked) frame.cancel();
        else if (held) frame.hold();
        if (!frame.moving()) return false;
        frame.advance(cam,dt,reduced);
        return true;
    }
    bool notice() const { return storageNotice || !controls.live.message.empty(); }
    void home(float x, float z,float y=0,bool built=false) { controls.sessionHome(x,z,y,built); }
    void saveNotice(int status) { storageNotice = status; }
    void reset() {
        storageNotice = 0;
        controls = WorldControls{};
        drawn = false;
    }
    bool targeting() const { return drawn && controls.targeting(); }
    bool aim(float x, float y) { return drawn && controls.sessionAim(x, y); }
    const WorldControls *previewControls() const {
        return drawn && (controls.targeting() || controls.showingProposal()) ? &controls : nullptr;
    }
    bool modal() const { return drawn && controls.bloqueaReloj(); }
    bool choosingSpell() const { return drawn && controls.choosingSpell(); }
#ifdef WILD_HUD_TEST
    bool testFieldReduced() const { return controls.live.field.testReducedMotion(); }
#endif
    void options(int mode,bool sound,bool music) {
        controls.graphicsMode=mode;
        controls.effectsOn=sound;
        controls.musicOn=music;
    }
    void fieldSettings(int rate,bool hold) { controls.fieldSettings(rate,hold); }
    bool takeFieldHold() { return controls.takeFieldHold(); }
    bool confirmField(bool down) { return drawn && controls.confirmField(down); }
    const char *observe(float dt) {
        static const WorldFrame blank;
        return observe(dt,blank.cameraObstacles,blank.items);
    }
    template<class Items>
    const char *observe(float dt,const wild::CameraObstacles &catalog,const Items &items) {
        if (!drawn) return nullptr;
        controls.observeField(dt,false,catalog,items);
        auto view=controls.live.field.observation();
        if (!view) return nullptr;
        command=view->dump();
        return command.c_str();
    }
    void fieldPointer(int phase,float x,float y) {
        auto &field=controls.live.field;
        if (phase==3 || !drawn) field.cancelPointer();
        else if (!phase) field.release();
        else if (phase==1 && !modal() && !targeting()) field.begin(x,y);
        else if (phase==2) field.move(x,y);
    }
    bool wallReply(unsigned revision,int edge) { return controls.acceptWallProbe(revision,edge); }
    int wallMaterial() const { return controls.material; }
    bool wallMode() const { return drawn && controls.wallMode(); }
    int hit(float x, float y) const { return drawn ? controls.sessionHit(x, y) : 0; }
    void hold(int id) { controls.sessionHold(id); }
    int key(int code) { return drawn ? controls.sessionKey(code) : -1; }
    HudClock dayClock() const { return available ? controls.live.dayClock : HudClock{}; }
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
            controls.live.message = storageNotice == -2 ? WorldControls::wallNotice(wallIssue, en)
                                    : storageNotice > 0 ? (en ? "Game saved" : "Partida guardada")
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
        if (available) HudActions(w, h, false).drawGuided(ui, en, controls.live.energy, tool);
    }
    template <class Host> const char *input(Host &host, int id, float x, float y) {
        if (!drawn)
            return nullptr;
        storageNotice = 0;
        if (id == WorldControls::centerButton) {
            host.moveCamera(0,0,0,0,0);
            return nullptr;
        }
        if (id == 22) {
            if (const auto *b = controls.threat()) {
                const auto w = host.drawnWidth, h = host.drawnHeight;
                const bool wider = host.raidFrame.overview(host.orbitCamera,b,controls.live.beasts,w,h,
                    render::RaidRail(HudActions(host.hudSpace.width,host.hudSpace.height,controls.live.extra)),
                    [&](WorldCamera &v) {
                        const auto before = v;
                        panCamera(v,host.homeX,host.homeZ,0,0);
                        return v.x==before.x && v.z==before.z &&
                               liftCamera(v,[&](float x,float z){ return host.heightAt(x,z); });
                    },[&](WorldCamera &v){ host.solids.present(v,host.biome,host.current.items(),w,h); });
                if (!wider) host.raidFrame.alert(host.orbitCamera,*b,controls.live.beasts,w,h);
            }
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
        if (id==301) {
            if (auto q=c.takeWallProbe()) {
                command=nlohmann::json{{"wallProbe",{{"gesture",q->gesture},{"revision",q->revision},
                                                      {"material",q->material},{"path",q->path}}}}.dump();
                return command.c_str();
            }
        }
        if (std::exchange(c.settingsChanged,false)) {
            command=nlohmann::json{{"action","options"},{"worldMode",c.graphicsMode},
                                   {"sound",c.effectsOn},{"music",c.musicOn}}.dump();
            return command.c_str();
        }
        if (c.back)
            return "{\"action\":\"back\"}";
        if (c.action.empty())
            return nullptr;
        // Local playback controls never enter the campaign command queue.
        if (c.action == "pause" || c.action == "speed" || c.action == "play") {
            command = nlohmann::json{{"action", c.action}}.dump();
            return command.c_str();
        }
        auto out = SessionCommandAdapter::controlPayload(c.action, c);
        if (out.error != SessionCommandAdapter::Error::none)
            return nullptr;
        command = out.value.dump();
        return command.c_str();
    }
};
} // namespace wild::webgpu
