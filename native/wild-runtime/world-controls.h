#include "hud-header.h"
#include "hud-actions.h"
#pragma once
#include "resolution.h"
#include "wild-ui.h"
#include "world-frame.h"
#include "hud-player.h"
#include "campaign/workforce.h"
#include "campaign/wall-probe.h"
#include "world-camera-motion.h"
#include "camera-window.h"
#include "world-guide.h"
#include "hud-structure-health.h"
#include "world-event-framing.h"
#include "micro-field.h"
#include "world-ground-pick.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <optional>
#include <sstream>
#include <string>
#include <vector>

// Cámara e interfaz de exploración: no poseen ni modifican la partida.
struct LiveTarget {
    std::string id;
    float x = 0, y = 0, z = 0, radius = 0;
    bool eligible = false;
    int refund = 0;
    bool blessed = false;
};
struct LiveHud {
    int energy = 0, outcome = 0;
    bool available = false, active = false, busy = false, paused = false, hiring = false, center = false,
         raid = false, extra = false;
    int speed = 1;
    int youngWage = 40, olderWage = 30, hiringReserve = 0, extraReserve = 0;
    bool initialPreparation = false;
    bool suggestPlanting = false;
    int raidWave = -1;
    HudClock dayClock;
    wild::campaign::workforce::ShiftEnds shiftEnds = wild::campaign::workforce::referenceShifts;
    std::vector<LiveTarget> beasts, crops, harvest, staffCenters;
    std::vector<LiveTarget> blessings, repairs, removals, wood;
    struct BlessingTerms { int growth, harvest, wall, neighbor; };
    std::optional<BlessingTerms> blessingTerms;
    wild::hud::micro::Field field;
    wild::hud::StructureHealth health;
    // Orden WebGPU: shield, growth, multiply, attack.
    std::array<bool, 4> unlocked{}, enabled{};
    std::array<int, 5> capacity{}, cost{};
    std::array<int, 8> seedPrices{};
    std::string settlementCulture;
    std::int64_t settlementCost = 0;
    struct Proposal {
        bool received=false, valid=false, affordable=false, needsCenter=false;
        float x=0, z=0;
        std::vector<WorldEffect> markers;
    } proposal;
    float cooldown = 0;
    bool canWall = false, canCenter = false, canBless = false, canRepair = false;
    std::string message;
    bool saveConfirmation = false, unservedCrate = false;

    std::array<std::string,2> blessingSummary(bool plant, bool english) const {
        auto pct=[](int value) { return std::to_string(value)+"%"; };
        if (plant) {
            std::string effect=english ? "Boosts nearby crops" : "Mejora los cultivos cercanos";
            if (blessingTerms) {
                const auto &t=*blessingTerms;
                effect=(english ? "Nearby growth +" : "Crecimiento cercano +")+pct(t.growth)+
                       (english ? ", value +" : ", valor +")+pct(t.harvest);
            }
            return {effect,english ? "This plant can no longer be harvested"
                                   : "Esta planta ya no se podrá cosechar"};
        }
        if (!blessingTerms)
            return {english ? "Protects this wall" : "Protege este tramo",
                    english ? "Also protects adjacent segments" : "También protege los tramos contiguos"};
        const auto &t=*blessingTerms;
        return {(english ? "Damage to this segment -" : "Daño a este tramo -")+pct(t.wall),
                (english ? "Damage to adjacent segments -" : "Daño a los tramos contiguos -")+pct(t.neighbor)};
    }
    std::string hiringNotice(bool english) const {
        const auto amount=std::to_string(wild::campaign::workforce::minimumWage(youngWage,olderWage));
        return english ? "Keep "+amount+" coins to hire tomorrow" :
                         "Reserva "+amount+" monedas para contratar mañana";
    }
};
class WorldControls {
    struct Point {
        SDL_FingerID id = 0;
        float x = 0, y = 0;
        bool active = false;
    };
    struct Rect {
        float x, y, w, h;
        bool hit(float px, float py) const { return px >= x && py >= y && px < x + w && py < y + h; }
    };
    std::array<Point, 2> touches{};
    int width = 1280, height = 720, mouse = 0;
    float lastX = 0, lastY = 0;
    bool arrows[4] = {}, rotateKeys[2] = {}, english = false, showFocus = false;
    bool reducedMotion = false;
    int fieldRate = 2;
    bool fieldHold = false, fieldConfirm = false;
    Point fieldFinger{};
    wild::render::CameraFocus cameraFocus;
    std::optional<WorldCamera> presented;
    wild::render::EventFrame eventFrame;
    int page = 0, tool = 0, liveArmed = -1, liveFocus = 0, hoverCard = -1;
    int hiringBalance = 0;
    int removalRefund = 0;
    bool removalBlessed = false;
    bool wallStarted = false, pointerAim = false, standaloneHiring = false;
    float cursorX = 0, cursorY = 0;
    float pressX = 0, pressY = 0;
    bool groundGesture = false;
    SDL_FingerID liveFinger = 0;
    bool livePointer = false, liveTouch = false, liveDragged = false;
    bool wasHiring = false;
    std::string feedback;
    std::string hiringInstruction_;
    std::vector<std::string> hiringLines_;
    std::size_t hiringPage_ = 0;
    const WorldFrame *world = nullptr;
    const WorldFrame *visualTerrain = nullptr;
    bool returnEnabled = false, goHome = false;
    bool hasRemoteWindow() const { return visualTerrain && visualTerrain != world; }
    float panX() const { return visualTerrain ? visualTerrain->chunks[12].cx * 48.f : homeX; }
    float panZ() const { return visualTerrain ? visualTerrain->chunks[12].cz * 48.f : homeZ; }
    const Campaign *game = nullptr;
    static constexpr float pi = 3.14159265358979323846f;
    void pan(float dx, float dy) {
        if (dx == 0 && dy == 0) return;
        cameraFocus.cancel();
        eventFrame.interrupt();
        wild::panCamera(camera, panX(), panZ(), dx, dy);
    }
    void orbit(float dx, float dy) {
        if (cameraFocus.framing && (dx || dy)) cameraFocus.cancel();
        if (dx || dy) eventFrame.interrupt();
        wild::orbitCamera(camera, dx, dy);
    }
    void zoom(float delta) {
        if (cameraFocus.framing && delta) cameraFocus.cancel();
        if (delta) eventFrame.interrupt();
        wild::zoomCamera(camera, delta);
    }
    int touchCount() const { return int(touches[0].active) + int(touches[1].active); }
    void touchMove(SDL_FingerID id, float x, float y) {
        int i = -1;
        for (int j = 0; j < 2; j++)
            if (touches[j].active && touches[j].id == id)
                i = j;
        if (i < 0)
            return;
        if (x != touches[i].x || y != touches[i].y) eventFrame.interrupt();
        if (touchCount() == 1) {
            cameraFocus.cancel();
            wild::touchOrbit(camera, x - touches[i].x, y - touches[i].y, height);
        } else {
            int j = 1 - i;
            float ox = touches[i].x - touches[j].x, oy = touches[i].y - touches[j].y;
            float nx = x - touches[j].x, ny = y - touches[j].y;
            if (x != touches[i].x || y != touches[i].y) cameraFocus.cancel();
            wild::pinchCamera(camera, panX(), panZ(), width, height, touches[j].x, touches[j].y,
                              ox, oy, nx, ny);
        }
        touches[i].x = x;
        touches[i].y = y;
    }

  public:
    int graphicsMode = wild::render::Wsr;
    bool effectsOn = true, musicOn = true, settingsChanged = false;
    bool allowsActing() const noexcept { return !reducedMotion; }
    void setReducedMotion(bool reduced) noexcept { reducedMotion = reduced; }
    WorldCamera camera;
    static constexpr int centerButton = 181;
    void sessionHome(float x, float z, float y=0, bool built=false) {
        returnEnabled = true; homeX=x; homeZ=z; homeY=y; homeBuilt=built;
    }
    void refreshHome(const std::vector<WorldItem> &items) {
        const auto home=wild::primaryHome(villageX,villageZ,items);
        homeX=home.x; homeZ=home.z; homeBuilt=home.built;
        homeY=homeBuilt?home.y:(world?world->heightAt(homeX,homeZ):0);
    }
    bool homeVisible() const {
        const auto &v=presentedCamera();
        if (wild::render::projectGuide(homeX,homeY,homeZ,v,width,height)) return true;
        if (!homeBuilt) return false;
        for (float dx:{-1.6f,0.f,1.6f}) for (float dz:{-1.6f,0.f,1.6f})
            for (float dy:{0.f,2.f,4.f})
                if (wild::render::projectGuide(homeX+dx,homeY+dy,homeZ+dz,v,width,height)) return true;
        return false;
    }
    void cameraTerrain(const WorldFrame *surface) {
        visualTerrain = surface && surface->chunks.size()==25 ? surface : nullptr;
        returnEnabled = visualTerrain != nullptr;
    }
    bool takeHome() { const bool reset = goHome; goHome = false; return reset; }
    bool nearHome() const { return std::hypot(camera.x-homeX, camera.z-homeZ)<8.f; }
    void presentCamera(const WorldCamera &cam) { presented = cam; }
    const WorldCamera &presentedCamera() const { return presented ? *presented : camera; }
    template<class Payload> void appendAttackView(Payload &payload) const {
        const auto &view = presentedCamera();
        payload["attackView"] = {view.x,view.y,view.z,view.yaw,view.pitch,view.distance,width,height};
    }
    bool info = false, back = false;
    LiveHud live;
    std::string action;
    std::string targetId;
    // A reinforcement destination belongs to the hiring sheet, independently
    // of the most recent spell, crop or repair selection.
    std::string extraCenterId, settlementCulture;
    std::int64_t settlementCost=0;
    bool showingProposal() const {
        return page==11 && live.proposal.received && live.proposal.x==pointX && live.proposal.z==pointZ &&
               live.settlementCost==settlementCost && live.settlementCulture==settlementCulture;
    }
    int material = 0;
    using WallPoint = std::array<float,2>;
    std::vector<WallPoint> stroke, wallBends;
    bool wallMode() const { return tool == 3 && !modal(); }
    using WallProbe = wild::campaign::WallProbe;
    static std::string wallNotice(const wild::campaign::WallIssue &issue, bool en) {
        using Issue = wild::campaign::WallIssue;
        switch (issue.reason) {
        case Issue::funds:
            return (en ? "Cost " : "Coste ") + std::to_string(issue.cost) +
                   (en ? " · Available " : " · Disponible ") + std::to_string(issue.available);
        case Issue::inactive: return en ? "Cannot build now" : "Ahora no se puede construir";
        case Issue::overlap: return en ? "Wall sections overlap" : "Hay tramos superpuestos";
        case Issue::crop: return en ? "A crop blocks the wall" : "Un cultivo bloquea el muro";
        case Issue::delivery: return en ? "Leave room for deliveries" : "Deja paso a las entregas";
        case Issue::entrance: return en ? "Village entrance blocked" : "Bloqueas la entrada al poblado";
        case Issue::water: return en ? "The wall crosses water" : "El muro cruza el agua";
        case Issue::terrain: return en ? "Obstacle or steep slope" : "Obstáculo o pendiente excesiva";
        case Issue::passage: return en ? "No room for a usable gate" : "No cabe una puerta con paso libre";
        case Issue::length: return en ? "Wall too long" : "Muro demasiado largo";
        case Issue::boundary: return en ? "Outside the map" : "Fuera del mapa";
        default: return en ? "Invalid wall path" : "Trazado de muro inválido";
        }
    }
    std::uint32_t wallGesture=0, wallRevision=0, wallSent=0;
    int blockedEdge=0;
    bool rewinding = false;
    void cancelStroke() { stroke.clear(); blockedEdge=0; rewinding=false; }
    bool nearStart() const {
        return stroke.size()>=4 && std::hypot(stroke.front()[0]-stroke.back()[0],
                                             stroke.front()[1]-stroke.back()[1])<.75f;
    }
    std::optional<WallProbe> takeWallProbe() {
        if (!wallMode() || stroke.size()<2 || wallRevision==wallSent) return {};
        wallSent=wallRevision;
        WallProbe probe{wallGesture,wallRevision,material,stroke};
        if (nearStart()) probe.path.back()=probe.path.front();
        return probe;
    }
    bool acceptWallProbe(std::uint32_t revision,int edge) {
        if (revision!=wallRevision || stroke.empty() || !wallMode() || edge==WallProbe::unavailable)
            return false;
        blockedEdge=edge;
        return true;
    }
    // Retrace only the tail, never jump to an older edge near a crossing.
    // The arc bound allows a fast sample to pass a corner. Project back
    // onto the old line so small lateral finger errors cannot lay a return row.
    bool rewindWall(WallPoint p) {
        if (stroke.size()<2) return false;
        const auto tip=stroke.back();
        const float dx=p[0]-tip[0], dz=p[1]-tip[1], travel=std::hypot(dx,dz);
        if (travel<.15f) return false;
        float walked=0;
        for (size_t i=stroke.size()-1;i>0;--i) {
            const auto a=stroke[i-1], b=stroke[i];
            const float vx=b[0]-a[0], vz=b[1]-a[1], length=std::hypot(vx,vz);
            if (length<.001f) return false;
            // A small sideways hook often precedes a reversal on touch.
            // Ignore it only if the previous edge is actually being retraced.
            constexpr float lane=1.55f;
            const float along=std::clamp(((p[0]-a[0])*vx+(p[1]-a[1])*vz)/length,0.f,length);
            const WallPoint foot{a[0]+vx*along/length,a[1]+vz*along/length};
            const float back=walked+length-along;
            const float lateral=std::hypot(foot[0]-p[0],foot[1]-p[1]);
            if (back>1.55f*travel+lane) break;
            if (length-along>=.14f && lateral<=lane &&
                (walked<=lane || back<=1.55f*travel+.25f) &&
                (dx*vx+dz*vz<-.10f*length || (walked>0 && lateral<.6f))) {
                rewinding=true;
                stroke.resize(i);
                if (along>.30f) stroke.push_back(foot);
                if (stroke.size()==1 || blockedEdge>=int(stroke.size())) blockedEdge=0;
                ++wallRevision;
                return true;
            }
            if (rewinding && !walked && lateral<=lane && std::abs(dx*vx+dz*vz)<.14f*length)
                return true; // hold the projected tip through lateral jitter and lift
            walked+=length;
        }
        return false;
    }
    // Accept points in world metres. Keep corners, discard finger jitter and
    // collapse straight segments independently of the touch sampling rate.
    void traceWall(int phase, float x, float z) {
        if (phase == 303 || !wallMode()) { cancelStroke(); return; }
        if (phase == 300) {
            wallStarted = false;
            wallBends.clear();
            rewinding=false;
            ++wallGesture;
            ++wallRevision;
            blockedEdge=0;
            stroke = {{x,z}};
            return;
        }
        if (stroke.empty()) return;
        const WallPoint next{x,z};
        const auto dist = [](WallPoint a, WallPoint b) { return std::hypot(a[0]-b[0],a[1]-b[1]); };
        const auto n = stroke.size();
        if (dist(next, stroke.back()) >= (phase == 302 ? .15f : .45f) && !rewindWall(next)) {
            rewinding=false;
            bool merge = n >= 66;
            if (n >= 2) {
                const auto a = stroke[n-2], b = stroke.back();
                const float deviation = std::abs((x-a[0])*(b[1]-a[1]) - (z-a[1])*(b[0]-a[0]));
                merge |= dist(a,b) < .85f || (dist(a,next) > dist(a,b) && deviation < .18f*dist(a,next));
            }
            ++wallRevision;
            if (merge) stroke.back() = next;
            else stroke.push_back(next);
        }
        if (phase != 302) return;
        if (stroke.size() >= 2 && live.canWall && live.capacity[material] > 0) {
            if (nearStart())
                stroke.back() = stroke.front();
            startX = stroke.front()[0]; startZ = stroke.front()[1];
            pointX = stroke.back()[0]; pointZ = stroke.back()[1];
            wallBends.assign(stroke.begin()+1,stroke.end()-1);
            action = "wall";
            pointerAim = false;
            touchTool();
        }
        cancelStroke();
    }
    float startX = 0, startZ = 0;
    float pointX = 0, pointZ = 0;
    int crop = 0;
    std::array<int, 4> crew{};
    using GuideScreenPoint = wild::render::GuideScreenPoint;
    // The selected tool is local. Only the authority can supply a placement target.
    std::string guideTool() const { return tool == 1 ? "center" : tool == 2 ? "plant" : ""; }
    // Measure real inactivity after a confirmed planting, independently of
    // simulation speed. A rejected pick does not restart this interval.
    static constexpr Uint64 sowingTimeoutMs = 10000;
    Uint64 lastSowing = 0, lastToolUse = 0;
    void touchTool() {
#ifndef __EMSCRIPTEN__
        if (tool && tool!=2) lastToolUse=std::max<Uint64>(1,SDL_GetTicks());
#endif
    }
    bool finishSowing(Uint64 now) {
        if (live.busy || modal() || live.paused ||
            mouse || touchCount() || livePointer || groundGesture || !action.empty())
            return false;
        if (tool && tool!=2) {
            if (lastToolUse && now>=lastToolUse && now-lastToolUse>=sowingTimeoutMs) choose(19);
            return false;
        }
        if (!lastSowing || (tool && (now<lastSowing || now-lastSowing<sowingTimeoutMs))) return false;
        if (tool == 2) choose(19);
        lastSowing = 0;
        if (!live.initialPreparation) return false;
        action = "openInitialHiring";
        return true;
    }
    // Pass exactly the camera sent to the renderer, including intro zoom/pitch.
    // The host must also suppress this while its own campaign card is open.
    std::optional<GuideScreenPoint> guideProjection(float x, float z, const WorldCamera &cam) const {
        if (!world || guideTool().empty() || modal() || !std::isfinite(x) || !std::isfinite(z))
            return {};
        return wild::render::projectGuide(x, world->heightAt(x, z), z, cam, width, height);
    }
    // Both presenters use the current camera and the same eligible targets for aiming and picking.
    template <class Height> void appendPreview(std::vector<WorldEffect> &out, Height heightAt) const {
        if (showingProposal()) {
            const auto &markers=live.proposal.markers;
            out.insert(out.end(),markers.begin(),markers.end());
            return;
        }
        if (!tool || modal())
            return;
        if (wallMode() && !stroke.empty()) {
            for (size_t i=1; i<stroke.size(); ++i) {
                const auto a=stroke[i-1], b=stroke[i];
                out.push_back({blockedEdge ? "wallBlocked" : "wall", a[0], heightAt(a[0],a[1]), a[1], 1, 0, 1, b[0], heightAt(b[0],b[1]), b[1]});
            }
            return;
        }
        const float u = pointerAim ? cursorX : width * .5f, v = pointerAim ? cursorY : height * .5f;
        if (pointerAim && (u < 0 || v < 0 || u >= width || v >= height || itemAt(u, v) >= 0))
            return;
        if (tool >= 5 && tool <= 12) {
            const auto &list = tool == 12 ? live.staffCenters
                             : tool == 11 ? live.harvest
                             : tool == 10 ? live.removals
                             : tool == 9  ? live.repairs
                             : tool == 8  ? live.blessings
                             : tool == 7  ? live.beasts : live.crops;
            if (const auto *selected = targetAt(u, v, list))
                out.push_back({"aim", selected->x, selected->y, selected->z, std::max(.65f, selected->radius)});
            return;
        }
        float x, z;
        if (!wild::pickWorldGround(presentedCamera(), width, height, u, v, x, z, heightAt))
            return;
        const float endY = heightAt(x, z);
        out.push_back({"aim", x, endY, z, tool == 4 ? 1.95f : .65f});
        if (tool == 3 && wallStarted)
            out.push_back({"wall", startX, heightAt(startX, startZ), startZ, 1, 0, 1, x, endY, z});
    }
    bool sessionAim(float x, float y) {
        if (!tool || modal() || (pointerAim && cursorX == x && cursorY == y))
            return false;
        pointerAim = true;
        cursorX = x;
        cursorY = y;
        return true;
    }
    bool targeting() const { return tool && !modal(); }
    void fieldSettings(int rate,bool hold) {
        fieldRate = std::clamp(rate,0,3);
        fieldHold = hold;
    }
    bool takeFieldHold() {
        if (!live.field.takeHoldChoice()) return false;
        fieldHold=true;
        return true;
    }
    bool confirmField(bool down) {
        if (!down) {
            if (!fieldConfirm) return false;
            fieldConfirm=false;
            live.field.confirm(false);
            return true;
        }
        if (fieldConfirm) return true;
        if (!live.active || live.paused || live.hiring || live.raid || modal() || tool || !live.field.selectable())
            return false;
        return fieldConfirm=live.field.confirm(true);
    }
    template<class Items>
    void observeField(float dt,bool obscured,const wild::CameraObstacles &catalog,const Items &items) {
        const bool blocked=obscured || !live.active || live.raid || live.hiring || live.outcome ||
                           live.paused || modal() || tool;
        constexpr const char *rates[]={"off","low","adaptive","high"};
        live.field.settings(rates[fieldRate],fieldHold,english);
        const auto &cam=presentedCamera();
        const float reach=cam.distance*std::cos(cam.pitch);
        const float eyeX=cam.x+reach*std::sin(cam.yaw), eyeZ=cam.z+reach*std::cos(cam.yaw);
        const float eyeY=cam.y+cam.distance*std::sin(cam.pitch);
        // Test a segment against the same oriented house bounds as the orbit camera.
        auto covered=[&](float x,float y,float z) {
            for (const auto &p:items) {
                if (p.mesh.empty() || (p.mesh[0]!='u' && p.mesh[0]!='h')) continue;
                auto it=catalog.buildings.find(p.mesh);
                if (it==catalog.buildings.end()) continue;
                const auto &box=it->second;
                const float top=p.y+p.scale*box.top;
                if (top<std::min(y,eyeY)) continue;
                float lo=0.f,hi=1.f;
                auto slab=[&](float a,float b,float extent){
                    if (std::abs(b)<1e-6f) return std::abs(a)<=extent;
                    float l=(-extent-a)/b,r=(extent-a)/b;
                    lo=std::max(lo,std::min(l,r)); hi=std::min(hi,std::max(l,r));
                    return lo<=hi;
                };
                const float c=std::cos(p.yaw),sn=std::sin(p.yaw);
                const float dx=x-p.x,dz=z-p.z,u=eyeX-x,v=eyeZ-z;
                if (slab(dx*c-dz*sn,u*c-v*sn,box.x*p.scale*p.scaleX) &&
                    slab(dx*sn+dz*c,u*sn+v*c,box.z*p.scale) &&
                    slab(y-(p.y+top)*.5f,eyeY-y,(top-p.y)*.5f)) return true;
            }
            return false;
        };
        live.field.frame(live.crops,live.wood,cam,width,height,live.speed,blocked,dt,reducedMotion,live.paused,covered);
    }
    void observeField(float dt,bool obscured) {
        if (world) observeField(dt,obscured,world->cameraObstacles,world->items);
        else {
            static const WorldFrame blank;
            observeField(dt,obscured,blank.cameraObstacles,blank.items);
        }
    }
    float playbackLeft() const {
        const wild::HudActions actions(width, height, live.extra);
        if (!header().meter()) return actions.rect(actions.energyId).x;
        return live.extra ? actions.hire().x : wild::playerRect(width, height, 11).x;
    }
    bool languageEnglish() const { return english; }
    bool cameraBusy() const {
        return eventFrame.manual || eventFrame.moving() || cameraFocus.moving() || livePointer ||
               mouse || touchCount() || targeting();
    }
    bool bloqueaReloj() const { return live.hiring || page != 0; }
    bool choosingSpell() const { return page == 7 && !live.hiring && !live.outcome; }
    // Presentation only; changing a page never consumes the tutorial ticket.
    // Standalone hosts provide the confirmed balance and own navigation.
    // Reuse the same cards, hiring rules and hit regions without a world camera.
    void drawHiringPanel(WildUI &ui, const Campaign &view, bool en, int w, int h,
                         const std::string &instruction) {
        standaloneHiring = true;
        hiringBalance = view.money;
        live.hiring = true;
        game = &view;
        english = en;
        const bool changed = width != w || height != h;
        width = w;
        height = h;
        if (changed && instruction == hiringInstruction_) reflowHiringInstruction();
        setHiringInstruction(instruction);
        drawLive(ui, false, false);
        game = nullptr;
    }
    // Hosts that already own the camera supply the last presented view and terrain picker.
    void drawSessionHud(WildUI &ui, const Campaign &view, bool en, int w, int h, const WorldCamera &cam) {
        width = w;
        height = h;
        camera = cam;
        presentCamera(cam);
        game = &view;
        english = en;
        live.active = true;
        drawLive(ui, false, false);
        game = nullptr;
    }
    // Web pointers are captured by the canvas. Only mirror the visual state.
    void sessionHold(int id) { liveArmed = id; }
    int sessionHit(float x, float y) const {
        const int id = itemAt(x, y);
        if (id<0 && !tool && !modal() && live.field.hit(x,y)) return 180;
        return id >= 0 ? id : tool && !modal() && groundAt(x, y) ? 6 : 0;
    }
    // -1 unhandled, -2 handled without dispatch, positive ID for sessionInput.
    int sessionKey(int key) {
        if ((!live.active && !live.hiring) || key < 1 || key > 4) return -1;
        pointerAim = false;
        if (key == 1 || key == 2) {
            auto a = liveItems();
            if (!a.empty()) {
                int idx = -1;
                for (size_t i = 0; i < a.size(); ++i) if (a[i].id == liveFocus) idx = int(i);
                const int delta = key == 2 ? -1 : 1;
                if (idx < 0) idx = delta > 0 ? 0 : int(a.size()) - 1;
                else idx = (idx + delta + int(a.size())) % int(a.size());
                liveFocus = a[idx].id; showFocus = true;
            }
            return -2;
        }
        if (livePointer || mouse || touchCount() != 0) return -1;
        if (tool && !modal() && key == 3 && !showFocus && !live.busy) return 6;
        if (showFocus) {
            const auto visible = liveItems();
            if (std::any_of(visible.begin(), visible.end(), [&](const HudItem &i) { return i.id == liveFocus; }))
                return liveFocus;
            return -2;
        }
        if (key == 4 && !modal()) return 11;
        return -2;
    }
    const LiveTarget *threat() const {
        if (live.beasts.empty()) return nullptr;
        auto next = std::find_if(live.beasts.begin(), live.beasts.end(),
                                 [](const auto &b) { return b.eligible; });
        return next == live.beasts.end() ? &live.beasts.front() : &*next;
    }
    template<class Ground> void sessionInput(const Campaign &view, int id, float x, float y, Ground ground) {
        action.clear();
        back = info = false;
        if (id >= 300 && id <= 303) {
            float gx, gz;
            if (id == 303 || !wallMode()) cancelStroke();
            else if (ground(gx,gz)) traceWall(id,gx,gz);
            else if (id != 301) cancelStroke();
            return;
        }
        if (!id) id = page == 4 ? 82 : page == 11 ? settlementBack() : page == 10 ? 132 : page == 9 ? 130 : page ? 81 : tool ? 19 : 10;
        if (id == 6) {
            if (tool && !modal()) performPick(x, y, [&] { return ground(pointX, pointZ); });
            return;
        }
        // A stale event cannot select an item that has left the panel.
        for (const auto &i : liveItems()) {
            if (i.id != id) continue;
            game = &view;
            choosePanel(id);
            if (info) {
                page = 5;
                info = false;
            }
            game = nullptr;
            break;
        }
    }
    int hiringHit(float x, float y) const {
        return standaloneHiring ? itemAt(x, y) : -1;
    }
    bool hiringInput(int id) {
        if (!standaloneHiring) return false;
        action.clear();
        const auto visible = liveItems();
        if (std::none_of(visible.begin(), visible.end(), [&](const HudItem &item) { return item.id == id; }))
            return false;
        if (id == 84 || id == 82 || id == 83)
            choosePanel(id);
        else if (!editHiringPage(id))
            editCrew(id);
        return action == "hire";
    }
    bool hiringLeaving() const { return standaloneHiring && page == 4; }
    bool hiringLeaveAccepted() const { return standaloneHiring && back; }
    void setHiringInstruction(const std::string &text) {
        if (hiringInstruction_ == text) return;
        hiringInstruction_ = text; hiringPage_ = 0; reflowHiringInstruction();
    }
    // El host confirma el éxito de la contratación adicional; un rechazo deja
    // el modal y la selección intactos para que la persona pueda corregirla.
    void extraAccepted() {
        if (page == 3 && !live.hiring) {
            page = 0;
            crew = {};
            extraCenterId.clear();
            feedback.clear();
        }
    }
#ifdef WILD_HUD_TEST
    int testHireCost() const { return hireCost(); }
    int testLiveFocus() const { return showFocus ? liveFocus : -1; }
    float testHiringFooter() const { return cards(true).footer(); }
    bool testCompactHiring() const { return compactHiring(); }
    std::array<std::array<float, 4>, 2> testHiringStatusRects() const {
        const auto g = cards(true);
        const float available = g.w - 2 * g.pad, footer = g.footer();
        const bool compact = compactHiring();
        const float costFont = compact ? 13.f : 16.f, noticeFont = compact ? 12.f : 14.f;
        return {{{float(width) / 2 - available / 2, footer - 14 - costFont / 2, available, costFont},
                 {float(width) / 2 - available / 2, (compact ? footer - 29 : footer - 33) - noticeFont / 2,
                  available, noticeFont}}};
    }
    std::size_t testHiringPages() const { return hiringPageCount(); }
    std::size_t testHiringPage() const { return hiringPage_; }
    const std::vector<std::string> &testHiringLines() const { return hiringLines_; }
    std::array<float, 4> testHiringInstructionRect() const {
        auto grid = cards(true);
        auto r = grid.tile(3);
        return {grid.x + grid.pad, r.y + r.h + (compactHiring() ? 0.f : 3.f), grid.w - 2 * grid.pad,
                instructionHeight() + (compactHiring() ? 0.f : 2.f)};
    }
    std::array<float, 4> testHiringTile(int i) const {
        auto r = cards(true).tile(i);
        return {r.x, r.y, r.w, r.h};
    }
    std::vector<std::array<float, 5>> testControls() const {
        std::vector<std::array<float, 5>> result;
        for (const auto &item : liveItems())
            result.push_back({float(item.id), item.r.x, item.r.y, item.r.w, item.r.h});
        return result;
    }
#endif
    void open(const WorldFrame &frame, const Campaign &campaign, const Preferences &prefs) {
        cameraTerrain(nullptr);
        presented.reset();
        world = &frame;
        game = &campaign;
        english = prefs.english;
        reducedMotion = prefs.reduced;
        graphicsMode = prefs.worldMode;
        effectsOn = prefs.sfx > 0;
        musicOn = prefs.musicOn;
        settingsChanged = false;
        fieldSettings(prefs.fieldRate,prefs.fieldHold);
        cameraFocus.cancel();
        homeX = frame.x;
        homeZ = frame.z;
        wild::villageFocus(homeX, homeZ, game->biome, game->buildings != 0, frame.items);
        villageX=homeX; villageZ=homeZ;
        refreshHome(frame.items);
        setHiringInstruction({});
        info = back = false;
        wallStarted = false;
        pointerAim = false;
        targetId.clear();
        extraCenterId.clear();
        material = 0;
        startX = startZ = 0;
        eventFrame = {};
        live = LiveHud{};
        action.clear();
        page = tool = 0;
        crew = {};
        feedback.clear();
        wasHiring = false;
        showFocus = false;
        cancelPointer();
        recenter();
    }
    float portraitScale() const { return wild::cameraScale(width, height); }
    void resize(int w, int h) {
        const float previous = portraitScale();
        const bool changed = width != std::max(1,w) || height != std::max(1,h);
        width = std::max(1, w);
        height = std::max(1, h);
        if (changed) eventFrame.cancel();
        if (changed && !hiringInstruction_.empty()) reflowHiringInstruction();
        if (world && previous != portraitScale()) {
            wild::resizeOrbit(camera, previous, portraitScale());
            correctHeight();
        }
    }
    void recenter() {
        goHome = true;
        eventFrame.cancel();
        eventFrame.manual = false;
        cameraFocus.cancel();
        camera = wild::homeOrbit(homeX, homeZ, game ? game->biome : -1,
                                 world && !world->items.empty(), portraitScale(),
                                 [this](float x,float z) { return world ? world->heightAt(x,z) : 0.f; });
        correctHeight();
    }
    void focusCenter(float x, float z, bool setHome = true, bool guide = false) {
        if (!world || !std::isfinite(x) || !std::isfinite(z) || !std::isfinite(world->heightAt(x, z)))
            return;
        eventFrame.cancel();
        if (setHome) {
            homeX = x;
            homeZ = z;
        }
        goHome = hasRemoteWindow();
        cameraFocus.start(camera, x, z, reducedMotion || goHome, guide);
        if (guide)
            cameraFocus.clearSight(camera,world->heightAt(x,z),world->cameraObstacles,
                                   world->biome,world->chunks,world->items,width,height,
                                   wild::guideInset(wild::HudActions(width,height,live.extra)));
        if (reducedMotion || goHome) {
            cameraFocus.advance(camera, 0);
            correctHeight();
        }
    }
    const wild::render::CameraFocus &guideFocus() const { return cameraFocus; }
    void focusVillage(float x, float z) {
        if (!world || !std::isfinite(x) || !std::isfinite(z) || !std::isfinite(world->heightAt(x,z))) return;
        homeX = x;
        homeZ = z;
        // Register the destination of Home without moving a camera the player just aimed.
    }
    void focusRaid(bool requested = false) {
        const auto *b = threat();
        if (!world || !b || !std::isfinite(world->heightAt(b->x,b->z))) return;
        cameraFocus.cancel();
        const bool wider = requested && eventFrame.overview(camera,b,live.beasts,width,height,
            wild::render::RaidRail(wild::HudActions(width,height,live.extra)),[&](WorldCamera &v) {
                const auto before = v;
                wild::panCamera(v,homeX,homeZ,0,0);
                return v.x==before.x && v.z==before.z &&
                       wild::liftCamera(v,[&](float x,float z){ return world->heightAt(x,z); });
            },[&](WorldCamera &v){ wild::clearCameraEye(v,*world,width,height); });
        if (!wider) eventFrame.alert(camera,*b,live.beasts,width,height);
        if (reducedMotion) { eventFrame.advance(camera,0,true); correctHeight(); }
    }
    void cancelPointer() {
        cancelStroke();
        live.field.cancelPointer();
        fieldConfirm=false;
        fieldFinger.active=false;
        livePointer = false;
        liveArmed = -1;
        liveDragged = false;
        groundGesture = false;
        mouse = 0;
        for (auto &p : touches)
            p.active = false;
        for (bool &b : arrows)
            b = false;
        for (bool &b : rotateKeys)
            b = false;
    }
    int activatedTool = 0;
    void event(const SDL_Event &e, float pixelsPerUnit = 1.f) {
        activatedTool = 0;
        if (liveEvent(e))
            return;
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST) {
            cancelPointer();
            return;
        }
        if (e.type == SDL_EVENT_KEY_DOWN || e.type == SDL_EVENT_KEY_UP) {
            bool down = e.type == SDL_EVENT_KEY_DOWN;
            SDL_Keycode k = e.key.key;
            if (k == SDLK_LEFT)
                arrows[0] = down;
            else if (k == SDLK_RIGHT)
                arrows[1] = down;
            else if (k == SDLK_UP)
                arrows[2] = down;
            else if (k == SDLK_DOWN)
                arrows[3] = down;
            else if (k == SDLK_Q)
                rotateKeys[0] = down;
            else if (k == SDLK_E)
                rotateKeys[1] = down;
            if (down && !e.key.repeat) {
                if (k == SDLK_ESCAPE)
                    back = true;
                else if (k == SDLK_R)
                    recenter();
                else if (k == SDLK_EQUALS || k == SDLK_PLUS || k == SDLK_KP_PLUS)
                    zoom(1);
                else if (k == SDLK_MINUS || k == SDLK_KP_MINUS)
                    zoom(-1);
            }
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_WHEEL) {
            zoom(e.wheel.y);
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN &&
            (e.button.button == SDL_BUTTON_LEFT || e.button.button == SDL_BUTTON_RIGHT)) {
            if (touchCount() || mouse)
                return;
            mouse = e.button.button;
            lastX = e.button.x;
            lastY = e.button.y;
            showFocus = false;
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_MOTION && mouse) {
            float x = e.motion.x, y = e.motion.y;
            // Mouse camera sensitivity uses window pixels.
            const float dx = (x - lastX) * pixelsPerUnit, dy = (y - lastY) * pixelsPerUnit;
            if (mouse == SDL_BUTTON_LEFT)
                pan(dx, dy);
            else
                orbit(dx, dy);
            lastX = x;
            lastY = y;
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_UP && mouse == e.button.button) {
            mouse = 0;
            return;
        }
        if (e.type == SDL_EVENT_FINGER_DOWN) {
            if (mouse)
                return;
            for (auto &p : touches)
                if (p.active && p.id == e.tfinger.fingerID)
                    return;
            for (auto &p : touches)
                if (!p.active) {
                    p = {e.tfinger.fingerID, e.tfinger.x * width, e.tfinger.y * height, true};
                    showFocus = false;
                    break;
                }
            return;
        }
        if (e.type == SDL_EVENT_FINGER_MOTION) {
            touchMove(e.tfinger.fingerID, e.tfinger.x * width, e.tfinger.y * height);
            return;
        }
        if (e.type == SDL_EVENT_FINGER_UP || e.type == SDL_EVENT_FINGER_CANCELED) {
            for (auto &p : touches)
                if (p.active && p.id == e.tfinger.fingerID) {
                    p.active = false;
                    break;
                }
            return;
        }
    }
    void update(float dt) {
        if (live.hiring != wasHiring) {
            showFocus = false;
            liveFocus = 0;
            hoverCard = -1;
            page = 0;
            tool = 0;
            crew = {};
            extraCenterId.clear();
            cancelPointer();
            wasHiring = live.hiring;
        }
        if (!std::isfinite(dt) || dt <= 0)
            return;
        dt = std::min(dt, .1f);
        if (cameraFocus.framing && rotateKeys[0] != rotateKeys[1]) cameraFocus.cancel();
        const bool held = mouse || touchCount() || livePointer || rotateKeys[0] || rotateKeys[1] ||
                          arrows[0] || arrows[1] || arrows[2] || arrows[3];
        const bool blocked = held || modal() || tool || cameraFocus.moving();
        if (live.active && eventFrame.notify(live,camera,width,height,blocked || live.paused))
            focusRaid();
        if (blocked) {
            if (livePointer && liveArmed==22) eventFrame.hold();
            else eventFrame.cancel();
        }
        if (cameraFocus.moving())
            cameraFocus.advance(camera, dt);
        else if (eventFrame.moving())
            eventFrame.advance(camera,dt,reducedMotion);
        if (rotateKeys[0] || rotateKeys[1]) eventFrame.interrupt();
        float step = dt * camera.distance * .55f;
        if (arrows[0] != arrows[1] || arrows[2] != arrows[3])
            pan((arrows[0] - arrows[1]) * step / .0017f / camera.distance,
                (arrows[3] - arrows[2]) * step / .0017f / camera.distance);
        camera.yaw += (rotateKeys[1] - rotateKeys[0]) * dt;
        correctHeight();
    }
    void draw(WildUI &ui, bool assetWarning = false, bool reading = false, int menuTool = 0) const {
        if (game && (live.active || live.hiring))
            drawLive(ui, assetWarning, reading, menuTool);
    }

  private:
    float homeX = 0, homeZ = 0, homeY=0, villageX=0, villageZ=0;
    bool homeBuilt=false;
    struct HudItem {
        int id;
        Rect r;
    };
    bool modal() const { return live.outcome || live.hiring || page != 0; }
    using Header = HudHeaderLayout;
    Header header() const { return hudHeaderLayout(width, height); }
    float hudHeaderBottom() const { return header().bottom(); }
    bool groundAt(float x, float y) const {
        const wild::HudActions actions(width, height, live.extra);
        return actions.groundAt(x, y, actions.placement(tool == 1 && !live.center));
    }
    // The painter, pointer hit tests and keyboard traversal share this grid.
    struct Sheet {
        float x, y, w, h, top, pad, gap, bottom;
        int count, cols;
        float footer() const { return y + h - (top < 43 ? 65 : top < 60 ? 72 : 84); }
        Rect tile(int index) const {
            int rows = (count + cols - 1) / cols;
            float cw = (w - 2 * pad - gap * (cols - 1)) / cols,
                  ch = (h - top - bottom - gap * (rows - 1)) / rows;
            int last = std::min(cols, count - index / cols * cols);
            return {x + pad + (index % cols + .5f * (cols - last)) * (cw + gap),
                    y + top + index / cols * (ch + gap), cw, ch};
        }
    };
    bool compactHiring() const {
        return width < 600 && height < 400 && live.hiring && !hiringInstruction_.empty();
    }
    bool repairAvailable() const {
        return live.canRepair && std::any_of(live.repairs.begin(), live.repairs.end(),
            [](const LiveTarget &t) { return t.eligible && !t.id.empty(); });
    }
    bool canSettle() const { return live.settlementCost>0 && !live.settlementCulture.empty(); }
    bool inspectingSite = false;
    int settlementBack() const { return inspectingSite ? 137 : 134; }
    bool canInspectSite() const { return showingProposal() && !live.proposal.markers.empty(); }
    bool canFound() const {
        return !live.busy && showingProposal() && live.proposal.valid && live.proposal.affordable;
    }
    bool blessingAvailable() const {
        return live.canBless && std::any_of(live.blessings.begin(),live.blessings.end(),
            [&](const LiveTarget &t) { return t.eligible && t.id==targetId; });
    }
    bool removalAvailable() const { return live.canWall && !live.removals.empty(); }
    const LiveTarget *removalQuote() const {
        if (live.canWall)
            for (const auto &t : live.removals)
                if (t.eligible && t.id == targetId && t.refund == removalRefund && t.blessed == removalBlessed)
                    return &t;
        return nullptr;
    }
    Sheet cards(bool staff = false) const {
        float W = float(width), H = float(height);
        bool narrow = W < 600, shortScreen = H < 450, tiny = narrow && H < 400;
        int count = staff ? 4 : page == 2 ? 8 : page == 6 ? (2 + int(repairAvailable()) + int(removalAvailable()) + int(canSettle())) : page == 7 ? 4 : 5;
        int cols = std::min(count, narrow ? 2 : count == 5 ? (W >= 720 ? 5 : 3) : 4);
        int rows = (count + cols - 1) / cols;
        float w = std::min(W - 16, cols * 175.f + 74), pad = narrow ? 28.f : shortScreen ? 29.f : 40.f;
        float top = tiny          ? 40.f
                    : shortScreen ? 51.f
                                  : 74.f,
              bottom = staff ? (tiny          ? 105.f
                                : shortScreen ? 118.f
                                              : 148.f)
                             : (tiny          ? 68.f
                                : shortScreen ? 78.f
                                              : 95.f);
        if (staff && compactHiring()) {
            top = 28.f;
            pad = 12.f;
            bottom = 101.f;
        }
        if (staff && live.hiring && !hiringInstruction_.empty())
            bottom += instructionHeight();
        float gap = shortScreen ? 4.f : 10.f;
        float h = std::min(H - 16, top + bottom + (rows - 1) * gap + rows * (staff ? 240.f : 190.f));
        return {(W - w) / 2, (H - h) / 2, w, h, top, pad, gap, bottom, count, cols};
    }
    static std::size_t utf8Count(const std::string &text) {
        std::size_t n = 0;
        for (unsigned char c : text)
            if ((c & 0xc0) != 0x80)
                ++n;
        return n;
    }
    // Prefer the entire narration. Reserve paging controls only when the
    // extra lines would take space needed by the hiring cards.
    bool pageHiring() const {
        if (compactHiring()) return hiringLines_.size() > 2;
        const int rows = width < 600 ? 2 : 1;
        const float spare = height - 16.f - 74.f - 148.f - (rows - 1) * 10.f - rows * 170.f;
        return hiringLines_.size() > 4 && hiringLines_.size() * 17.f + 8.f > spare;
    }
    float instructionHeight() const {
        if (compactHiring())
            return 44.f;
        return pageHiring() ? 76.f : std::max(76.f, float(hiringLines_.size()) * 17.f + 8.f);
    }
    std::size_t hiringPageCount() const {
        constexpr std::size_t perPage = 2;
        return pageHiring() ? (hiringLines_.size() + perPage - 1) / perPage : (hiringLines_.empty() ? 0 : 1);
    }
    void reflowHiringInstruction() {
        hiringLines_.clear();
        if (hiringInstruction_.empty())
            return;
        auto grid = cards(true);
        const float font = height < 450 ? 13.f : 14.f;
        const float side = compactHiring() ? 104.f : 12.f;
        const auto limit = std::max<std::size_t>(
            8, static_cast<std::size_t>((grid.w - 2 * grid.pad - side) / (font * .68f)));
        std::istringstream input(hiringInstruction_);
        std::string word, line;
        while (input >> word) {
            if (!line.empty() && utf8Count(line) + 1 + utf8Count(word) > limit) {
                hiringLines_.push_back(std::move(line));
                line.clear();
            }
            if (!line.empty())
                line += ' ';
            line += word;
        }
        if (!line.empty())
            hiringLines_.push_back(std::move(line));
        if (hiringPageCount())
            hiringPage_ = std::min(hiringPage_, hiringPageCount() - 1);
        else
            hiringPage_ = 0;
    }
    // Same corner sizes and tile positions as drawLoadingFrame and paper in Wild UI.
    void paper(WildUI &ui, float x, float y, float w, float h, float top, const std::string &title) const {
        float c = std::min({w * .15f, h * .31f, top < 60 ? 51.f : 76.f}), ch = c * .825f, inset = c * .32f,
              dx = c * .966f;
        ui.sprite("frame_center", x + inset, y + inset, w - inset * 2, h - inset * 2);
        ui.sprite("frame_top", x + dx, y + c * .22f, w - 2 * dx, c * .19f);
        ui.sprite("frame_bottom", x + dx, y + h - c * .45f, w - 2 * dx, c * .1975f);
        ui.sprite("frame_left", x + c * .245f, y + c * .79f, c * .19f, h - c * 1.58f);
        ui.sprite("frame_right", x + w - c * .4325f, y + c * .79f, c * .19f, h - c * 1.58f);
        ui.sprite("frame_tl", x, y, c, ch);
        ui.sprite("frame_tr", x + w - c, y, c, ch);
        ui.sprite("frame_bl", x, y + h - ch, c, ch);
        ui.sprite("frame_br", x + w - c, y + h - ch, c, ch);
        float ph = std::min(top - 7, w * .16f), pw = std::min(w - c * 2, ph * 5.7f);
        ui.sprite("sheet-title", x + (w - pw) * .5f, y, pw, ph);
        ui.text(title, x + w / 2, y + ph * .5f, ph * .5f, pw * .75f, 0xfff2d5ff, true);
    }
    void choice(WildUI &ui, const HudItem &item, const std::string &icon, const std::string &label,
                const std::string &detail, bool enabled, bool priced) const {
        auto r = item.r;
        bool selected = enabled && (showFocus ? liveFocus == item.id : hoverCard == item.id);
        if (r.h < 91) {
            float d = std::min(r.w * .32f, r.h - 7), w = r.w - d - 16, mid = r.x + d + 9 + w * .5f;
            ui.sprite(selected ? "primary" : "button", r.x, r.y, r.w, r.h, enabled ? 0xffffffff : 0xbdb3a8ff);
            ui.sprite(icon, r.x + 6, r.y + (r.h - d) / 2, d, d);
            ui.text(label, mid, r.y + r.h * .35f, 14, w);
            if (priced)
                ui.sprite("hud-coin", mid - 20, r.y + r.h * .68f - 7, 13, 14);
            ui.text(detail, mid + (priced ? 8 : 0), r.y + r.h * .68f, 13, w, 0xffd675ff);
            if (showFocus && liveFocus == item.id)
                ui.sprite("focus", r.x, r.y, r.w, r.h);
            return;
        }
        ui.sprite(selected ? "sheet-chosen" : "sheet-card", r.x, r.y, r.w, r.h,
                  enabled ? 0xffffffff : 0xbdb3a8ff);
        float size = std::min(r.w * .78f, r.h * .53f), mid = r.x + r.w / 2;
        ui.sprite(icon, mid - size / 2, r.y + (r.h * .61f - size) / 2, size, size,
                  enabled ? 0xffffffff : 0xaca8a1ff);
        float font = std::clamp(r.h * .13f, 13.f, 19.f);
        ui.text(label, mid, r.y + r.h * (detail.empty() ? .79f : .718f), font, r.w - 12,
                enabled ? 0xfff4d2ff : 0xead8c3ff);
        if (!detail.empty()) {
            float cy = r.y + r.h * .866f;
            float coin = priced ? std::min(20.f, font * 1.05f) : 0.f;
            float textWidth = std::min(r.w - 16 - coin, float(detail.size()) * font * .59f);
            if (priced)
                ui.sprite("hud-coin", mid - (textWidth + coin) / 2 - 1, cy - coin / 2, coin * .89f, coin);
            ui.text(detail, mid + coin * .5f, cy, std::min(16.f, font * .92f), textWidth,
                    enabled ? 0xffd675ff : 0xe9ceb5ff);
        }
        if (showFocus && liveFocus == item.id)
            ui.sprite("focus", r.x, r.y, r.w, r.h);
    }
    Rect settlementRect() const {
        const float w=std::min(width-16.f,440.f),h=std::min(height-16.f,168.f);
        return {(width-w)/2,height-h-8.f,w,h};
    }
    std::vector<HudItem> liveItems() const {
        std::vector<HudItem> v;
        if (!live.active && !live.hiring) return v;
        auto add = [&](int id, float x, float y, float w, float h) { v.push_back({id, {x, y, w, h}}); };
        const float W = float(width), H = float(height);
        if (live.outcome) {
            const float w = std::min(190.f, (W - 68.f) * .5f);
            if (live.outcome > 0) add(170, W/2 - w - 6, H/2 + 22, w, 46);
            add(171, live.outcome > 0 ? W/2 + 6 : (W-w)/2, H/2 + 22, w, 46);
            return v;
        }
        if ((live.hiring || page == 3) && page != 4) {
            const auto grid = cards(true);
            for (int i = 0; i < 4; i++) {
                auto t = grid.tile(i);
                float y = t.y + t.h - (compactHiring() ? 44 : t.h < 150 ? 49 : 54);
                add(60 + i, t.x + 6, y, 44, 44);
                add(70 + i, t.x + t.w - 50, y, 44, 44);
            }
            if (live.hiring && hiringPageCount() > 1) {
                const auto t = grid.tile(3);
                const float y = t.y + t.h + (compactHiring() ? 0.f : 35.f);
                add(160, compactHiring() ? grid.x + grid.pad : W / 2 - 92, y, 44, 44);
                add(161, compactHiring() ? grid.x + grid.w - grid.pad - 44 : W / 2 + 48, y, 44, 44);
            }
            float cy = grid.footer();
            bool canLeave = live.hiring || (!standaloneHiring && live.extra);
            float w = std::min(146.f, (grid.w - 2 * grid.pad - 14) / 2);
            add(80, W / 2 + (canLeave ? 7 : -w / 2), cy, w, 44);
            if (canLeave)
                add(live.hiring ? 84 : 81, W / 2 - w - 7, cy, w, 44);
            return v;
        }
        if (page == 5) {
            add(81, W/2-65, H/2+46, 130, 44);
            return v;
        }
        if (page == 1 || page == 12 || page == 13) {
            const float pw=std::min(W-16,410.f), ph=std::min(H-16,330.f);
            const float x=(W-pw)/2, y=(H-ph)/2, top=std::min(66.f,ph*.21f);
            const int count=page==12 ? 4 : 5;
            const float step=(ph-top-22)/count;
            const int commands[]={16,18,201,17,81}, options[]={202,203,204,81}, modes[]={210,211,212,213,81};
            const auto *ids=page==1 ? commands : page==12 ? options : modes;
            for (int i=0;i<count;++i)
                add(ids[i],x+32,y+top+i*step,pw-64,step-4);
            return v;
        }
        if (page == 2 || page == 6 || page == 7 || page == 8) {
            const auto grid = cards();
            // Price is presentation order only. Commands always use species IDs.
            std::array<int, 8> order{0,1,2,3,4,5,6,7};
            if (page == 2) std::sort(order.begin(), order.end(), [&](int a,int b) {
                if (live.seedPrices[a]!=live.seedPrices[b]) return live.seedPrices[a]<live.seedPrices[b];
                return a<b;
            });
            for (int i = 0; i < grid.count; i++) {
                int id = page == 2 ? 40 + order[i] : (page == 6 ? 100 : page == 7 ? 110 : 120) + i;
                if (page == 6) {
                    if (id >= 102 && !repairAvailable()) ++id;
                    if (id >= 103 && !removalAvailable()) ++id;
                }
                v.push_back({id, grid.tile(i)});
            }
            const float bottom = grid.y + grid.h - grid.bottom + (grid.top < 43 ? 4 : 9);
            const bool canHarvest = page == 2 && !live.harvest.empty();
            add(81, W / 2 - (canHarvest ? 134 : 65), bottom, 130, 44);
            if (canHarvest) add(48, W / 2 + 4, bottom, 130, 44);
            return v;
        }
        if (page == 11) {
            if (inspectingSite) {
                add(137, 10, 10, 106, 44);
                return v;
            }
            const auto panel=settlementRect();
            const float bw=(panel.w-60)/3, x=panel.x+22, y=panel.y+panel.h-65;
            add(134,x,y,bw,44);
            add(136,x+bw+8,y,bw,44);
            add(135,x+2*(bw+8),y,bw,44);
            return v;
        }
        if (page == 9 || page == 10 || page == 4) {
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            float bw = (pw - 76) / 2;
            const int cancel = page == 10 ? 132 : page == 9 ? 130 : 82;
            add(cancel, x + 32, y + ph - 74, bw, 44);
            add(cancel + 1, x + 44 + bw, y + ph - 74, bw, 44);
            return v;
        }
        wild::HudActions actions(width, height, live.extra);
        for (int id : actions.column) {auto r=actions.rect(id);add(id,r.x,r.y,r.w,r.h);}
        if (live.raid && !live.beasts.empty() && !tool) {
            auto r = actions.alert();
            add(22,r.x,r.y,r.w,r.h);
        }
        for (int id : {11,12}) {auto r=wild::playerRect(width,height,id);add(id,r.x,r.y,r.w,r.h);}
        if (live.extra) {auto r=actions.hire();add(15,r.x,r.y,r.w,r.h);}
        {auto r=actions.rect(actions.energyId);add(actions.energyId,r.x,r.y,r.w,r.h);}
        if (returnEnabled && !homeVisible()) {
            const auto bar = header();
            const auto player = wild::playerRect(width,height,11);
            const float bh = std::max(44.f, 52.f*bar.scale);
            const float bw = std::min(actions.rect(17).x-bar.margin()-8, std::max(112.f,154.f*bar.scale));
            const float y = player.y - bh - 8;
            if (bw>=88 && y>bar.bottom())
                add(centerButton,bar.margin(),y,bw,bh);
        }
        if (tool) {
            const auto buttons = actions.placement(tool == 1 && !live.center);
            auto addButton = [&](int id, wild::HudActions::Rect r) {
                if (r.w > 0) add(id, r.x, r.y, r.w, r.h);
            };
            addButton(19, buttons.cancel);
            addButton(20, buttons.accept);
        }
        return v;
    }
    int itemAt(float x, float y) const {
        auto a = liveItems();
        for (auto it = a.rbegin(); it != a.rend(); ++it)
            if (it->r.hit(x, y))
                return it->id;
        return -1;
    }
    bool editHiringPage(int id) {
        if (live.hiring && id == 160 && hiringPage_ > 0) {
            --hiringPage_;
            return true;
        }
        if (live.hiring && id == 161 && hiringPage_ + 1 < hiringPageCount()) {
            ++hiringPage_;
            return true;
        }
        return false;
    }
    bool canConfirmCrew() const {
        if (!hireQuote().payable(hireFunds())) return false;
        if (live.hiring) return true;
        if (!live.extra) return false;
        if (extraCenterId.empty()) return live.staffCenters.size() <= 1;
        return std::any_of(live.staffCenters.begin(),live.staffCenters.end(),[&](const LiveTarget &c) {
            return c.eligible && c.id==extraCenterId;
        });
    }
    bool editCrew(int id) {
        if (id >= 60 && id < 64) {
            crew[id - 60] = std::max(0, crew[id - 60] - 1);
            return true;
        }
        if (id >= 70 && id < 74) {
            int i = id - 70;
            if ((live.hiring || game->time < live.shiftEnds[i % 2]) && crew[i] < 999)
                crew[i]++;
            return true;
        }
        if (id == 80) {
            if (canConfirmCrew())
                action = live.hiring ? "hire" : "extra";
            return true;
        }
        return false;
    }
    void choose(int id) {
        if (id == centerButton) {
            cancelPointer();
            recenter();
            return;
        }
        if (id != 22) return choosePanel(id);
        if (live.busy || live.outcome) return;
        hoverCard = -1;
        focusRaid(true);
    }
    void choosePanel(int id) {
        selectAction(id);
        touchTool();
    }
    void selectAction(int id) {
        hoverCard = -1;
        // Keep the offer and its markers live, but remove every purchase target
        // until the player returns to the confirmation sheet.
        if (page == 11 && inspectingSite) {
            if (id == 137) {
                inspectingSite = false;
                liveFocus = 134;
                showFocus = true;
            }
            return;
        }
        if (live.busy && id != 19 && id != 81 && id != 82 && id != 132 && id != 134 && id != 160 && id != 161)
            return;
        if (live.outcome) {
            if (id == 170 && live.outcome > 0) action = "continuePostgame";
            if (id == 171) back = true;
            return;
        }
        if (editHiringPage(id)) return;
        // Opening a different sheet invalidates the keyboard target underneath it.
        if (id == 10 || id == 13 || id == 14 || id == 15 || id == 21 || id == 101) {
            liveFocus = 0;
            showFocus = false;
        }
        if (id == 13 || id == 14 || id == 21 || (id == 23 && live.canBless)) {
            pointerAim = false;
            wallStarted = false;
            tool = 0;
            feedback.clear();
        }
        if (id == 10) {
            cancelPointer();
            page = 1;
            return;
        }
        if (id == 11) {
            action = "pause";
            return;
        }
        if (id == 12) {
            action = "speed";
            return;
        }
        if (id == 13) {
            if (live.center || canSettle()) {
                cancelPointer();
                page = 6;
                return;
            }
            if (!live.canCenter)
                return;
            tool = 1;
            page = 0;
            showFocus = false;
            feedback.clear();
            return;
        }
        if (id == 14) {
            cancelPointer();
            page = 2;
            return;
        }
        if (id == 15) {
            if (live.extra) {
                cancelPointer();
                pointerAim = wallStarted = false;
                feedback.clear();
                crew = {};
                extraCenterId.clear();
                tool = live.staffCenters.size() > 1 ? 12 : 0;
                page = tool ? 0 : 3;
                if (live.staffCenters.size()==1) extraCenterId=live.staffCenters.front().id;
            }
            return;
        }
        if (id == 16) {
            page = 0;
            info = true;
            cancelPointer();
            return;
        }
        if (id == 17) {
            cancelPointer();
            page = 4;
            liveFocus = 82;
            showFocus = true;
            return;
        }
        if (id == 201 || id == 202) {
            page=id==201?12:13;
            liveFocus=id==201?202:210+graphicsMode;
            return;
        }
        if (id == 203 || id == 204 || (id>=210 && id<=213)) {
            if (id==203) effectsOn=!effectsOn;
            else if (id==204) musicOn=!musicOn;
            else { graphicsMode=id-210; page=12; liveFocus=202; }
            settingsChanged=true;
            return;
        }
        if (id == 18) {
            page = 0;
            action = "save";
            return;
        }
        if (id == 19) {
            tool = 0;
            wallStarted = false;
            pointerAim = false;
            feedback.clear();
            return;
        }
        if (id == 20) {
            if (live.center || !live.canCenter)
                return;
            tool = 0;
            action = "recommended";
            return;
        }
        if (id == 48 && page == 2 && !live.harvest.empty()) {
            tool = 11;
            page = 0;
            pointerAim = showFocus = false;
            feedback.clear();
            return;
        }
        if (id >= 40 && id < 48) {
            crop = id - 40;
            tool = 2;
#ifndef __EMSCRIPTEN__
            // Web uses the browser clock, including while simulation is suspended.
            if (!live.initialPreparation) lastSowing = std::max<Uint64>(1, SDL_GetTicks());
#endif
            page = 0;
            showFocus = false;
            feedback.clear();
            return;
        }
        if (id == 21) {
            cancelPointer();
            page = 7;
            return;
        }
        if (id == 23) {
            if (live.canBless && !live.blessings.empty()) {
                tool = 8;
                pointerAim = false;
                showFocus = false;
            } else if (live.canBless)
                feedback = english ? "You need a live crop or a wall" : "Necesitas una planta viva o un muro";
            return;
        }
        if (page == 11 && id == 136 && canInspectSite()) {
            inspectingSite = true;
            liveFocus = 137;
            showFocus = true;
            return;
        }
        if (page==11 && (id==134 || id==135)) {
            if (id==135 && !canFound()) return;
            if (id==135) action="foundVillage";
            else tool=0;
            live.proposal={};
            page=0;
            showFocus=false;
            return;
        }
        if (id==104 && page==6 && canSettle()) {
            tool=13;
            page=0;
            pointerAim=showFocus=false;
            feedback.clear();
            return;
        }
        if (id == 133 && page == 10) {
            page = 0;
            showFocus = false;
            if (removalQuote()) action = "removeWall";
            else {
                targetId.clear();
                feedback = english ? "Wall changed. Choose again" : "El tramo ha cambiado. Vuelve a elegir";
            }
            return;
        }
        if (id == 130 || id == 132) {
            tool = 0;
            showFocus = false;
            page = 0;
            targetId.clear();
            return;
        }
        if (id == 131) {
            if (blessingAvailable()) action = "bless";
            else {
                targetId.clear();
                feedback = english ? "Target no longer available" : "Objetivo ya no disponible";
            }
            page = 0;
            return;
        }
        if (id == 100) {
            if (live.canCenter) {
                page = 0;
                tool = 1;
                showFocus = false;
            }
            return;
        }
        if (id == 101) {
            if (live.canWall)
                page = 8;
            return;
        }
        if (id == 102 || id == 103) {
            if (id == 102 ? repairAvailable() : removalAvailable()) {
                page = 0;
                tool = id == 102 ? 9 : 10;
                pointerAim = false;
                showFocus = false;
                feedback.clear();
            }
            return;
        }
        if (id >= 110 && id < 114) {
            int n = id - 110;
            if (live.unlocked[n] && live.enabled[n] && (n != 0 || live.cooldown <= 0)) {
                tool = 4 + n;
                page = 0;
                pointerAim = false;
                showFocus = false;
            }
            return;
        }
        if (id >= 120 && id < 125) {
            int n = id - 120;
            if (live.canWall && live.capacity[n] > 0) {
                material = n;
                tool = 3;
                wallStarted = false;
                pointerAim = false;
                page = 0;
                showFocus = false;
            }
            return;
        }
        if (editCrew(id)) return;
        if (id == 81) {
            if (page == 12 || page == 13) {
                liveFocus=page==12?201:202;
                page=page==12?1:12;
                return;
            }
            if (page == 3) { extraCenterId.clear(); if (tool==12) tool=0; }
            page = 0;
            return;
        }
        if (id == 82) {
            page = 0;
            showFocus = false;
            return;
        }
        if (id == 83) {
            page = 0;
            back = true;
            cancelPointer();
            return;
        }
        if (id == 84) {
            choose(17);
            return;
        }
    }
    wild::campaign::workforce::Quote hireQuote() const {
        return wild::campaign::workforce::quote(crew, live.youngWage, live.olderWage,
                                                live.hiring ? 0 : std::max(0., game->time), live.shiftEnds);
    }
    int crewReserve() const { return live.hiring ? live.hiringReserve : live.extraReserve; }
    int hireFunds() const {
        const int balance = standaloneHiring ? hiringBalance : game->money;
        return balance - crewReserve();
    }
    int hireCost() const { return hireQuote().cost; }
    bool pickGround(float x, float y) { return groundAt(x, y, pointX, pointZ); }
    bool groundAt(float x, float y, float &hitX, float &hitZ) const {
        if (!world) return false;
        return wild::pickWorldGround(presentedCamera(), width, height, x, y, hitX, hitZ,
                                     [this](float px, float pz) { return world->heightAt(px, pz); });
    }
    const LiveTarget *targetAt(float x, float y, const std::vector<LiveTarget> &targets) const {
        const auto &view = presentedCamera();
        float pitch = std::clamp(view.pitch, .08f, 1.48f), dist = std::clamp(view.distance, 2.f, 300.f);
        float sy = std::sin(view.yaw), cy = std::cos(view.yaw), sp = std::sin(pitch),
              cp = std::cos(pitch);
        float ex = view.x + dist * sy * cp, ey = view.y + dist * sp, ez = view.z + dist * cy * cp;
        float fx = -sy * cp, fy = -sp, fz = -cy * cp, rx = cy, rz = -sy, ux = -sy * sp, uy = cp,
              uz = -cy * sp;
        float best = 1e30f;
        const LiveTarget *selected = nullptr;
        for (const auto &t : targets) {
            if (!t.eligible || t.id.empty())
                continue;
            float dx = t.x - ex, dy = t.y + std::max(.1f, t.radius) - ey, dz = t.z - ez;
            float depth = dx * fx + dy * fy + dz * fz;
            if (depth <= .1f || depth > 450)
                continue;
            float k = std::tan(20 * pi / 180),
                  px = (.5f + (dx * rx + dz * rz) / (depth * k * (float(width) / height)) * .5f) * width;
            float py = (.5f - (dx * ux + dy * uy + dz * uz) / (depth * k) * .5f) * height;
            float radius = std::max(22.f, t.radius * height / (2 * depth * k)),
                  d = std::hypot(x - px, y - py);
            if (d <= radius && d < best) {
                best = d;
                selected = &t;
            }
        }
        return selected;
    }
    bool pickTarget(float x, float y, const std::vector<LiveTarget> &targets) {
        const auto *selected = targetAt(x, y, targets);
        if (!selected)
            return false;
        targetId = selected->id;
        pointX = selected->x;
        pointZ = selected->z;
        return true;
    }
    bool performPick(float x, float y) {
        return performPick(x, y, [&] { return pickGround(x, y); });
    }
    template<class Ground> bool performPick(float x, float y, Ground ground) {
        touchTool();
        if (tool == 13) {
            if (!canSettle() || !ground()) return false;
            settlementCulture=live.settlementCulture;
            settlementCost=live.settlementCost;
            live.proposal={};
            action="previewVillage";
            page=11;
            inspectingSite=false;
            pointerAim=false;
            liveFocus=134;
            showFocus=true;
            return true;
        }
        if (tool == 12) {
            if (!live.extra) return false;
            const auto *selected=targetAt(x,y,live.staffCenters);
            if (!selected) return false;
            extraCenterId=selected->id;
            page=3;
            pointerAim=showFocus=false;
            return true;
        }
        if (tool == 11) {
            if (!pickTarget(x,y,live.harvest)) return false;
            action = "harvest";
            pointerAim = false;
            return true;
        }
        if (tool == 10) {
            const auto *selected = targetAt(x, y, live.removals);
            if (!live.canWall || !selected) return false;
            targetId = selected->id;
            removalRefund = selected->refund;
            removalBlessed = selected->blessed;
            pointerAim = false;
            page = 10;
            liveFocus = 132;
            showFocus = true;
            return true;
        }
        if (tool == 9) {
            if (!live.canRepair || !pickTarget(x, y, live.repairs)) return false;
            action = "repair";
            pointerAim = false;
            return true;
        }
        if (tool == 8) {
            if (!live.canBless || !pickTarget(x, y, live.blessings))
                return false;
            pointerAim = false;
            page = 9;
            liveFocus = 130;
            showFocus = true;
            return true;
        }
        if (tool >= 4 && tool <= 7) {
            int n = tool - 4;
            if (!live.unlocked[n] || !live.enabled[n] || (n == 0 && live.cooldown > 0))
                return false;
            if (n == 0) {
                if (!ground())
                    return false;
                action = "shield";
            } else {
                if (!pickTarget(x, y, n == 3 ? live.beasts : live.crops))
                    return false;
                action = n == 1 ? "growth" : n == 2 ? "multiply" : "attack";
            }
            pointerAim = false;
            return true;
        }
        if (!ground())
            return false;
        if (tool == 3) {
            if (!live.canWall || live.capacity[material] <= 0)
                return false;
            wallBends.clear();
            if (!wallStarted) {
                startX = pointX;
                startZ = pointZ;
                wallStarted = true;
                return true;
            }
            action = "wall";
            wallStarted = false;
            pointerAim = false;
            return true;
        }
        if (tool == 1 && !live.canCenter)
            return false;
        action = tool == 1 ? "center" : "plant";
        if (tool==1 && live.initialPreparation) tool=0; // the first center hands off to guided sowing
        pointerAim = false;
        return true;
    }
    bool liveEvent(const SDL_Event &e) {
        if (!live.available && !live.active && !live.hiring)
            return false;
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST) {
            cancelPointer();
            groundGesture = false;
            return false;
        }
        bool active = live.active || live.hiring;
        if ((e.type==SDL_EVENT_KEY_DOWN || e.type==SDL_EVENT_KEY_UP) &&
            (e.key.key==SDLK_RETURN || e.key.key==SDLK_SPACE) &&
            (fieldConfirm || !e.key.repeat) && confirmField(e.type==SDL_EVENT_KEY_DOWN)) return true;
        if ((e.type==SDL_EVENT_GAMEPAD_BUTTON_DOWN || e.type==SDL_EVENT_GAMEPAD_BUTTON_UP) &&
            e.gbutton.button==SDL_GAMEPAD_BUTTON_SOUTH &&
            confirmField(e.type==SDL_EVENT_GAMEPAD_BUTTON_DOWN)) return true;
        if (e.type == SDL_EVENT_KEY_DOWN && !e.key.repeat) {
            auto k = e.key.key;
            if (active) {
                pointerAim = false;
                if (k == SDLK_ESCAPE) {
                    if (live.outcome) { choose(171); return true; }
                    if (page == 12 || page == 13) { choose(81); return true; }
                    if (page == 11) { choose(settlementBack()); return true; }
                    if (page == 10) { choose(132); return true; }
                    if (page == 4) {
                        page = 0;
                        showFocus = false;
                        return true;
                    }
                    if (live.hiring) {
                        choose(17);
                        return true;
                    }
                    if (modal()) {
                        if (page == 3) extraCenterId.clear();
                        page = 0;
                        showFocus = false;
                        return true;
                    }
                    if (tool) {
                        choose(19);
                        return true;
                    }
                    choose(17);
                    return true;
                }
                if (k == SDLK_TAB || k == SDLK_RETURN || k == SDLK_SPACE) {
                    const int code = k == SDLK_TAB ? ((e.key.mod & SDL_KMOD_SHIFT) ? 2 : 1)
                                                  : k == SDLK_RETURN ? 3 : 4;
                    const int id = sessionKey(code);
                    if (id == 6) {
                        feedback.clear();
                        if (!performPick(width * .5f, height * .5f))
                            feedback = english ? "No valid target here" : "No hay objetivo válido aquí";
                    } else if (id > 0) choose(id);
                    if (id != -1) return true;
                }
                if (!modal() && k == SDLK_P) {
                    choose(11);
                    return true;
                }
                if (!modal() && k == SDLK_B) {
                    choose(13);
                    return true;
                }
                if (!modal() && k == SDLK_C) {
                    choose(14);
                    return true;
                }
                if (!modal() && k == SDLK_M) {
                    choose(21);
                    return true;
                }
                if (!modal() && k == SDLK_H) {
                    choose(15);
                    return true;
                }
                if (!modal() && k == SDLK_X) {
                    choose(12);
                    return true;
                }
                if (!modal() && k == SDLK_I) {
                    choose(16);
                    return true;
                }
                if (!modal() && k == SDLK_S) {
                    choose(18);
                    return true;
                }
                if (!modal() && tool == 1 && k == SDLK_N) {
                    choose(20);
                    return true;
                }
                if (modal())
                    return true;
            }
        }
        if (active && modal() && e.type == SDL_EVENT_MOUSE_WHEEL)
            return true;
        bool down = (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN && e.button.button == SDL_BUTTON_LEFT) ||
                    e.type == SDL_EVENT_FINGER_DOWN;
        bool up = (e.type == SDL_EVENT_MOUSE_BUTTON_UP && e.button.button == SDL_BUTTON_LEFT) ||
                  e.type == SDL_EVENT_FINGER_UP;
        bool finger = e.type == SDL_EVENT_FINGER_DOWN || e.type == SDL_EVENT_FINGER_UP ||
                      e.type == SDL_EVENT_FINGER_MOTION || e.type == SDL_EVENT_FINGER_CANCELED;
        float x = finger ? e.tfinger.x * width : (down || up ? e.button.x : e.motion.x),
              y = finger ? e.tfinger.y * height : (down || up ? e.button.y : e.motion.y);
        if (e.type == SDL_EVENT_MOUSE_MOTION)
            hoverCard = active && modal() ? itemAt(x, y) : -1;
        if (active && tool && !modal() &&
            (down || e.type == SDL_EVENT_MOUSE_MOTION || e.type == SDL_EVENT_FINGER_MOTION)) {
            pointerAim = true;
            cursorX = x;
            cursorY = y;
        }
        if (finger && !stroke.empty()) {
            if (down && liveFinger != e.tfinger.fingerID) {
                // A second finger switches to normal two-finger navigation.
                cancelStroke();
                touches[0] = {liveFinger, pressX, pressY, true};
                return false;
            }
            if (e.tfinger.fingerID != liveFinger) return true;
            pressX = x; pressY = y;
            float gx, gz;
            if (e.type == SDL_EVENT_FINGER_CANCELED || !active) cancelStroke();
            else if (groundAt(x,y,gx,gz)) traceWall(up ? 302 : 301,gx,gz);
            else if (up) cancelStroke();
            return true;
        }
        if (down) {
            int id = itemAt(x, y);
            if (livePointer && finger && fieldFinger.active && fieldFinger.id!=e.tfinger.fingerID) {
                live.field.cancelPointer();
                touches[0]=fieldFinger;
                fieldFinger.active=livePointer=false;
                liveArmed=-1;
                return false;
            }
            if (livePointer)
                return true;
            if (active && !tool && !modal() && id<0 && !touchCount() && !mouse && live.field.begin(x,y)) {
                livePointer=true;
                liveTouch=finger;
                liveFinger=finger?e.tfinger.fingerID:0;
                if (finger) fieldFinger={liveFinger,x,y,true};
                liveArmed=-1;
                return true;
            }
            if (id >= 0 || (active && modal())) {
                livePointer = true;
                liveTouch = finger;
                liveFinger = finger ? e.tfinger.fingerID : 0;
                liveArmed = id;
                pressX = x;
                pressY = y;
                showFocus = false;
                if (id >= 0)
                    liveFocus = id;
                return true;
            }
            if (active && tool && !live.busy && groundAt(x, y)) {
                if (touchCount() || mouse) {
                    groundGesture = false;
                    return false;
                }
                if (finger && wallMode()) {
                    liveFinger = e.tfinger.fingerID;
                    pressX = x; pressY = y;
                    float gx, gz;
                    if (groundAt(x,y,gx,gz)) traceWall(300,gx,gz);
                    return true;
                }
                groundGesture = true;
                liveFinger = finger ? e.tfinger.fingerID : 0;
                liveTouch = finger;
                pressX = x;
                pressY = y;
                liveDragged = false;
            }
            return false;
        }
        if (livePointer) {
            if (finger != liveTouch || (finger && e.tfinger.fingerID != liveFinger))
                return true;
            if (fieldFinger.active) {
                fieldFinger.x=x; fieldFinger.y=y;
                if (up || e.type==SDL_EVENT_FINGER_CANCELED) fieldFinger.active=false;
            }
            if (live.field.held()) {
                if (e.type == SDL_EVENT_FINGER_CANCELED) live.field.cancelPointer();
                else if (up) live.field.release();
                else if (e.type == SDL_EVENT_MOUSE_MOTION || e.type == SDL_EVENT_FINGER_MOTION)
                    live.field.move(x,y);
            }
            if (e.type == SDL_EVENT_FINGER_CANCELED) {
                livePointer = false;
                liveArmed = -1;
                return true;
            }
            if (up) {
                int id = liveArmed;
                livePointer = false;
                liveArmed = -1;
                if (id >= 0 && itemAt(x, y) == id) {
                    choose(id);
                    if (id == 13 && tool == 1) activatedTool = 1;
                    if (id == 14 && page == 2) activatedTool = 2;
                }
                return true;
            }
            return true;
        }
        if (groundGesture) {
            if (finger != liveTouch || (finger && e.tfinger.fingerID != liveFinger)) {
                groundGesture = false;
                return false;
            }
            if (e.type == SDL_EVENT_MOUSE_MOTION || e.type == SDL_EVENT_FINGER_MOTION)
                if (std::hypot(x - pressX, y - pressY) >= 12)
                    liveDragged = true;
            if (e.type == SDL_EVENT_FINGER_CANCELED) {
                groundGesture = false;
                return false;
            }
            if (up) {
                bool tap = !liveDragged && std::hypot(x - pressX, y - pressY) < 12;
                groundGesture = false;
                if (tap && itemAt(x, y) < 0 && groundAt(x, y) && !live.busy && performPick(x, y)) {
                    feedback.clear();
                } else if (tap && !liveDragged)
                    feedback = english ? "No valid target here" : "No hay objetivo válido aquí";
                return false;
            }
        }
        return active && modal();
    }
    void drawLive(WildUI &ui, bool assetWarning, bool reading, int menuTool = 0) const {
        const float W = float(width), H = float(height);
        auto text = [&](const std::string &s, float x, float y, float size, float max,
                        uint32_t color = 0xfff4d2ff) { ui.text(s, x, y, size, max, color); };
        auto button = [&](const HudItem &i, const std::string &label, bool primary = false,
                          bool enabled = true) {
            auto r = i.r;
            ui.sprite(primary ? "primary" : "button", r.x, r.y, r.w, r.h, enabled ? 0xffffffff : 0x888888bb);
            if (showFocus && liveFocus == i.id)
                ui.sprite("focus", r.x, r.y, r.w, r.h);
            text(label, r.x + r.w / 2, r.y + r.h / 2, 17, r.w * .84f);
        };
        auto items = liveItems();
        if (live.outcome) {
            const bool won = live.outcome > 0;
            const float w = std::min(W - 16.f, 472.f);
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            paper(ui, (W-w)/2, H/2-101, w, 202, 54, won ? (english ? "Victory" : "Victoria") :
                                                            (english ? "Defeat" : "Derrota"));
            text((english ? "Nights survived  " : "Noches superadas  ") + std::to_string(game->nights),
                 W/2, H/2-13, 19, w-54, 0x431d0eff);
            for (const auto &item : items)
                button(item, item.id == 170 ? (english ? "Keep playing" : "Seguir jugando") :
                                              (english ? "Main menu" : "Menú principal"),
                       item.id == 170, !live.busy);
            return;
        }
        if (page==11) {
            if (inspectingSite) {
                for (const auto &i:items) if (i.id == 137) button(i,english?"Back":"Volver");
                return;
            }
            const auto r=settlementRect();
            paper(ui,r.x,r.y,r.w,r.h,42,english?"Found a village?":"¿Fundar un poblado?");
            const auto &p=live.proposal;
            std::string detail;
            if (!showingProposal())
                detail=live.busy ? (english?"Checking site...":"Comprobando terreno...")
                                 : (english?"Choose another site":"Elige otro lugar");
            else if (!p.valid) detail=english?"This site is unavailable":"Este terreno no está disponible";
            else if (!p.affordable) detail=english?"Not enough coins":"No hay monedas suficientes";
            else if (p.needsCenter) detail=english?"Needs its own work center":"Necesitará su propio centro";
            else detail=english?"Connected to a work center":"Conectado a un centro";
            text(std::to_string(settlementCost)+(english?" coins":" monedas"),W/2,r.y+56,18,r.w-48,0x431d0eff);
            text(detail,W/2,r.y+81,16,r.w-48,canFound()?0x431d0eff:0x82310aff);
            for (const auto &i:items)
                if (i.id==134) button(i,english?"Cancel":"Cancelar",true);
                else if (i.id==136) button(i,english?"View site":"Ver zona",false,canInspectSite());
                else if (i.id==135) button(i,english?"Found":"Fundar",false,canFound());
            return;
        }
        if (page == 10) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f);
            const float y = (H - ph) / 2;
            paper(ui, (W - pw) / 2, y, pw, ph, 54, english ? "Remove wall section?" : "¿Retirar este tramo?");
            const bool valid = removalQuote() != nullptr;
            text(valid ? (english ? "Refund  " : "Devolución  ") + std::to_string(removalRefund) +
                             (english ? " coins" : " monedas")
                       : (english ? "Wall changed. Choose again" : "El tramo ha cambiado. Vuelve a elegir"),
                 W / 2, y + 72, 18, pw - 52, 0x431d0eff);
            if (valid && removalBlessed)
                text(english ? "The blessing will be lost" : "Perderás la bendición",
                     W / 2, y + 104, 16, pw - 52, 0x82310aff);
            for (const auto &i : items)
                if (i.id == 132) button(i, english ? "Cancel" : "Cancelar", true);
                else if (i.id == 133) button(i, english ? "Remove" : "Retirar", false, valid && !live.busy);
            return;
        }
        if (page == 9) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            const bool valid=blessingAvailable();
            if (valid) {
                const bool plant=std::any_of(live.crops.begin(),live.crops.end(),
                    [&](const LiveTarget &t) { return t.id==targetId; });
                paper(ui, x, y, pw, ph, 54,
                      plant ? (english ? "Bless crop" : "Bendecir cultivo")
                            : (english ? "Bless wall" : "Bendecir muralla"));
                const auto effect=live.blessingSummary(plant,english);
                text(effect[0], W / 2, y + 64, 16, pw - 56, 0x431d0eff);
                text(effect[1], W / 2, y + 84, 15, pw - 56, 0x431d0eff);
                text(english ? "Spend the full awakening charge?" : "¿Gastar toda la carga de Despertar?",
                     W / 2, y + 113, 16, pw - 56, 0x82310aff);
            } else {
                paper(ui,x,y,pw,ph,54,english ? "Awakening" : "Despertar");
                text(english ? "Target no longer available" : "Objetivo ya no disponible",
                     W / 2, y + 84, 16, pw - 56, 0x431d0eff);
            }
            for (const auto &i : items)
                if (i.id == 130)
                    button(i, english ? "Cancel" : "Cancelar", true);
                else if (i.id == 131)
                    button(i, english ? "Confirm" : "Confirmar",false,valid);
            return;
        }
        if (page == 2 || page == 6 || page == 7 || page == 8) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            auto grid = cards();
            paper(ui, grid.x, grid.y, grid.w, grid.h, grid.top,
                  page == 2   ? (english ? "Grow" : "Cultivar")
                  : page == 6 ? (english ? "Build" : "Construir")
                  : page == 7 ? (english ? "Powers" : "Magias")
                              : (english ? "Wall material" : "Material de muro"));
            const char *es[] = {"Mijo", "Girasol", "Sorgo", "Maíz", "Batata", "Algodón", "Yuca", "Plátano"};
            const char *en[] = {"Millet",       "Sunflower", "Sorghum", "Maize",
                                "Sweet potato", "Cotton",    "Cassava", "Banana"};
            const char *spES[] = {"Escudo", "Crecimiento", "Multiplicar", "Ataque"};
            const char *spEN[] = {"Shield", "Growth", "Multiply", "Attack"};
            const char *wallES[] = {"Zarzas", "Madera", "Adobe", "Reforzado", "Piedra"};
            const char *wallEN[] = {"Thorns", "Wood", "Adobe", "Reinforced", "Stone"};
            for (const auto &item : items) {
                int id = item.id;
                if (id == 48) {
                    button(item, english ? "Harvest" : "Cosechar", true);
                    continue;
                }
                if (id == 81) {
                    button(item, english ? "Close" : "Cerrar");
                    continue;
                }
                bool enabled = true;
                std::string icon, label, detail;
                if (id >= 40 && id < 48) {
                    int n = id - 40;
                    icon = "hud-crop" + std::to_string(n);
                    label = english ? en[n] : es[n];
                    if (live.seedPrices[n]>0) detail = std::to_string(live.seedPrices[n]);
                } else if (id == 100) {
                    icon = "hud-center";
                    label = english ? "Work center" : "Centro";
                    enabled = live.canCenter;
                } else if (id == 101) {
                    icon = "defense-wall0";
                    label = english ? "Walls" : "Murallas";
                    enabled = live.canWall;
                } else if (id == 102) {
                    icon = "hud-center";
                    label = english ? "Repair" : "Reparar";
                    detail = english ? "Choose damaged structure" : "Elige estructura dañada";
                    enabled = repairAvailable();
                } else if (id == 103) {
                    icon = "defense-wall0";
                    label = english ? "Remove" : "Retirar";
                    detail = english ? "Choose wall section" : "Elige un tramo de muro";
                    enabled = removalAvailable();
                } else if (id == 104) {
                    icon = "hud-center";
                    label = english ? "Village" : "Poblado";
                    detail = std::to_string(live.settlementCost)+(english?" coins":" monedas");
                } else if (id >= 110 && id < 114) {
                    int n = id - 110;
                    icon = "spell" + std::to_string(n);
                    label = english ? spEN[n] : spES[n];
                    enabled = live.unlocked[n] && live.enabled[n] && (n != 0 || live.cooldown <= 0);
                    if (!live.unlocked[n])
                        detail = english ? "Locked" : "Bloqueado";
                    else if (n == 0 && live.cooldown > 0)
                        detail = std::to_string(int(std::ceil(live.cooldown))) + " s";
                    else if (!enabled)
                        detail = n == 3 ? (english ? "No target" : "Sin objetivo")
                                        : (english ? "Unavailable" : "No disponible");
                    else if (n == 0)
                        detail = english ? "Protect for 20 s" : "Protege 20 s";
                    else if (n == 3)
                        detail = english ? "Knock down" : "Derribar";
                    else
                        detail = n == 1 ? (english ? "Faster growth" : "Acelerar cultivo")
                                        : (english ? "More produce" : "Más cosecha");
                } else if (id >= 120 && id < 125) {
                    int n = id - 120;
                    icon = "defense-wall" + std::to_string(n);
                    label = english ? wallEN[n] : wallES[n];
                    detail = std::to_string(live.cost[n]) + (english ? " gold · max " : " oro · máx. ") +
                             std::to_string(live.capacity[n]);
                    enabled = live.canWall && live.capacity[n] > 0;
                }
                choice(ui, item, icon, label, detail, enabled, id >= 40 && id < 48);
            }
            return;
        }
        if ((live.hiring || page == 3) && page != 4) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            auto grid = cards(true);
            paper(ui, grid.x, grid.y, grid.w, grid.h, grid.top,
                  live.hiring ? (english ? "Hire your team" : "Contrata tu equipo")
                              : (english ? "Additional staff" : "Ampliar el equipo"));
            const char *es[] = {"Hombre joven", "Mujer joven", "Hombre mayor", "Mujer mayor"};
            const char *en[] = {"Young man", "Young woman", "Older man", "Older woman"};
            const int wage[] = {live.youngWage, live.youngWage, live.olderWage, live.olderWage};
            for (int i = 0; i < 4; i++) {
                auto t = grid.tile(i);
                float mid = t.x + t.w / 2, art = std::min({132.f, t.w * .76f, t.h * .48f, t.h - 115});
                if (compactHiring()) {
                    ui.sprite(crew[i] ? "primary" : "button", t.x, t.y, t.w, t.h);
                    text(english ? en[i] : es[i], mid, t.y + 14, 12, t.w - 16);
                    text(std::to_string(crew[i]), mid, t.y + t.h - 30, 15, std::max(1.f, t.w - 100));
                    text(std::to_string(wage[i]) + "/d", mid, t.y + t.h - 13, 11, std::max(1.f, t.w - 100),
                         0xffd675ff);
                    continue;
                }
                if (t.h < 150) {
                    ui.sprite(crew[i] ? "primary" : "button", t.x, t.y, t.w, t.h);
                    float d = std::min(54.f, t.h - 59);
                    if (d >= 38) {
                        ui.sprite("hud-portrait" + std::to_string(i), t.x + 7, t.y + (t.h - 52 - d) / 2, d,
                                  d);
                        mid += d * .5f;
                    } else
                        d = 0;
                    text(english ? en[i] : es[i], mid, t.y + (t.h - 52) * .37f, 14, t.w - d - 28);
                    text(std::to_string(wage[i]) + (english ? " / day" : " / día"), mid,
                         t.y + (t.h - 52) * .76f, 12, t.w - d - 28, 0xffd675ff);
                    text(std::to_string(crew[i]), t.x + t.w / 2, t.y + t.h - 27, 16, t.w - 100);
                    continue;
                }
                ui.sprite(crew[i] ? "crew-chosen" : "crew-card", t.x, t.y, t.w, t.h);
                float base = t.y + t.h - 54;
                ui.sprite("hud-portrait" + std::to_string(i), mid - art / 2,
                          t.y + (t.h - 102 - art) * .5f + 3, art, art);
                text(english ? en[i] : es[i], mid, base - 36, 17, t.w - 12);
                text(std::to_string(wage[i]) + (english ? " / day" : " / día"), mid, base - 15, 15, t.w - 12,
                     0xffd675ff);
                text(std::to_string(crew[i]), mid, base + 22, 19, std::max(1.f, t.w - 100));
            }
            if (live.hiring && !hiringLines_.empty()) {
                const auto last = grid.tile(3);
                const bool compact = compactHiring();
                const float y = last.y + last.h + (compact ? 0.f : 3.f);
                const float f = H < 450 ? 13.f : 14.f;
                constexpr std::size_t perPage = 2;
                const auto line = hiringPage_ * perPage;
                const auto count = pageHiring() ? perPage : hiringLines_.size();
                const float start = compact        ? y + (pageHiring() ? 9.f : count == 1 ? 22.f : 15.f)
                                    : pageHiring() ? y + 9
                                                   : y + 12;
                const float step = compact ? 14.f : pageHiring() ? 16.f : 17.f;
                for (std::size_t n = 0; n < count && line + n < hiringLines_.size(); ++n)
                    text(hiringLines_[line + n], W / 2, start + float(n) * step, f,
                         grid.w - 2 * grid.pad - (compact ? 104.f : 12.f), 0x451e0fff);
                if (hiringPageCount() > 1) {
                    text(std::to_string(hiringPage_ + 1) + " / " + std::to_string(hiringPageCount()), W / 2,
                         y + (compact ? 37.f : 53.f), compact ? 11.f : 13.f, 70, 0x451e0fff);
                    for (const auto &i : items)
                        if (i.id == 160 || i.id == 161)
                            button(i, i.id == 160 ? "<" : ">", false,
                                   i.id == 160 ? hiringPage_ > 0 : hiringPage_ + 1 < hiringPageCount());
                }
            }
            float footer = grid.footer();
            const bool compactNotice = compactHiring();
            const float available = grid.w - 2 * grid.pad;
            const auto bill = hireQuote();
            text((english ? "Cost " : "Coste ") + std::to_string(bill.cost) + "  ·  " +
                     (english ? "Balance " : "Saldo ") + std::to_string(game->money) +
                     (crewReserve() > 0
                          ? (english ? "  ·  Reserved " : "  ·  Reserva ") + std::to_string(crewReserve())
                          : std::string{}),
                 W / 2, footer - 14, compactHiring() ? 13.f : 16.f, available,
                 bill.ended || bill.cost > hireFunds() ? 0x9c2012ff : 0x451e0fff);
            for (const auto &i : items) {
                if ((i.id >= 60 && i.id < 64) || (i.id >= 70 && i.id < 74)) {
                    auto r = i.r;
                    ui.sprite(i.id >= 70 ? "sheet-plus" : "sheet-minus", r.x, r.y, r.w, r.h);
                    if (showFocus && liveFocus == i.id)
                        ui.sprite("focus", r.x, r.y, r.w, r.h);
                } else if (i.id == 80)
                    button(i, english ? "Confirm" : "Confirmar", true, canConfirmCrew());
                else if (i.id == 81)
                    button(i, english ? "Cancel" : "Cancelar");
                else if (i.id == 84)
                    button(i, english ? "Back" : "Volver");
            }
            if (!live.message.empty())
                text(live.message, W/2, compactNotice ? footer-29 : footer-33,
                     compactNotice ? 12.f : 14.f, available, 0x762710ff);
            return;
        }
        if (page == 4) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            paper(ui, x, y, pw, ph, 58, english ? "Return to menu?" : "¿Volver al menú?");
            text(english ? "Unsaved progress will be lost." : "Se perderá el progreso no guardado.", W / 2,
                 y + 93, 16, pw - 56, 0x431d0eff);
            for (const auto &i : items)
                if (i.id == 82)
                    button(i, english ? "Cancel" : "Cancelar", true);
                else if (i.id == 83)
                    button(i, english ? "Return" : "Volver");
            return;
        }
        if (page == 5) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            const float pw = std::min(W - 16, 410.f);
            paper(ui, (W-pw)/2, H/2-110, pw, 220, 57, english ? "Campaign" : "Partida");
            text((english ? "Day " : "Día ") + std::to_string(game->day) +
                 (english ? " · Balance " : " · Saldo ") + std::to_string(game->money), W/2, H/2-25, 18, pw-60, 0x431d0eff);
            text(std::to_string(game->workers) + (english ? " workers · " : " trabajadores · ") +
                 std::to_string(game->plants) + (english ? " crops" : " cultivos"), W/2, H/2+8, 17, pw-60, 0x431d0eff);
            button(items.front(), english ? "Close" : "Cerrar");
            return;
        }
        if (page == 1 || page == 12 || page == 13) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 410.f), ph = std::min(H - 16, 330.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            const auto settings=english ? "Options" : "Opciones";
            const auto res=english ? "3D resolution" : "Resolución 3D";
            paper(ui,x,y,pw,ph,std::min(57.f,ph*.19f),page==13?res:page==12?settings:(english?"Menu":"Menú"));
            auto toggle=[&](bool on){ return english?(on?"On":"Off"):(on?"Sí":"No"); };
            for (const auto &i : items) {
                if (i.id == 16) button(i, english ? "Campaign information" : "Información de partida");
                else if (i.id == 18) button(i, english ? "Save" : "Guardar");
                else if (i.id == 201) button(i,settings);
                else if (i.id == 202) button(i,std::string(res)+" · "+wild::render::resolutionName(graphicsMode,english));
                else if (i.id == 203) button(i,std::string(english?"Voice and effects · ":"Voz y efectos · ")+toggle(effectsOn));
                else if (i.id == 204) button(i,std::string(english?"Music · ":"Música · ")+toggle(musicOn));
                else if (i.id >= 210 && i.id <= 213)
                    button(i,wild::render::resolutionName(i.id-210,english),i.id-210==graphicsMode);
                else if (i.id == 17) button(i, english ? "Back to menu" : "Volver al menú");
                else if (i.id == 81) button(i,page==1?(english?"Close":"Cerrar"):(english?"Back":"Volver"));
            }
            return;
        }
        wild::HudActions actions(width,height,live.extra);
        if (!reading) {
            const auto frame=header();
            live.health.draw(ui,presentedCamera(),width,height,frame.scale,[&](float x,float y,float w,float h) {
                if (y<frame.bottom() || (tool && y+h>H-76*frame.scale)) return true;
                for (const auto &item:items) {
                    const auto &r=item.r;
                    if (x<r.x+r.w && x+w>r.x && y<r.y+r.h && y+h>r.y) return true;
                }
                return false;
            });
        }
        drawHudHeader(ui, width, height, game->day, game->time, game->money, english, live.dayClock);
        for (const auto &i : items) {
            auto r = i.r;
            if (i.id == centerButton) button(i, english ? "Go home" : "Al centro");
            else if (actions.member(i.id)) {
                actions.draw(ui,i.id,english,live.energy,live.canBless && !live.blessings.empty(),
                             actions.guidedAction(menuTool)==i.id || (showFocus && liveFocus==i.id), liveArmed==i.id || (i.id==actions.energyId && tool==8));
            } else if (i.id == 11 || i.id == 12) {
                wild::drawPlayerPart(ui, width, height, i.id, live.paused, live.speed);
                if (showFocus && liveFocus == i.id)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 15) {
                const float s = header().scale;
                ui.sprite("notice", r.x, r.y+r.h/2-30*s, r.w, 65*s);
                ui.text(english ? "Hire" : "Contratar", r.x+r.w/2, r.y+r.h/2,
                        std::max(13.f,20*s), r.w*.82f, 0xffe6b5ff);
                if (showFocus && liveFocus == 15)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 19 || i.id == 20)
                actions.drawPlacementButton(ui, {r.x, r.y, r.w, r.h}, i.id == 20, tool, english,
                                            showFocus && liveFocus == i.id, false, tool == 2 && live.initialPreparation && lastSowing);
            else if (i.id == 22) {
                const float s = r.w/232;
                r.y += (r.h-68*s)*.5f;
                ui.sprite("hud-danger", r.x, r.y, r.w, 73*s);
                ui.sprite("hud-raid", r.x + 12*s, r.y + 13*s, 41*s, 44*s);
                ui.text((english ? "RAID · " : "INCURSIÓN · ") + std::to_string(live.beasts.size()),
                        r.x + 68*s, r.y + 24*s, 21*s, r.w - 89*s, 0xff7868ff, false, true);
                ui.text(english ? "View threat" : "Ver amenaza", r.x + 68*s, r.y + 47*s,
                        17*s, r.w - 130*s, 0xffe2b2ff, false, true);
                if (showFocus && liveFocus == 22)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            }
        }
        if (tool && !modal() && !pointerAim) {
            // Enter proyecta el centro de pantalla sobre el terreno.
            for (int d : {-1, 1}) {
                float a = d < 0 ? -12.f : 5.f;
                ui.sprite("white", W / 2 + a - 1, H / 2 - 2, 9, 4, 0x382111dd);
                ui.sprite("white", W / 2 - 2, H / 2 + a - 1, 4, 9, 0x382111dd);
                ui.sprite("white", W / 2 + a, H / 2 - 1, 7, 2, 0xffe6adff);
                ui.sprite("white", W / 2 - 1, H / 2 + a, 2, 7, 0xffe6adff);
            }
        }
        if (!reading && !tool) live.field.draw(ui);
        std::string message = !live.message.empty() ? live.message : feedback;
        if (tool==3 && !stroke.empty() && blockedEdge)
            message = blockedEdge==WallProbe::budget ? (english ? "Insufficient funds" : "Saldo insuficiente")
                    : blockedEdge==WallProbe::delivery ? (english ? "Leave room for deliveries" : "Deja paso a las entregas")
                    : blockedEdge==WallProbe::tooLong ? (english ? "Wall too long" : "Muro demasiado largo")
                                                      : (english ? "Blocked path" : "Trazado bloqueado");
        if (message=="hiring-reserve") message=live.hiringNotice(english);
        if (assetWarning && message.empty() && !tool)
            message = english ? "Model unavailable. Retrying..." : "Falta un modelo. Reintentando...";
        const bool placementHint = message.empty() && tool;
        if (placementHint)
            message = (tool == 1 || tool == 2) ? actions.instruction(tool, english)
                      : tool == 3
                          ? (wallStarted ? (english ? "Choose wall end" : "Elige el final del muro")
                                         : (english ? "Draw a wall" : "Traza el muro"))
                      : tool == 4 ? (english ? "Choose shield location" : "Elige el lugar del escudo")
                      : tool == 7 ? (english ? "Choose a beast" : "Elige una bestia")
                      : tool == 8 ? (english ? "Bless a crop or a wall" : "Bendice una planta o un muro")
                      : tool == 13 ? (english ? "Choose a site for the village" : "Elige dónde fundar el poblado")
                      : tool == 12 ? (english ? "Choose a work center for extra staff" : "Elige el centro que necesita refuerzos")
                      : tool == 11 ? (english ? "Pick a ripe crop to harvest first" : "Elige qué cultivo maduro cosechar primero")
                      : tool == 10 ? (english ? "Choose a wall section to remove" : "Elige el tramo que quieres retirar")
                      : tool == 9 ? (english ? "Choose a damaged structure" : "Elige una estructura dañada")
                                  : (english ? "Choose a crop" : "Elige un cultivo");
        bool raidButton = !tool && live.raid && !live.beasts.empty();
        if (message.empty() && !tool && live.raid && !raidButton)
            message = english ? "Raid in progress" : "Incursión en curso";
        if (!reading && message.empty() && !tool && !live.raid && live.canCenter && live.unservedCrate)
            message = english ? "Build a center near the crate" : "Construye un centro cerca de la caja";
        if (!reading && message.empty() && !tool && !live.center)
            message = english ? "Build a center near the village" : "Construye un centro cerca del poblado";
        if (!reading && message.empty() && !tool && live.suggestPlanting)
            message = english ? "Choose a crop and plant it" : "Elige un cultivo y siembra en el terreno";
        if (!message.empty()) {
            if (placementHint) {
                actions.drawHint(ui, actions.placement(false).hint, message);
            } else {
                const auto alert = actions.alert();
                const auto pad = header().margin();
                const float y = tool ? actions.placement(false).hint.y :
                                raidButton ? alert.y + alert.h + 12 : alert.y;
                const float s = std::max(.62f, header().scale);
                const float w = std::min((live.saveConfirmation ? 232.f : 414.f)*s,
                                         actions.rect(17).x - pad - 8);
                ui.sprite("notice", pad, y, w, 59*s);
                ui.text(message, pad + w/2, y + 27*s, 18*s, w - 36*s, 0xffe2b2ff);
            }
        }
    }
    void correctHeight() {
        if (!world) return;
        const auto *surface = visualTerrain && std::isfinite(visualTerrain->heightAt(camera.x,camera.z))
                                  ? visualTerrain : world;
        wild::liftCamera(camera, [surface](float x, float z) { return surface->heightAt(x, z); });
    }
};
