#define WILD_HUD_TEST 1
#include "world-controls.h"
#include "portable/touch-packet.h"
#include "ui-space.h"
#include "tutorial-panel.h"
#include "hud-defense.h"
#include <json.hpp>
#include "webgpu/tutorial-hud.h"
#include "webgpu/camera-solids.h"
#include "webgpu/action-hud.h"
#include <cmath>
#include <cstdio>
#include <vector>
float WorldFrame::heightAt(float x, float z) const {
    return 2.f + .1f * x + .05f * z + ((x > 13 && x < 18) ? 20.f : 0.f);
}
static int failures = 0;
static void check(bool b, const char *s) {
    if (!b) {
        std::printf("FAIL %s\n", s);
        ++failures;
    }
}
static void key(WorldControls &c, SDL_Keycode k, bool down = true) {
    SDL_Event e{};
    e.type = down ? SDL_EVENT_KEY_DOWN : SDL_EVENT_KEY_UP;
    e.key.key = k;
    c.event(e);
}
static void touchPackets() {
    wild::engine::TouchPacket packet;
    constexpr Uint32 marker = SDL_EVENT_USER + 1;
    std::vector<SDL_FingerID> delivered;
    auto emit = [&](const SDL_Event &event) { delivered.push_back(event.tfinger.fingerID); };
    auto send = [&](Uint32 type, int id) {
        SDL_Event event{};
        event.type = type;
        if (type == marker) event.user.code = id;
        else event.tfinger.fingerID = id;
        if (!packet.handle(event, marker, emit)) emit(event);
    };
    send(marker, 1);
    send(SDL_EVENT_FINGER_MOTION, 7);
    packet.endPoll(emit);
    check(delivered.empty(), "split drag must not draw a one-finger pinch");
    send(SDL_EVENT_FINGER_MOTION, 9);
    send(marker, 0);
    packet.endPoll(emit);
    check(delivered == std::vector<SDL_FingerID>{7, 9}, "drag pair delivered together in order");
    delivered.clear();
    send(marker, 1);
    send(SDL_EVENT_FINGER_MOTION, 7);
    send(marker, 0);
    check(delivered.size() == 1, "stationary second finger does not hold a move");
    send(marker, 1);
    send(SDL_EVENT_FINGER_MOTION, 9);
    packet.endPoll(emit);
    packet.endPoll(emit);
    check(delivered == std::vector<SDL_FingerID>{7, 9}, "missing packet end cannot stall input");
    delivered.clear();
    send(marker, 1);
    send(SDL_EVENT_FINGER_MOTION, 7);
    send(SDL_EVENT_FINGER_UP, 9);
    send(SDL_EVENT_FINGER_MOTION, 7);
    check(delivered == std::vector<SDL_FingerID>{7, 9, 7}, "release and single-finger motion stay ordered");
}
static void terrainPick() {
    WorldCamera cam{3, 0, 4, 0, .68f, 22};
    float x = 0, z = 0;
    auto flat = [](float, float) { return 0.f; };
    check(wild::pickWorldGround(cam, 1280, 720, 640, 360, x, z, flat) &&
          std::abs(x - 3) < .001f && std::abs(z - 4) < .001f, "ground center");
    check(wild::pickWorldGround(cam, 1280, 720, 800, 360, x, z, flat) && x > 3, "ground right");
    auto moved = cam;
    wild::pinchCamera(moved, 3, 4, 1280, 720, 520, 360, 240, 0, 300, 60);
    check(moved.x < cam.x && moved.z < cam.z, "terrain follows right and down");
    check(wild::pickWorldGround(moved, 1280, 720, 670, 390, x, z, flat) &&
          std::abs(x - 3) < .002f && std::abs(z - 4) < .002f, "pinch midpoint anchored");
    check(wild::pickWorldGround(cam, 390, 844, 195, 422, x, z,
                               [](float, float) { return 2.f; }) && z > 4, "raised terrain");
    int calls = 0;
    check(!wild::pickWorldGround(cam, 1280, 720, 640, 360, x, z,
                                [&](float, float) { return ++calls == 3 ? NAN : 0.f; }), "missing tile");
    cam.pitch = .08f;
    check(!wild::pickWorldGround(cam, 1280, 720, 640, 0, x, z, flat), "sky");
}
static void scaledHud() {
    // A ground tap can also finish a placement. Never activate the inspection
    // controls beneath a live session, even when both hit tests would succeed.
    for (bool finger : {false,true}) for (int i : {-1,0,1}) {
        wild::engine::UiSpace space;
        space.resize(2424,1080,true);
        const int w=space.width, h=space.height;
        WorldControls c;
        c.resize(w,h);
        c.live.active = c.live.available = c.live.canBless = true;
        c.camera = {0,0,0,0,.72f,25};
        const float x=w*.5f+i*138, y=h-34.f;
        const float k=2*25*std::tan(20*3.14159265f/180)/h;
        const float below=(y-h*.5f)*k;
        c.live.blessings={{"plant-young",(x-w*.5f)*k,-below*std::cos(.72f)-.25f,
                           below*std::sin(.72f),.25f,true}};
        auto tap=[&](float a,float b) {
            SDL_Event e{};
            if(finger) {
                e.type=SDL_EVENT_FINGER_DOWN;
                e.tfinger.fingerID=3;
                e.tfinger.x=a/w; e.tfinger.y=b/h;
                c.event(e); e.type=SDL_EVENT_FINGER_UP;
            } else {
                e.type=SDL_EVENT_MOUSE_BUTTON_DOWN;
                e.button.button=SDL_BUTTON_LEFT;
                e.button.x=a; e.button.y=b;
                c.event(e); e.type=SDL_EVENT_MOUSE_BUTTON_UP;
            }
            c.event(e);
        };
        if (i != 0) {
            WorldControls saved = c;
            c.live.canCenter = i<0;
            c.live.center = i>0;
            const auto guided = wild::HudActions(w,h,false).rect(i<0?13:14);
            tap(guided.x+guided.w*.5f,guided.y+guided.h*.5f);
            check(c.activatedTool==(i<0?1:2),"pointed tool identifies a completed click");
            c=std::move(saved);
        }
        auto energy=wild::HudActions(w,h,false).rect(23);
        tap(energy.x+energy.w*.5f,energy.y+energy.h*.5f);
        check(c.sessionHit(x,y)==6,"plant is on selectable ground");
        tap(x,y);
        check(!c.back && !c.info && c.camera.x==0 && c.camera.distance==25,
              "hidden exploration buttons cannot react during play");
        check(c.targetId=="plant-young" && c.bloqueaReloj() && c.action.empty(),
              "selecting a young crop opens confirmation without spending");
        key(c,SDLK_RETURN);
        check(!c.bloqueaReloj() && c.action.empty(),"cancel preserves charge");
    }
    for (auto [w,h] : {std::pair{960,540}, {1280,720}, {2424,1080}, {3840,2160}, {390,844}}) {
        wild::engine::UiSpace space;
        space.resize(w,h,true);
        WorldControls controls;
        controls.resize(space.width, space.height);
        controls.live.active = true;
        const wild::HudActions actions(space.width, space.height, false);
        const auto button = space.physical(actions.rect(10));
        SDL_Event tap{};
        tap.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
        tap.button.x = button.x + button.w * .5f;
        tap.button.y = button.y + button.h * .5f;
        const auto local = space.input(tap);
        check(controls.sessionHit(local.button.x, local.button.y) == 10, "scaled HUD menu hit");
        check(button.x + button.w <= w && button.y + button.h <= h, "scaled HUD inside window");
        if (w == 2424) check(button.h >= 126.f, "touchable Pixel HUD");
        auto camera = controls.camera;
        tap.button.button = SDL_BUTTON_RIGHT;
        tap.button.x = w * .5f;
        tap.button.y = h * .5f;
        controls.event(space.input(tap), space.scale);
        SDL_Event drag{};
        drag.type = SDL_EVENT_MOUSE_MOTION;
        drag.motion.x = tap.button.x + 45;
        drag.motion.y = tap.button.y - 20;
        controls.event(space.input(drag), space.scale);
        wild::orbitCamera(camera, 45, -20);
        check(std::abs(camera.yaw - controls.camera.yaw) < .00001f &&
              std::abs(camera.pitch - controls.camera.pitch) < .00001f, "mouse orbit independent of HUD scale");
    }
}
static void placementHud(WildUI &ui) {
    // In a low window the arc crosses the confirmation row before
    // reaching the shoulder. Check both edges as well as the final eyes.
    for (auto [w,h] : {std::pair{380,245},{390,250},{390,260},{412,280},{433,300}}) {
        const wild::HudActions actions(w,h,false);
        const auto controls=actions.placement(true);
        const auto inset=wild::guideInset(actions);
        TutorialPresentation reading;
        TutorialPanel panel(reading);
        const auto origin=panel.prepare(w,h,0,false).origin;
        for(float pitch : {.25f,.41f,.72f,1.37f}) {
            WorldCamera cam{0,.18f,0,0,pitch,14};
            const auto floor=[](float,float){return 0.f;};
            wild::liftCamera(cam,floor);
            for (float t : {.02f,.08f,.14f,.18f,.22f,.33f,.38f,.54f,.65f,.85f}) {
                const auto f=wild::guideFlight(0,.025f,0,cam,w,h,origin,t,t,false,floor,1,inset);
                for(float dx : {-.16f,0.f,.16f}) {
                    auto p=wild::render::projectGuide(f.x+dx*f.scale,
                        f.y+(dx==0?.28f:.39f)*f.scale,f.z,cam,w,h);
                    check(p && p->x<actions.rect(17).x && actions.groundAt(p->x,p->y,controls),
                          "compact flight crosses a button");
                    // Same tilt and yaw order as the guide palette and world transform.
                    const float y=dx==0?.28f:.39f, z=-std::sin(f.tilt)*y;
                    const float side=dx*std::cos(f.yaw)+z*std::sin(f.yaw);
                    const float depth=z*std::cos(f.yaw)-dx*std::sin(f.yaw);
                    auto edge=wild::render::projectGuide(f.x+side*f.scale,
                        f.y+std::cos(f.tilt)*y*f.scale,f.z+depth*f.scale,cam,w,h);
                    check(edge && edge->x<actions.rect(17).x && actions.groundAt(edge->x,edge->y,controls),
                          "tilted guide crosses a button");
                }
                check(f.targetX==0 && f.targetZ==0,"compact flight changed site");
            }
        }
    }
    // A one-pixel resize must not reseat a pointing guide. A new
    // target still gets a fresh choice, including after a hidden frame.
    for (bool reduced : {false,true}) {
        WorldCamera cam{0,.18f,0,0,.72f,14.f};
        const auto floor=[](float,float){return 0.f;};
        wild::render::GuideTravel travel;
        auto at=[&](int w,int sequence) {
            const wild::HudActions actions(w,280,false);
            const bool started=travel.update(sequence,false,0,reduced);
            const std::optional<wild::render::GuideTravel::Cue> cue={{started,0,.025f,0,w,280}};
            travel.age=1;
            return *travel.flight(cue,cam,actions.placement(true).hint,floor,nullptr,wild::guideInset(actions));
        };
        const auto first=at(412,1);
        travel.update(1,true,.04f,reduced);
        const auto edge=at(433,1), next=at(434,1), wide=at(440,1);
        check(first.x>0 && wide.x>0 && std::abs(edge.x-next.x)<.03f &&
              std::abs(edge.scale-next.scale)<.03f && wide.weight==1,"Resize switched pointing shoulder");
        const auto fresh=at(440,2);
        check(fresh.x>0 && fresh.scale==wide.scale && fresh.x==wide.x,
              "Reacquiring the same compact site lost the clear shoulder");
        check(at(520,3).x<0 && at(412,3).x<0,"Next marker retained wrong shoulder");
        travel.update(0,false,0,reduced);
        check(at(412,3).x>0,"Dismissal retained the previous shoulder");
    }
    for (auto [w,h] : {std::pair{320,240}, {390,270}, {412,280}, {434,280}, {440,280}, {478,280}, {500,320}, {390,320}, {520,240}, {568,320}}) {
        const wild::HudActions actions(w,h,false);
        const auto controls = actions.placement(true);
        const auto inset = wild::guideInset(actions);
        for (float distance : {4.f,14.f,25.f}) {
            WorldCamera cam{0,.18f,0,0,.72f,distance};
            const auto floor = [](float,float){ return 0.f; };
            wild::liftCamera(cam,floor);
            const auto site = wild::render::projectGuide(0,0,0,cam,w,h);
            check(site && actions.groundAt(site->x,site->y,controls), "centred site is tappable");
            const auto pose = wild::guideFlight(0,.025f,0,cam,w,h,controls.hint,1,0,true,floor,1,inset);
            if (w==390 && h==270 && distance==14.f) {
                check(pose.x>1.f && pose.scale>2.5f && pose.targetX==0 && pose.targetZ==0,
                      "compact guide lost size or changed the marker");
                const auto aim=wild::guideAim<std::array<float,3>>(pose);
                check(aim[0]<0 && std::abs(pose.x+pose.scale*(aim[0]*std::cos(pose.yaw)+aim[2]*std::sin(pose.yaw)))<.001f,
                      "compact guide pointed away from the marker");
            }
            const auto eye = wild::render::projectGuide(pose.x,pose.y+.28f*pose.scale,pose.z,cam,w,h);
            check(eye && actions.groundAt(eye->x,eye->y,controls), "compact hint clears face");
            if (w>=434 && w<=500) {
                check(pose.x>0 && pose.scale>1.5f*distance/14.f,"small reacquired guide");
                for (float side : {-.16f,.16f}) {
                    const auto edge=wild::render::projectGuide(pose.x+side*pose.scale,
                        pose.y+.39f*pose.scale,pose.z,cam,w,h);
                    check(edge && edge->x<actions.rect(17).x && actions.groundAt(edge->x,edge->y,controls),
                          "compact guide overlaps the confirmation row or rail");
                }
            }
        }
    }
    for (auto [w,h] : {std::pair{320,240}, {390,270}, {412,280}, {390,320}, {520,240}, {390,844}, {616,408}, {725,408}, {1280,720}}) {
        const wild::HudActions actions(w, h, false);
        const auto placement = actions.placement(true);
        const auto center = [](auto r) { return std::pair{r.x + r.w*.5f, r.y + r.h*.5f}; };
        const auto [cx,cy] = center(placement.cancel);
        const auto [ax,ay] = center(placement.accept);
        const auto [hx,hy] = center(placement.hint);
        check(placement.hint.x + placement.hint.w < actions.rect(14).x &&
              placement.accept.x + placement.accept.w < actions.rect(13).x &&
              placement.hint.y + placement.hint.h < h - 54, "placement clear of HUD");
        if (w >= 616)
            check(placement.hint.x + placement.hint.w <= .40f*w &&
                  placement.accept.x + placement.accept.w <= .40f*w, "placement clear of guide");
        WorldControls controls;
        controls.resize(w,h);
        controls.live.active = true;
        controls.live.canCenter = true;
        Campaign view;
        controls.sessionInput(view,13,0,0,[](float&,float&){return false;});
        check(controls.sessionHit(cx,cy)==19 && controls.sessionHit(ax,ay)==20 &&
              controls.sessionHit(hx,hy)==0 && controls.sessionHit(8,10)==0 &&
              controls.sessionHit(w*.5f,h*.5f)==6, "live placement regions");
        controls.sessionInput(view,19,cx,cy,[](float&,float&){return false;});
        controls.sessionInput(view,20,ax,ay,[](float&,float&){return false;});
        check(controls.action.empty(), "stale recommendation ignored");
        wild::webgpu::TutorialHud guide;
        for (int tool : {1,2}) {
            guide.placement(tool,false,false,false);
            ui.begin();
            guide.drawControls(ui,w,h,0);
            for (int id : {10,17,13,14,21,23}) {
                const auto [x,y] = center(actions.rect(id));
                check(guide.hit(x,y) == (id == (tool == 1 ? 13 : 14) ? 3 : 0), "guide selection");
            }
            guide.placement(tool,true,true,false);
            check(!guide.hit(ax,ay), "ignore stale layout before draw");
            guide.drawControls(ui,w,h,0);
            check(guide.hit(cx,cy)==5 && guide.hit(ax,ay)==4 && guide.hit(hx,hy)==0 &&
                  guide.hit(8,10)==0 && guide.hit(6,h-75)==6 && guide.hit(w*.5f,h*.5f)==6,
                  "guided placement regions");
            for (int id : {10,17,13,14,21,23}) {
                const auto [x,y] = center(actions.rect(id));
                check(guide.hit(x,y)==0, "disabled column cannot place on ground");
            }
            guide.placement(tool,true,false,true);
            guide.drawControls(ui,w,h,0);
            check(guide.hit(ax,ay)==(tool==1 ? 4 : 6), "no plant recommendation after rejection");
            guide.drawControls(ui,319,h,0);
            check(!guide.hit(cx,cy), "resize clears tool hit regions");
        }
    }
}
static void sessionKeyboard() {
    WorldControls c; Campaign g; c.resize(1280,720); c.live.active=true; c.live.canCenter=true;
    check(c.sessionKey(0)==-1, "session unknown key");
    check(c.sessionKey(4)==11, "space without focus pauses");
    check(c.sessionKey(1)==-2 && c.testLiveFocus()==10, "tab focuses first");
    check(c.sessionKey(3)==10, "enter dispatches focused menu");
    c.sessionInput(g,10,0,0,[](float&,float&){return false;});
    check(c.bloqueaReloj() && !c.choosingSpell(), "menu modal opens");
    check(c.sessionKey(1)==-2 && c.testLiveFocus()>0, "tab focuses visible modal item");
    const int focused=c.testLiveFocus(); check(c.sessionKey(3)==focused, "enter dispatches modal focus");
    check(c.sessionKey(2)==-2 && c.testLiveFocus()!=focused, "reverse cycles modal");
    c.sessionInput(g,0,0,0,[](float&,float&){return false;});
    check(!c.bloqueaReloj(), "modal closes");
    check(c.sessionKey(3)==-2, "stale focus cannot dispatch");
    c.sessionInput(g,21,0,0,[](float&,float&){return false;});
    check(c.bloqueaReloj() && c.choosingSpell(), "power picker keeps the overlay during simulation pause");
    c.sessionInput(g,0,0,0,[](float&,float&){return false;});
    check(!c.choosingSpell(), "power picker closes");
    c.sessionInput(g,13,0,0,[](float&,float&){return false;});
    check(c.sessionKey(3)==6, "enter selects screen center while targeting");
    c.sessionInput(g,19,0,0,[](float&,float&){return false;});
    c.sessionInput(g,17,0,0,[](float&,float&){return false;});
    check(c.bloqueaReloj() && c.testLiveFocus()==82, "exit confirmation defaults to cancel");
    check(c.sessionKey(3)==82, "enter dispatches default cancel");
}
static void structureHealth() {
    using Json=nlohmann::json;
    struct Probe {
        std::vector<float> bars, fills;
        void sprite(const char*,float,float,float w,float,std::uint32_t color) {
            if (color==0x351e19ff) bars.push_back(w);
            if (color==0x96d849ff || color==0xf5ab39ff || color==0xf45440ff) fills.push_back(w);
        }
    };
    const Json center={{"kind","center"},{"culture","mapungubwe"},{"x",-3},{"z",0},
                       {"status","intact"},{"hp",300},{"maxHp",600}};
    const Json gate={{"kind","wall"},{"material","zarzas"},{"gate",true},{"x",3},{"z",0},
                     {"status","intact"},{"hp",12.5},{"maxHp",60}};
    Json placed={{"structures",Json::array({center,gate})}};
    const auto flat=[](float,float){return 0.f;};
    wild::hud::StructureHealth health;
    const WorldCamera cam{0,0,0,0,.68f,25};
    auto draw=[&](int w,int h,bool hidden=false){
        Probe probe;
        health.read(placed,flat);
        health.draw(probe,cam,w,h,hudHeaderLayout(w,h).scale,[&](float,float,float,float){return hidden;});
        return probe;
    };
    for (auto [w,h]:{std::pair{1280,720},std::pair{916,408},std::pair{390,844}}) {
        auto p=draw(w,h);
        check(p.bars.size()==2 && p.fills.size()==2 && p.bars[0]>p.bars[1] &&
              p.fills[0]==std::round(p.bars[0]*.5f) && p.fills[1]==std::round(p.bars[1]*12.5f/60),
              "damaged center and gate show remaining health");
    }
    check(draw(1280,720,true).bars.empty(),"health stays clear of controls");
    auto &s=placed["structures"];
    s[0]["hp"]=600; s[1]["gate"]=false;
    check(draw(1280,720).bars.size()==1,"repaired center clears while wall remains");
    s[1]["status"]="collapsing";
    check(draw(1280,720).bars.empty(),"collapse clears health");
    s[1]["status"]="ruined"; s[1]["hp"]=0;
    check(draw(1280,720).bars.empty(),"no health over ruins");
}

static void cameraTravel() {
    for (const auto &size : std::array<std::array<int,2>,4>{{{1280,720}, {390,844}, {720,360}, {360,320}}}) {
        WorldFrame home, remote;
        home.chunks.resize(25);
        remote.chunks.resize(25);
        remote.chunks[12].cx=6;
        WorldControls c;
        Campaign game;
        Preferences prefs;
        c.resize(size[0],size[1]);
        c.open(home,game,prefs);
        c.live.active = true;
        c.cameraTerrain(&home);
        c.takeHome();
        auto button = [&] {
            for (const auto &r : c.testControls()) if (r[0]==WorldControls::centerButton) return r;
            return std::array<float,5>{};
        };
        check(!button()[0],"No home button at home");
        c.camera.x=288;
        c.cameraTerrain(&remote);
        auto r=button();
        check(r[0] && r[1]>=0 && r[2]>=0 && r[3]>=44 && r[4]>=44 &&
              r[1]+r[3]<=size[0] && r[2]+r[4]<=size[1],"Home button in safe area");
        check(c.sessionHit(r[1]+r[3]/2,r[2]+r[4]/2)==WorldControls::centerButton,"Home button hit");
        for (auto type : {SDL_EVENT_FINGER_DOWN,SDL_EVENT_FINGER_UP}) {
            SDL_Event e{};
            e.type=type;
            e.tfinger.fingerID=52;
            e.tfinger.x=(r[1]+r[3]*.5f)/size[0];
            e.tfinger.y=(r[2]+r[4]*.5f)/size[1];
            c.event(e);
        }
        check(c.takeHome() && c.camera.x==0 && c.camera.z==0 && !c.back && c.action.empty() &&
              !button()[0],"Touch returns instantly, distinct from menu");
        WorldItem main{},other{};
        main.mesh="house:suajili"; main.x=6; main.z=3;
        other.mesh="house:musgum"; other.x=-7;
        c.refreshHome({main,other});
        check(c.camera.x==0 && c.camera.z==0,"registering a work center leaves the orbit alone");
        c.recenter();
        check(c.camera.x==6 && c.camera.z==3 && !button()[0],"home targets first work center");
        c.camera.distance=4; c.camera.pitch=.9f; c.camera.yaw=0; c.camera.x=18;
        check(button()[0],"home available as soon as the building leaves a tight view");
        c.refreshHome({});
        c.recenter();
        check(c.camera.x==0 && c.camera.z==0,"village fallback after last center");
    }
}
int main() {
    cameraTravel();
    structureHealth();
    {
        WorldControls c;
        c.camera = {0, 0, 0, 0, .2f, 4};
        WorldCamera display = c.camera;
        display.pitch = .8f;
        display.distance = 6;
        c.presentCamera(display);
        nlohmann::json j;
        c.appendAttackView(j);
        check(j["attackView"][4] == display.pitch && j["attackView"][5] == display.distance &&
              c.camera.distance == 4 && c.camera.pitch == .2f, "attack uses display, orbit is unchanged");
    }
    scaledHud();
    sessionKeyboard();
    touchPackets();
    terrainPick();
    {
        LiveHud live;
        live.youngWage=47; live.olderWage=33;
        check(live.hiringNotice(false)=="Reserva 33 monedas para contratar mañana","Spanish wage notice");
        live.youngWage=27;
        check(live.hiringNotice(true)=="Keep 27 coins to hire tomorrow","English wage notice");
    }
    WorldFrame f;
    f.x = 10;
    f.z = -5;
    Campaign g;
    g.day = 73;
    g.time = 0;
    g.money = 626;
    g.biome = 4;
    Preferences p;
    WorldControls c;
    c.resize(1280, 720);
    c.open(f, g, p);
    check(c.camera.x == 10 && c.camera.z == -5, "initial focus");
    check(c.camera.y >= f.heightAt(10, -5) + .18f, "terrain focus");
    for (int i = 1; i <= 32; ++i) {
        float t = i / 32.f, h = c.camera.distance * std::cos(c.camera.pitch) * t,
              x = c.camera.x + std::sin(c.camera.yaw) * h, z = c.camera.z + std::cos(c.camera.yaw) * h,
              y = c.camera.y + c.camera.distance * std::sin(c.camera.pitch) * t;
        check(y >= f.heightAt(x, z) + .17f, "terrain sampled clearance");
    }
    for (auto k : {SDLK_LEFT, SDLK_RIGHT, SDLK_UP, SDLK_DOWN}) {
        c.recenter();
        float x = c.camera.x, z = c.camera.z, yaw = c.camera.yaw;
        key(c, k);
        c.update(.1f);
        key(c, k, false);
        float dx = c.camera.x - x, dz = c.camera.z - z;
        float right = dx * std::cos(yaw) - dz * std::sin(yaw), up = -dx * std::sin(yaw) - dz * std::cos(yaw);
        check(k == SDLK_LEFT    ? right < 0
              : k == SDLK_RIGHT ? right > 0
              : k == SDLK_UP    ? up > 0
                                : up < 0,
              "arrow moves in visible direction");
    }
    c.recenter();
    key(c, SDLK_RIGHT);
    for (int i = 0; i < 100; ++i)
        c.update(.1f);
    key(c, SDLK_RIGHT, false);
    check(c.camera.x >= -38 && c.camera.x <= 58 && c.camera.z >= -53 && c.camera.z <= 43, "pan bounded");
    SDL_Event e{};
    e.type = SDL_EVENT_MOUSE_WHEEL;
    e.wheel.y = 100;
    c.event(e);
    c.update(.01f);
    check(c.camera.distance >= 4, "zoom lower bound");
    e.wheel.y = -100;
    c.event(e);
    c.update(.01f);
    check(c.camera.distance <= 65, "zoom upper bound");
    key(c, SDLK_R);
    check(c.camera.x == 10 && c.camera.z == -5 && c.camera.distance == 35 && c.camera.pitch == .36f,
          "recenter canyon without buildings");
    for (int biome : {0, 1, 2, 3}) {
        const auto plain = wild::homeOrbit(10, -5, biome, false, 1, [](float, float) { return 0.f; });
        check(plain.distance == 38 && plain.yaw == .5f && plain.pitch == .4107963f,
              "unchanged framing outside canyon");
    }
    float old = c.camera.yaw;
    e = {};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_RIGHT;
    e.button.x = 400;
    e.button.y = 300;
    c.event(e);
    e.type = SDL_EVENT_MOUSE_MOTION;
    e.motion.x = 440;
    e.motion.y = 330;
    c.event(e);
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.button = SDL_BUTTON_RIGHT;
    c.event(e);
    c.update(.01f);
    check(c.camera.yaw != old, "right drag rotates");
    c.resize(390, 844);
    c.camera.pitch = .72f; // Test reversibility away from the lower pitch limit.
    e = {};
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.fingerID = 5;
    e.tfinger.x = .3f;
    e.tfinger.y = .45f;
    c.event(e);
    const auto start = c.camera;
    e.type = SDL_EVENT_FINGER_MOTION;
    e.tfinger.x += .10f;
    e.tfinger.y -= .06f;
    c.event(e);
    check(c.camera.yaw < start.yaw && c.camera.pitch < start.pitch, "one finger right and up");
    const auto rotated = c.camera;
    e.tfinger.x -= .10f;
    e.tfinger.y += .06f;
    c.event(e);
    check(c.camera.yaw > rotated.yaw && c.camera.pitch > rotated.pitch, "one finger left and down");
    check(std::abs(c.camera.yaw - start.yaw) < .00001f && std::abs(c.camera.pitch - start.pitch) < .00001f,
          "opposite touch gestures return to the same orbit");
    check(c.camera.x == start.x && c.camera.z == start.z, "one finger does not translate");
    c.cancelPointer();
    e = {};
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.fingerID = 3;
    e.tfinger.x = .2f;
    e.tfinger.y = .5f;
    c.event(e);
    e.tfinger.fingerID = 4;
    e.tfinger.x = .8f;
    c.event(e);
    float d = c.camera.distance;
    e.type = SDL_EVENT_FINGER_MOTION;
    e.tfinger.fingerID = 4;
    e.tfinger.x = .95f;
    c.event(e);
    check(c.camera.distance < d, "pinch zoom");
    const auto pinch = c.camera;
    e.tfinger.y += .05f;
    c.event(e);
    check(pinch.yaw == c.camera.yaw && pinch.pitch == c.camera.pitch, "two fingers never orbit");
    c.cancelPointer();
    c.info = false;
    e = {};
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.fingerID = 7;
    e.tfinger.x = .5f;
    e.tfinger.y = .97f;
    c.event(e);
    e.type = SDL_EVENT_FINGER_UP;
    e.tfinger.fingerID = 8;
    c.event(e);
    check(!c.info, "other finger cannot activate");
    e.tfinger.fingerID = 7;
    c.event(e);
    check(!c.info && !c.back && c.action.empty(), "terrain tap cannot open campaign information");
    c.cancelPointer();
    c.info = false;
    e = {};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 195;
    e.button.y = 820;
    c.event(e);
    key(c, SDLK_RETURN);
    check(!c.info, "keyboard cannot activate during pointer press");
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 195;
    e.button.y = 820;
    c.event(e);
    check(!c.info && !c.back && c.action.empty(), "terrain click cannot open campaign information");
    c.back = false;
    key(c, SDLK_ESCAPE);
    check(c.back, "escape back");
    c.back = false;
    e = {};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 300;
    e.button.y = 820;
    c.event(e);
    e.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    c.event(e);
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 300;
    e.button.y = 820;
    c.event(e);
    check(!c.back, "focus loss cancels");
    WildUI ui;
#ifndef WORLD_UI_TEST_CAPTURE
    check(ui.load(), "real WildUI atlas loads");
    placementHud(ui);
#endif
    {
        WorldControls staff;
        Campaign empty; empty.money = 0;
        ui.begin(); staff.drawHiringPanel(ui,empty,false,1280,720,{});
        check(!staff.hiringInput(84) && staff.hiringLeaving() && staff.testLiveFocus()==82,
              "standalone leave defaults to cancel");
        wild::webgpu::TutorialHud hiring;
        nlohmann::json state={{"hiring",true},{"tutorial",{{"hiringNarration",nullptr}}}};
        check(hiring.apply(state,false), "standalone hiring state");
        check(!hiring.prepare(1280,720,false).reading, "hiring hides the tutorial portrait");
        ui.begin(); hiring.drawControls(ui,1280,720,0);
        check(!hiring.hire(70) && hiring.count(0)==1, "select crew with no balance");
        check(!hiring.hire(80) && hiring.count(0)==1, "reject unaffordable standalone hiring");
        ui.begin(); hiring.drawControls(ui,1280,720,40);
        check(hiring.hire(80), "standalone hire uses last visible balance");
        state["hiringReserve"]=5;
        check(hiring.apply(state,false), "seed money published");
        ui.begin(); hiring.drawControls(ui,1280,720,44);
        check(!hiring.hire(80) && hiring.count(0)==1, "do not spend seed money on wages");
        ui.begin(); hiring.drawControls(ui,1280,720,45);
        check(hiring.hire(80), "accept exact cost with seed money left");
        check(!hiring.hire(84) && hiring.leaving() && !hiring.leaveAccepted(), "back opens leave confirmation");
        ui.begin(); hiring.drawControls(ui,1280,720,0);
        check(!hiring.hire(80) && hiring.leaving() && hiring.count(0)==1, "hidden hire cannot confirm leave");
        check(!hiring.hire(82) && !hiring.leaving() && !hiring.leaveAccepted() && hiring.count(0)==1,
              "cancel keeps selected crew");
        ui.begin(); hiring.drawControls(ui,1280,720,0);
        check(!hiring.hire(84) && hiring.leaving(), "back reopens confirmation");
        ui.begin(); hiring.drawControls(ui,1280,720,0);
        check(!hiring.hire(83) && hiring.leaveAccepted(), "confirm exits without hiring");
    }
    // The slot already requested start. No second set of controls should
    // exist before the first publication, even after the reveal has ended.
    c.live.available = true;
    c.live.busy = true;
    ui.begin();
    c.draw(ui);
    check(c.testControls().empty(), "no entry controls during launch");
    key(c, SDLK_TAB);
    key(c, SDLK_RETURN);
    key(c, SDLK_SPACE);
    key(c, SDLK_G);
    check(!c.info && !c.back && c.action.empty(), "no secondary launch shortcuts");
#ifdef WORLD_UI_TEST_CAPTURE
    check(ui.last.empty(), "no entry panel during launch");
#else
    check(ui.vertices.empty(), "no entry panel during launch");
#endif
    c.live.busy = false;
    c.live.active = true;
#ifdef WORLD_UI_TEST_CAPTURE
    c.draw(ui);
    check(ui.last.find("Día 73") != std::string::npos && ui.last.find("07:05") != std::string::npos,
          "ES live day and clock");
    p.english = true;
    c.open(f, g, p);
    c.live.active = true;
    ui.last.clear();
    c.draw(ui);
    check(ui.last.find("Day 73") != std::string::npos, "EN live day");
#else
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        c.resize(size.first, size.second);
        ui.begin();
        c.draw(ui);
        check(ui.vertices.size() > 180, "real HUD creates glyphs and panels");
        for (const auto &v : ui.vertices)
            check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.x <= size.first + 1 &&
                      v.y >= -1 && v.y <= size.second + 1,
                  "HUD stays in viewport");
    }
    c.resize(390, 844);
    ui.begin();
    c.draw(ui);
    check(ui.vertices.size() > 180, "real HUD creates glyphs and panels");
    for (const auto &v : ui.vertices)
        check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.x <= 391 && v.y >= -1 && v.y <= 845,
              "portrait HUD stays in viewport");
    auto es = ui.vertices;
    ui.begin();
    p.english = true;
    c.open(f, g, p);
    c.live.active = true;
    c.draw(ui);
    bool differs = es.size() != ui.vertices.size();
    for (size_t i = 0; !differs && i < es.size(); ++i)
        differs = es[i].u != ui.vertices[i].u || es[i].v != ui.vertices[i].v;
    check(differs, "real ES and EN text differ");
    ui.begin();
    ui.text("Información · Gran cañón", 200, 200, 20, 350);
    check(ui.vertices.size() >= 120, "accented text creates real glyph vertices");
#endif
    check(g.day == 73 && g.money == 626 && g.time == 0, "read-only campaign");
    // Live controls are exercised against the same class and geometry as draw.
    auto press = [&](int id) {
        auto controls = c.testControls();
        for (const auto &r : controls)
            if (int(r[0]) == id) {
                SDL_Event event{};
                event.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
                event.button.button = SDL_BUTTON_LEFT;
                event.button.x = r[1] + r[3] / 2;
                event.button.y = r[2] + r[4] / 2;
                c.event(event);
                event.type = SDL_EVENT_MOUSE_BUTTON_UP;
                c.event(event);
                return;
            }
        check(false, "control exists");
    };
    int viewportW = 1280, viewportH = 720;
    auto touchPress = [&](int id) {
        auto controls = c.testControls();
        for (const auto &r : controls)
            if (int(r[0]) == id) {
                SDL_Event event{};
                event.type = SDL_EVENT_FINGER_DOWN;
                event.tfinger.fingerID = 97;
                event.tfinger.x = (r[1] + r[3] / 2) / viewportW;
                event.tfinger.y = (r[2] + r[4] / 2) / viewportH;
                c.event(event);
                event.type = SDL_EVENT_FINGER_UP;
                c.event(event);
                return;
            }
        check(false, "touch control exists");
    };
    auto geometry = [&](const char *label) {
        auto controls = c.testControls();
        for (size_t i = 0; i < controls.size(); ++i) {
            auto a = controls[i];
            check(a[1] >= 0 && a[2] >= 0 && a[1] + a[3] <= viewportW && a[2] + a[4] <= viewportH &&
                      a[3] >= 44 && a[4] >= 44,
                  label);
            for (size_t j = 0; j < i; ++j) {
                auto b = controls[j];
                bool overlap =
                    a[1] < b[1] + b[3] && b[1] < a[1] + a[3] && a[2] < b[2] + b[4] && b[2] < a[2] + a[4];
                check(!overlap, label);
            }
        }
    };
    auto renderBounds = [&]() {
#ifndef WORLD_UI_TEST_CAPTURE
        ui.begin();
        c.draw(ui);
        check(!ui.vertices.empty(), "modal produces real vertices");
        for (const auto &v : ui.vertices)
            check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.y >= -1 &&
                      v.x <= viewportW + 1 && v.y <= viewportH + 1,
                  "modal stays in viewport");
#endif
    };
    c.resize(1280, 720);
    c.open(f, g, p);
    c.live.available = true;
    check(c.testControls().empty() && !c.sessionHit(640, 633), "former play area is empty");
    c.live.active = true;
    key(c, SDLK_I);
    check(c.info && !c.back, "in-game information is still available");
    c.info = false;
    c.live.canCenter = true;
    c.live.extra = true;
    check(!c.bloqueaReloj(), "clock runs during exploration");
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("live geometry");
#ifndef WORLD_UI_TEST_CAPTURE
        c.live.message = "Copia guardada en Continuar";
        c.live.saveConfirmation = true;
        renderBounds();
        auto usesSprite = [&](const char *id) {
            const auto &sprite = ui.entries.at(id);
            return std::any_of(ui.vertices.begin(), ui.vertices.end(), [&](const UiVertex &v) {
                return v.u == float(sprite.x) / ui.width && v.v == float(sprite.y) / ui.height;
            });
        };
        check(usesSprite("notice") && usesSprite("hud-rail"), "save confirmation uses carved event card");
        c.live.message.clear();
        c.live.saveConfirmation = false;
#endif
        auto controls = c.testControls();
        auto pause = std::find_if(controls.begin(), controls.end(), [](auto &r) { return r[0] == 11; });
        auto speed = std::find_if(controls.begin(), controls.end(), [](auto &r) { return r[0] == 12; });
        check(pause != controls.end() && speed != controls.end() &&
                  (*pause)[1] + (*pause)[3] == (*speed)[1] &&
                  std::abs((*speed)[1]+(*speed)[3] - viewportW + hudHeaderLayout(viewportW,viewportH).margin()) < .001f &&
                  std::abs((*speed)[2]+(*speed)[4] - viewportH + hudHeaderLayout(viewportW,viewportH).margin()) < .001f,
              "bottom-right player has adjacent pause and speed controls");
        touchPress(11);
        check(c.action == "pause", "touch toggles playback");
        c.action.clear();
        touchPress(12);
        check(c.action == "speed", "touch adjusts playback speed");
        c.action.clear();
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    key(c, SDLK_P);
    check(c.action == "pause", "pause action");
    c.action.clear();
    press(12);
    check(c.action == "speed", "speed action");
    c.action.clear();
    key(c, SDLK_B);
    geometry("center placement geometry");
    key(c, SDLK_N);
    check(c.action == "recommended", "recommended action");
    c.action.clear();
    key(c, SDLK_B);
    SDL_Event ground{};
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.button = SDL_BUTTON_LEFT;
    ground.button.x = 640;
    ground.button.y = 360;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "center" && std::isfinite(c.pointX) && std::isfinite(c.pointZ), "center ground pick");
    c.action.clear();
    key(c, SDLK_C);
    check(c.bloqueaReloj(), "crop chooser blocks clock");
    c.live.seedPrices={5,18,6,8,10,100,12,150};
    const int sorted[] = {40, 42, 43, 44, 46, 41, 45, 47};
    auto choices = c.testControls();
    check(choices.size() == 9, "all eight crops and close");
    for (size_t n = 0; n < 8 && n < choices.size(); n++)
        check(choices[n][0] == sorted[n], "price order preserves crop identities");
    key(c, SDLK_TAB);
    key(c, SDLK_TAB);
    key(c, SDLK_ESCAPE);
    key(c, SDLK_C);
    key(c, SDLK_TAB);
    key(c, SDLK_RETURN);
    check(!c.bloqueaReloj() && c.crop == 0, "reopening a picker starts at its first card");
    key(c, SDLK_ESCAPE);
    key(c, SDLK_C);
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}, {360, 640}, {320, 320}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("crop chooser geometry");
        renderBounds();
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    press(43);
    check(c.crop == 3 && !c.bloqueaReloj(), "crop index and clock resumes");
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "plant" && c.guideTool()=="plant", "retain seed after planting");
    c.action.clear();
    c.lastSowing = 5000;
    check(!c.finishSowing(14999) && c.guideTool()=="plant", "normal sowing remains armed");
    check(!c.finishSowing(15000) && c.guideTool().empty() && c.action.empty(), "normal timeout without hiring");
    c.action.clear();
    c.live.initialPreparation = true;
    c.lastSowing = 5000;
    key(c, SDLK_C);
    press(43);
    check(!c.finishSowing(14999), "initial planting must keep its full real-time interval");
    c.live.busy = true;
    check(!c.finishSowing(15000), "pending plant cannot race hiring");
    c.live.busy = false;
    check(c.finishSowing(15001) && c.action == "openInitialHiring" && c.guideTool().empty(),
          "finish sowing on real-time expiry");
    c.action.clear();
    check(!c.finishSowing(16000), "single hiring prompt");
    key(c, SDLK_C);
    press(43);
    c.lastSowing = 16000;
    press(19);
    check(c.finishSowing(16100) && c.action == "openInitialHiring", "finish planting without waiting");
    c.action.clear();
    c.live.initialPreparation = false;
    key(c, SDLK_H);
    check(c.bloqueaReloj(), "additional hiring blocks clock");
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}, {360, 640}, {320, 320}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("additional hiring geometry");
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    press(70);
    check(c.crew[0] == 1, "extra count");
    check(c.testHireCost() == 40, "full day young wage");
    g.time = 100;
    check(c.testHireCost() == 24, "prorated young wage");
    wild::readHudSchedule(c.live,nlohmann::json{{"shiftEnds",{200,280}},{"dayClock",{360,720}},{"suggestPlanting",true}});
    const auto clock = c.live.dayClock;
    check(c.live.suggestPlanting, "planting hint comes from campaign");
    check(clock.minuteAt(0) == 360 && clock.minuteAt(539.999999) == 1439 &&
          clock.minuteAt(540) == 0 && clock.minuteAt(720) == 360, "campaign calendar and midnight");
    for (const auto &bad : {nlohmann::json{{"dayClock",{360,0}}}, nlohmann::json{{"dayClock",{1440,720}}},
                            nlohmann::json{{"dayClock",{0,720}},{"shiftEnds",{200,-1}}}}) {
        bool rejected = false;
        try { wild::readHudSchedule(c.live,bad); }
        catch (const std::invalid_argument &) { rejected = true; }
        check(rejected && c.live.dayClock.minuteAt(0) == 360, "invalid schedule leaves previous clock");
    }
    check(c.testHireCost() == 20, "server shift sets prorated fee");
    g.time = 200;
    press(70);
    check(c.crew[0] == 1, "cannot increase a closed shift");
    wild::readHudSchedule(c.live,nlohmann::json::object());
    check(!c.live.suggestPlanting, "stale planting hint cleared");
    check(c.live.dayClock.minuteAt(0) == 425 && c.live.dayClock.minuteAt(300) == 1145,
          "exploration does not inherit campaign calendar");
    g.time = 100;
    check(c.testHireCost() == 24, "reference session does not inherit last shift");
    press(71);
    press(72);
    press(73);
    check(c.testHireCost() == 89, "combined cost rounded once");
    c.live.youngWage = 50;
    c.live.olderWage = 35;
    check(c.testHireCost() == 108, "cost uses engine wages");
    c.live.youngWage = 40;
    c.live.olderWage = 30;
    for (int i = 0; i < 25; i++)
        press(70);
    check(c.testHireCost() > g.money, "over budget fixture");
    press(80);
    check(c.action.empty(), "unaffordable request stays editable without dispatch");
    c.action.clear();
    c.live.busy = true;
    press(80);
    check(c.action.empty(), "busy prevents duplicate request");
    c.live.busy = false;
    c.live.message = "Saldo insuficiente";
    int prior = c.crew[0];
    press(60);
    check(c.crew[0] == prior - 1 && c.live.message == "Saldo insuficiente",
          "rejection retains editable selection");
    while (c.testHireCost() > g.money && c.crew[0]) press(60);
    check(c.testHireCost() <= g.money, "correct selection fits current balance");
    g.time = 250;
    press(80);
    check(c.action.empty(), "expired shift cannot be confirmed");
    g.time = 100;
    press(80);
    check(c.action == "extra", "retry sends corrected selection");
    c.action.clear();
    c.live.message.clear();
    c.extraAccepted();
    check(c.crew[0] == 0 && !c.bloqueaReloj(), "success closes and clears extra selection");
    g.time = 0;
    c.live.hiring = true;
    c.update(.01f);
    check(c.bloqueaReloj(), "mandatory hiring blocks clock");
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}, {360, 640}, {320, 320}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("mandatory hiring geometry");
        renderBounds();
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    g.money = 0;
    press(72);
    check(c.crew[2] == 1, "hiring count");
    press(80);
    check(c.action.empty() && c.crew[2] == 1, "no charge beyond available balance");
    c.action.clear();
    c.live.message = "Saldo insuficiente";
    c.back = false;
    key(c, SDLK_ESCAPE);
    check(!c.back && c.bloqueaReloj(), "mandatory hiring escape confirms exit");
    geometry("hiring return confirmation geometry");
    key(c, SDLK_RETURN);
    check(!c.back && c.crew[2] == 1 && c.bloqueaReloj(), "cancel return retains rejected selection");
    touchPress(84);
    check(!c.back, "mandatory hiring touch back requires confirmation");
    touchPress(83);
    check(c.back, "mandatory hiring touch confirms return");
    c.back = false;
    g.money = 626;
    c.live.message.clear();
    c.live.hiring = false;
    c.update(.01f);
    c.live.outcome = 1;
    geometry("victory choices");
    renderBounds();
    press(170);
    check(c.action == "continuePostgame" && !c.back, "only victory continues the campaign");
    c.action.clear();
    c.live.outcome = -1;
    geometry("defeat return");
    renderBounds();
    for (const auto &control : c.testControls())
        check(int(control[0]) != 170, "defeat cannot continue");
    touchPress(171);
    check(c.back && c.action.empty(), "defeat returns to menu");
    c.back = false;
    c.live.outcome = 0;
    press(10);
    check(c.bloqueaReloj(), "menu blocks clock");
    geometry("menu geometry");
    touchPress(201);
    geometry("play options geometry");
    touchPress(202);
    geometry("play resolution geometry");
    for (int mode:{0,2,3,1}) {
        if (mode) touchPress(202);
        touchPress(210+mode);
        check(c.graphicsMode==mode && c.settingsChanged && c.bloqueaReloj(), "live resolution");
        c.settingsChanged=false;
    }
    const auto sound=c.effectsOn,music=c.musicOn;
    touchPress(203);
    touchPress(204);
    check(c.effectsOn!=sound && c.musicOn!=music && c.action.empty(), "local audio");
    touchPress(81);
    press(18);
    check(c.action == "save" && !c.bloqueaReloj(), "save action and clock resumes");
    c.action.clear();
    c.live.busy = true;
    key(c, SDLK_P);
    check(c.action.empty(), "busy suppresses commands");
    c.live.busy = false;
    key(c, SDLK_B);
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.x = 640;
    ground.button.y = 360;
    c.event(ground);
    SDL_Event drag{};
    drag.type = SDL_EVENT_MOUSE_MOTION;
    drag.motion.x = 680;
    drag.motion.y = 360;
    c.event(drag);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    ground.button.x = 680;
    c.event(ground);
    check(c.action.empty(), "drag never places");
    key(c, SDLK_ESCAPE);
    key(c, SDLK_B);
    SDL_Event touch{};
    touch.type = SDL_EVENT_FINGER_DOWN;
    touch.tfinger.fingerID = 1;
    touch.tfinger.x = .4f;
    touch.tfinger.y = .5f;
    c.event(touch);
    touch.tfinger.fingerID = 2;
    touch.tfinger.x = .6f;
    c.event(touch);
    touch.type = SDL_EVENT_FINGER_UP;
    c.event(touch);
    touch.tfinger.fingerID = 1;
    c.event(touch);
    check(c.action.empty(), "pinch never places");
    key(c, SDLK_ESCAPE);
    c.back = false;
    key(c, SDLK_ESCAPE);
    check(!c.back, "return asks confirmation");
    geometry("return confirmation geometry");
    key(c, SDLK_RETURN);
    check(!c.back, "default confirmation cancels");
    key(c, SDLK_ESCAPE);
    press(83);
    check(c.back, "explicit confirmation returns");
    c.back = false;
#ifndef WORLD_UI_TEST_CAPTURE
    for (const char *id : {"hud-clock",
                           "hud-rail",
                           "hud-divider",
                           "hud-inset",
                           "hud-danger",
                           "hud-days",
                           "hud-options",
                           "hud-home-landscape",
                           "hud-build-landscape",
                           "hud-grow-landscape",
                           "hud-home-portrait",
                           "hud-build-portrait",
                           "hud-grow-portrait",
                           "hud-magic-landscape",
                           "hud-magic-portrait",
                           "hud-raid",
                           "notice",
                           "player",
                           "play-icon",
                           "pause-icon",
                           "forward-icon",
                           "hud-energy",
                           "energy-ready",
                           "sheet-card",
                           "sheet-chosen",
                           "sheet-title",
                           "frame_center",
                           "frame_tr",
                           "hud-coin",
                           "hud-center",
                           "crew-card",
                           "crew-chosen",
                           "sheet-plus",
                           "sheet-minus",
                           "energy-base",
                           "energy-fill",
                           "spell0",
                           "spell1",
                           "spell2",
                           "spell3",
                           "defense-wall0",
                           "defense-wall1",
                           "defense-wall2",
                           "defense-wall3",
                           "defense-wall4"})
        check(ui.entries.count(id) == 1, "HUD atlas sprite exists");
    for (int i = 0; i < 4; i++)
        check(ui.entries.count("hud-portrait" + std::to_string(i)) == 1, "hiring portrait exists");
    for (int i = 0; i < 8; i++)
        check(ui.entries.count("hud-crop" + std::to_string(i)) == 1, "crop sprite exists");
    ui.begin();
    c.draw(ui);
    check(ui.vertices.size() > 180, "live HUD draws with real WildUI");
#endif
    check(g.day == 73 && g.money == 626 && g.time == 0, "live HUD does not mutate campaign");
    c.resize(1280, 720);
    c.live.center = true;
    c.live.canCenter = true;
    c.live.canWall = true;
    c.live.capacity = {3, 3, 3, 3, 3};
    c.live.cost = {10, 20, 35, 55, 80};
    press(13);
    geometry("build chooser");
    press(101);
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}, {360, 640}, {320, 320}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("wall materials");
        renderBounds();
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    press(122);
    {
        auto wall = c;
        SDL_Event finger{};
        auto trace=[&](auto type,float x,float y) {
            finger.type=type;
            finger.tfinger.fingerID=7;
            finger.tfinger.x=x;
            finger.tfinger.y=y;
            wall.event(finger);
        };
        const auto before=wall.camera;
        trace(SDL_EVENT_FINGER_DOWN,.4f,.5f);
        trace(SDL_EVENT_FINGER_MOTION,.55f,.5f);
        trace(SDL_EVENT_FINGER_MOTION,.55f,.63f);
        check(wall.action.empty() && wall.stroke.size()==3,"finger preview before purchase");
        using Issue = wild::campaign::WallIssue;
        check(WorldControls::wallNotice({Issue::funds,730,594},false)=="Coste 730 · Disponible 594" &&
              WorldControls::wallNotice({Issue::crop},true)=="A crop blocks the wall" &&
              WorldControls::wallNotice({Issue::passage},false).find("puerta")!=std::string::npos,
              "wall receipt distinguishes budget, physical obstacles and routes");
        const auto probe=wall.takeWallProbe();
        check(probe && probe->path.size()==3 && !wall.takeWallProbe(),"only changed strokes trigger a probe");
        std::vector<WorldEffect> preview;
        check(wall.acceptWallProbe(probe->revision,1),"accept current wall hint");
        wall.appendPreview(preview,[](float,float){return 0.f;});
        check(preview.size()==2 && preview[0].kind=="wallBlocked" && preview[1].kind=="wallBlocked",
              "one obstruction invalidates the entire line");
        trace(SDL_EVENT_FINGER_MOTION,.55f,.655f);
        const auto moved=wall.takeWallProbe();
        check(moved && !wall.acceptWallProbe(probe->revision,1) && wall.acceptWallProbe(moved->revision,0)
              && !wall.blockedEdge,"stale reply ignored after moving");
        trace(SDL_EVENT_FINGER_UP,.55f,.67f);
        check(!wall.acceptWallProbe(moved->revision,1),"no preview after release");
        auto retry=c;
        retry.traceWall(300,0,0);
        retry.traceWall(301,5,0);
        retry.traceWall(301,5,4);
        const auto end=retry.takeWallProbe();
        check(end && retry.acceptWallProbe(end->revision,2),"mark last segment blocked");
        retry.traceWall(301,5.2f,2);
        check(retry.stroke.size()==3 && retry.stroke.back()==WorldControls::WallPoint{5,2},
              "off-axis backtracking shortens instead of doubling");
        retry.traceWall(301,5,0);
        check(retry.stroke.size()==2 && !retry.blockedEdge &&
              !retry.acceptWallProbe(end->revision,2),"back over blocked corner clears rejection");
        retry.traceWall(301,3,.1f);
        retry.traceWall(301,3,-4);
        retry.traceWall(302,3,-4);
        check(retry.action=="wall" && retry.wallBends.size()==1 &&
              retry.wallBends[0]==WorldControls::WallPoint{3,0} && retry.pointZ==-4,
              "only the corrected path is purchased");
        check(retry.wallMode(),"wall remains selected after a stroke");
        retry.action.clear();
        retry.lastToolUse=1000;
        retry.finishSowing(10999);
        check(retry.wallMode(),"ten seconds to draw again");
        retry.finishSowing(11000);
        check(!retry.wallMode(),"idle wall mode expires");
        retry=c;
        retry.traceWall(300,0,0);
        retry.traceWall(301,7,0);
        retry.traceWall(301,7,1.2f);
        retry.traceWall(301,6,1.2f);
        retry.traceWall(301,3,1.3f);
        retry.traceWall(302,3,1.3f);
        check(retry.wallBends.empty() && retry.pointX==3 && retry.pointZ==0,"broad return stroke and lift");
        retry=c;
        retry.traceWall(300,0,0);
        retry.traceWall(301,5,0);
        retry.traceWall(301,5,3);
        retry.traceWall(301,2,0);
        check(retry.stroke.size()==2 && retry.stroke.back()==WorldControls::WallPoint{2,0},
              "one sparse move may rewind past a bend");
        retry.traceWall(301,0,0);
        retry.traceWall(302,0,0);
        check(retry.action.empty() && retry.stroke.empty(),"full rewind costs nothing");
        retry=c;
        for (auto p : std::vector<WorldControls::WallPoint>{{0,0},{6,0},{6,5},{3,5},{3,3},{0,3}})
            retry.traceWall(retry.stroke.empty()?300:301,p[0],p[1]);
        retry.traceWall(302,0,0);
        check(retry.wallBends.size()==5 && retry.pointX==0 && retry.pointZ==0,
              "concave closed loop does not rewind across its interior");
        check(wall.action=="wall" && wall.wallBends.size()==1 && wall.stroke.empty(),
              "continuous stroke commits a single bent wall");
        check(wall.camera.yaw==before.yaw && wall.camera.x==before.x && wall.camera.z==before.z,
              "wall stroke did not move the camera");
    }
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.button = SDL_BUTTON_LEFT;
    ground.button.x = 640;
    ground.button.y = 360;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action.empty(), "first wall point only");
    SDL_Event hover{};
    hover.type = SDL_EVENT_MOUSE_MOTION;
    hover.motion.x = 730;
    hover.motion.y = 360;
    c.event(hover);
    std::vector<WorldEffect> markers, events{{"shield"}};
    auto preview = [&]() -> const auto & {
        return wild::render::composeEffects(markers, events, &c, {}, nullptr, c.camera, 1280, 720,
            [&](float x, float z) { return f.heightAt(x,z); });
    };
    check(preview().size() == 3 && markers[0].kind == "aim" && markers[1].kind == "wall" &&
          markers[2].kind == "shield", "placement before published effects");
    events.clear();
    preview();
    check(markers.size() == 2 && markers.back().kind == "wall" && markers.back().toX != markers.back().x,
          "wall stroke follows pointer");
    check(c.action.empty(), "hover cannot spend");
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.x = 650;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "wall" && c.material == 2, "wall second point action");
    c.action.clear();
    c.live.unlocked = {true, true, true, true};
    c.live.enabled = {true, true, true, true};
    press(21);
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}, {360, 640}, {320, 320}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("magic chooser");
        renderBounds();
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    c.live.cooldown = 3;
    press(110);
    check(c.bloqueaReloj(), "cooldown blocks shield selection");
    c.live.cooldown = 0;
    press(110);
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.x = 640;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "shield", "shield area action");
    c.action.clear();
    LiveTarget target;
    target.id = "plant-1";
    target.x = c.camera.x;
    target.y = c.camera.y;
    target.z = c.camera.z;
    target.radius = 1;
    target.eligible = true;
    c.live.crops = {target};
    press(21);
    press(111);
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "growth" && c.targetId == "plant-1", "growth targets eligible crop");
    c.action.clear();
    press(21);
    press(112);
    c.live.enabled[2] = false;
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action.empty(), "disabled spell is rechecked at impact");
    key(c, SDLK_ESCAPE);
    c.live.enabled[2] = true;
    target.id = "beast-1";
    c.live.beasts = {target};
    c.live.raid = true;
    geometry("raid badge");
    for (auto size : {std::pair{1280,720}, {725,408}, {2424,1080}, {390,844}, {740,360}}) {
        viewportW=size.first;
        viewportH=size.second;
        c.resize(viewportW,viewportH);
        geometry("responsive raid controls");
        renderBounds();
        if (viewportW==1280) {
            check(c.sessionHit(1218,60)==10 && c.sessionHit(1118,666)==11 && c.sessionHit(1200,666)==12 &&
                  c.sessionHit(140,153)==22 && c.sessionHit(794,69)==23 && c.sessionHit(1170,243)==17 &&
                  c.sessionHit(1170,321)==13 && c.sessionHit(1170,402)==14 && c.sessionHit(1170,482)==21 &&
                  !c.sessionHit(640,350), "reference HUD hit coordinates");
        }
    }
    viewportW=1280;
    viewportH=720;
    c.resize(viewportW,viewportH);
    renderBounds();
    key(c, SDLK_M);
    geometry("magic");
    press(113);
    c.live.beasts.front().eligible = false;
    check(preview().empty(), "no targeting marker for an unavailable beast");
    c.live.beasts.front().eligible = true;
    preview();
    check(markers.size() == 1 && markers.front().kind == "aim" && markers.front().x == target.x,
          "aim follows the beast");
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "attack" && c.targetId == "beast-1" && c.targeting(), "attack stays armed after a valid cast");
    c.action.clear();
    target.id = "wall-1";
    c.live.blessings = {target};
    c.live.canBless = true;
    press(23);
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action.empty() && c.bloqueaReloj(), "blessing requires confirmation");
    key(c, SDLK_RETURN);
    check(c.action.empty(), "blessing defaults to cancel");
    press(23);
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    c.live.canBless = false;
    press(131);
    check(c.action.empty() && c.targetId.empty(), "a charge lost during confirmation is not spent");
    c.live.canBless = true;
    press(23);
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    press(131);
    check(c.action == "bless" && c.targetId == "wall-1", "blessing only after confirmation");
    c.action.clear();
    // Repair selection is presentation only; authoritative rejection remains visible to the host.
    target.id = "repair-1";
    target.eligible = true;
    c.live.repairs = {target};
    c.live.canRepair = true;
    press(13);
    geometry("repair chooser");
    press(102);
    key(c, SDLK_ESCAPE);
    check(c.action.empty(), "cancel repair without ordering");
    press(13);
    press(102);
    c.live.canRepair = false;
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.x = 640;
    ground.button.y = 360;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action.empty(), "repair permission checked on pick");
    key(c, SDLK_ESCAPE);
    c.live.canRepair = true;
    press(13);
    press(102);
    key(c, SDLK_RETURN);
    check(c.action == "repair" && c.targetId == "repair-1", "keyboard selects damaged target");
    c.action.clear();
    press(13);
    press(102);
    SDL_Event repairTouch{};
    repairTouch.type = SDL_EVENT_FINGER_DOWN;
    repairTouch.tfinger.fingerID = 42;
    repairTouch.tfinger.x = .5f;
    repairTouch.tfinger.y = .5f;
    c.event(repairTouch);
    repairTouch.type = SDL_EVENT_FINGER_UP;
    c.event(repairTouch);
    check(c.action == "repair" && c.targetId == "repair-1", "touch selects damaged target");
    c.action.clear();
    check(g.money == 626, "repair selection does not charge");
    // Aim along the flat side. The synthetic +20 m cliff east of the plaza
    // lifts the orbit away from the ground under the central crosshair.
    c.camera.yaw=0;
    c.camera.y=f.heightAt(c.camera.x,c.camera.z)+.18f;
    target.y=f.heightAt(target.x,target.z);
    target.id = "wall-3";
    using Rows = nlohmann::json;
    Rows defense = {{"unlocked",c.live.unlocked},{"enabled",c.live.enabled},
                    {"capacity",c.live.capacity},{"cost",c.live.cost},{"cooldown",0},
                    {"canCenter",true},{"canWall",true},{"canBless",true},{"canRepair",true},
                    {"crops",Rows::array()},{"beasts",Rows::array()},{"blessings",Rows::array()},
                    {"repairs",{{"repair-1",target.x,target.z,1.2,true}}},
                    {"removals",{{target.id,target.x,target.z,1.2,true,6,true}}}};
    {
        struct Host {
            wild::render::EventFrame raidFrame;
            WorldCamera orbitCamera{0,2,0,.5f,.72f,38.75f},drawnCamera{};
            unsigned drawnWidth=390,drawnHeight=844,biome=0;
            float homeX=0,homeZ=0;
            struct {float scale=1; int width=390,height=844;} hudSpace;
            struct {std::vector<WorldItem> rows;const auto &items()const{return rows;}} current;
            wild::webgpu::CameraSolids solids;
            int homeCalls = 0;
            bool moveCamera(int action, float, float, float, float) {
                if (action) return false;
                ++homeCalls;
                return true;
            }
            float heightAt(float,float) const {return 2.f;}
        } host;
        wild::webgpu::ActionHud hud;
        {
            wild::webgpu::ActionHud fieldHud;
            auto fieldDefense=defense;
            fieldDefense["fieldGestures"]=true;
            Rows fieldState={{"hud",{{"center",true},{"energy",75},{"defense",fieldDefense}}}};
            for (bool reduced : {false,true,false}) {
                if (reduced) fieldState["reducedMotion"]=true;
                else fieldState.erase("reducedMotion");
                check(fieldHud.apply(fieldState,[](float,float){return 2.f;}),"web field update");
                ui.begin();
                check(fieldHud.draw(ui,390,844,20,0,500,false,true,false,1,host.orbitCamera),"web field draw");
                fieldHud.observe(.04f);
                check(fieldHud.testFieldReduced()==reduced,"web field motion preference follows publication");
            }
        }
        auto d=defense;
        d["waveIndex"]=2;
        d["beasts"]={{"a",0,7.8489,1.1,true},{"b",0,-7.8489,1.1,true},
                     {"c",5.6834,10.8867,1.1,true},{"d",5.6834,-10.8867,1.1,true},
                     {"e",8.9369,11.0466,1.1,true}};
        Rows state={{"hud",{{"center",true},{"energy",75},{"raid",true},{"defense",d}}}};
        check(hud.apply(state,[](float,float){return 2.f;}),"web split wave");
        auto &cam=host.orbitCamera;
        ui.begin();
        check(hud.draw(ui,390,844,20,0,500,false,true,false,1,cam),"web raid HUD");
        check(!hud.input(host,WorldControls::centerButton,0,0) && host.homeCalls == 1,
              "web home command resets the camera locally");
        auto advance=[&](bool held){
            if (hud.raidView(host.raidFrame,cam,390,844,.04f,false,false,false,held))
                wild::liftCamera(cam,[](float,float){return 2.f;});
        };
        auto tap=[&]{
            host.raidFrame.hold();
            for(int j=0;j<3;j++) advance(true);
            check(!hud.input(host,22,0,0),"web alert stays local");
            for(int j=0;j<17;j++) advance(false);
        };
        advance(false);
        const int originalWave = host.raidFrame.lastWave;
        tap();
        check(cam.x==0 && cam.z>7,"web first tap");
        tap();
        check(cam.x>8 && cam.z>11,"web repeat after held input");
        check(originalWave>=0 && host.raidFrame.lastWave==originalWave,"overview preserves the current wave");
        host.raidFrame.interrupt();
        cam={0,2,0,0,.72f,38.75f};
        state["hud"]["defense"]["beasts"]={{"a",-7,0,1.1,true},{"b",7,0,1.1,true}};
        check(hud.apply(state,[](float,float){return 2.f;}),"web two distant flanks");
        tap();
        check(cam.x==-7,"web focus after interruption");
        tap();
        check(std::abs(cam.x)<.001f && cam.distance>54 && cam.distance<=65,"web common centre");
        host.raidFrame.interrupt();
        cam={0,2,0,0,.72f,38.75f};
        state["hud"]["defense"]["beasts"]={{"a",-5,0,1.1,true},{"b",5,0,1.1,true}};
        check(hud.apply(state,[](float,float){return 2.f;}),"web HUD flanks");
        tap();
        tap();
        auto right=wild::render::projectGuide(5,3.1f,0,cam,390,844);
        auto left=wild::render::projectGuide(-5,3.1f,0,cam,390,844);
        check(left && left->x>46.8f && right && right->x<wild::HudActions(390,844,false).rect(17).x-15,
              "web overview keeps the right flank clear of actions");
    }
    defense["waveIndex"]=2;
    wild::readHudDefense(c.live,defense,[&](float x,float z){return f.heightAt(x,z);});
    check(c.live.raidWave==2,"shared defense wave");
    defense.erase("waveIndex");
    defense["seedPrices"]={10,6,6,8,5,100,12,150};
    auto loadDefense = [&] {
        wild::readHudDefense(c.live,defense,[&](float x,float z){return f.heightAt(x,z);});
    };
    defense["blessingTerms"]={{"growth",17},{"harvest",24},{"wall",26},{"neighbor",9}};
    loadDefense();
    check(c.live.raidWave==-1,"legacy defense clears wave");
    check(c.live.blessingSummary(true,false)[0]=="Crecimiento cercano +17%, valor +24%" &&
          c.live.blessingSummary(false,true)[0]=="Damage to this segment -26%" &&
          c.live.blessingSummary(false,true)[1]=="Damage to adjacent segments -9%",
          "blessing rates come from the authoritative offer");
    defense.erase("blessingTerms");
    loadDefense();
    check(!c.live.blessingTerms && c.live.blessingSummary(false,true)[0]=="Protects this wall",
          "missing terms clear an old preview");
    press(14);
    auto repriced=c.testControls();
    check(repriced.size()==9 && repriced[0][0]==44 && repriced[1][0]==41 && repriced[2][0]==42,
          "updated prices sort by cost and species without changing identity");
    press(44);
    check(c.crop==4, "repriced crop retains its species");
    key(c, SDLK_ESCAPE);
    check(c.live.removals.size()==1 && c.live.removals.front().refund==6 && c.live.removals.front().blessed,
          "read authoritative removal terms");
    press(13);
    auto checkRemovalPanel = [&](const char *name) {
        for (auto size : {std::pair<int, int>{740,360},{390,844},{320,320},{1280,720}}) {
            viewportW = size.first;
            viewportH = size.second;
            c.resize(viewportW, viewportH);
            geometry(name);
            renderBounds();
        }
    };
    checkRemovalPanel("repair and removal");
    press(103);
    key(c, SDLK_RETURN);
    check(c.action.empty() && c.bloqueaReloj() && c.testLiveFocus()==132, "removal defaults to cancel");
    checkRemovalPanel("removal confirmation");
    key(c, SDLK_RETURN);
    check(c.action.empty() && !c.bloqueaReloj() && c.targetId.empty(), "cancel keeps wall");
    c.live.repairs.clear();
    auto removeByTouch=[&] {
        press(13);
        geometry("remove without repair");
        press(103);
        repairTouch.type = SDL_EVENT_FINGER_DOWN;
        c.event(repairTouch);
        repairTouch.type = SDL_EVENT_FINGER_UP;
        c.event(repairTouch);
        check(c.action.empty() && c.targetId=="wall-3" && c.bloqueaReloj(), "touch asks before removal");
    };
    removeByTouch();
    touchPress(132);
    check(c.action.empty() && c.targetId.empty() && !c.bloqueaReloj(), "touch cancels removal");
    removeByTouch();
    c.live.removals.front().blessed = false;
    press(133);
    check(c.action.empty() && c.targetId.empty(), "reject changed blessing");
    removeByTouch();
    c.live.removals.front().refund = 5;
    press(133);
    check(c.action.empty() && c.targetId.empty(), "reject changed refund");
    removeByTouch();
    defense.erase("removals");
    loadDefense();
    check(c.live.removals.empty(), "missing removal list clears previous targets");
    press(133);
    check(c.action.empty() && c.targetId.empty(), "reject disappeared target");
    target.refund = 0;
    target.blessed = false;
    c.live.removals = {target};
    removeByTouch();
    press(133);
    check(c.action=="removeWall" && c.targetId=="wall-3" && g.money==626, "send removal without local refund");
    c.action.clear();
    c.live.removals.clear();
    defense["crops"]={{"ripe",target.x,target.z,.55,true},{"green",target.x,target.z,.55,true}};
    defense["harvest"]={"ripe"};
    loadDefense();
    press(14);
    checkRemovalPanel("harvest picker");
    touchPress(48);
    repairTouch.type = SDL_EVENT_FINGER_DOWN;
    c.event(repairTouch);
    repairTouch.type = SDL_EVENT_FINGER_UP;
    c.event(repairTouch);
    check(c.action=="harvest" && c.targetId=="ripe" && g.money==626, "request harvest without local payment");
    c.action.clear();
    press(14);
    press(48);
    defense.erase("harvest");
    defense.erase("seedPrices");
    loadDefense();
    check(c.live.seedPrices[4]==0, "missing catalog does not retain previous seed prices");
    key(c, SDLK_RETURN);
    check(c.live.harvest.empty() && c.action.empty(), "harvest offer withdrawn before pick");
    key(c, SDLK_ESCAPE);
    defense["staffCenters"]={{"home",target.x+30,target.z,1.8,true},{"remote",target.x,target.z,1.8,true}};
    loadDefense();
    c.live.extra=true;
    g.time=0;
    press(15);
    check(c.targeting() && !c.bloqueaReloj(),"choose where to send additional staff");
    repairTouch.type = SDL_EVENT_FINGER_DOWN;
    c.event(repairTouch);
    repairTouch.type = SDL_EVENT_FINGER_UP;
    c.event(repairTouch);
    check(c.bloqueaReloj() && c.extraCenterId=="remote","picked remote center");
    press(70);
    press(80);
    check(c.action=="extra" && c.extraCenterId=="remote" && c.testHireCost()==40, "reinforce selected center");
    c.action.clear();
    c.extraAccepted();
    check(c.extraCenterId.empty(),"accepted crew clears destination");
    press(15);
    key(c, SDLK_RETURN);
    press(70);
    defense["staffCenters"].erase(1);
    loadDefense();
    press(80);
    check(c.action.empty(),"no fallback assignment after center loss");
    key(c, SDLK_ESCAPE);
    press(15);
    check(c.bloqueaReloj() && c.extraCenterId=="home", "single center opens hiring directly");
    const int priorBalance=g.money;
    defense["extraReserve"]=5;
    loadDefense();
    press(73);
    g.money=34;
    press(80);
    check(c.action.empty() && c.bloqueaReloj(),"extra hire cannot consume first seed");
    g.money=35;
    press(80);
    check(c.action=="extra" && c.extraCenterId=="home","extra hire leaves exactly one seed");
    c.action.clear();
    defense.erase("extraReserve");
    loadDefense();
    g.money=30;
    press(80);
    check(c.action=="extra","previous reserve clears when no longer needed");
    g.money=priorBalance;
    c.action.clear();
    press(81);
    check(c.extraCenterId.empty(),"cancel clears destination");
    defense["settlement"]={{"culture","mapungubwe"},{"cost",50000}};
    loadDefense();
    auto requestSite=[&] {
        press(13);
        checkRemovalPanel("settlement alongside ordinary construction");
        press(104);
        check(c.targeting(),"aim settlement");
        c.sessionInput(g,6,640,360,[](float &x,float &z){x=84;z=11;return true;});
        check(c.action=="previewVillage" && c.testLiveFocus()==134 && c.bloqueaReloj() &&
              c.pointX==84 && c.pointZ==11 && c.settlementCulture=="mapungubwe","request before founding");
        c.action.clear();
    };
    requestSite();
    press(135);
    check(c.action.empty() && c.bloqueaReloj(),"never buy before quote");
    auto &proposal=defense["settlement"]["quote"];
    proposal={{"x",84},{"z",11},{"site",{84,11}},{"valid",true},{"affordable",true},
              {"needsCenter",true},{"buildings",{{85,12,1.5},{83,10,1.1}}}};
    loadDefense();
    auto siteEffects=[&] {
        std::vector<WorldEffect> result;
        c.appendPreview(result,[&](float x,float z){return f.heightAt(x,z);});
        return result;
    };
    check(siteEffects().size()==2,"draw confirmed layout");
    checkRemovalPanel("found village confirmation");
    for (const auto size : {std::pair<int,int>{320,240},{568,320},{1280,720}}) {
        viewportW=size.first;
        viewportH=size.second;
        c.resize(viewportW,viewportH);
        geometry("settlement controls fit");
        renderBounds();
        touchPress(136);
        check(c.action.empty() && c.bloqueaReloj() && c.testLiveFocus()==137 &&
              c.testControls().size()==1 && siteEffects().size()==2,"inspect the entire settlement");
        geometry("return from settlement inspection");
        renderBounds();
        c.sessionInput(g,135,0,0,[](float &,float &){return false;});
        check(c.action.empty() && c.testLiveFocus()==137,"stale confirmation during inspection");
        touchPress(137);
        check(c.action.empty() && c.testLiveFocus()==134 && siteEffects().size()==2,
              "inspection preserves quote and returns to cancel");
    }
    key(c, SDLK_TAB);
    key(c, SDLK_RETURN);
    check(c.testLiveFocus()==137 && c.action.empty(),"inspect site by keyboard");
    key(c, SDLK_ESCAPE);
    check(c.testLiveFocus()==134 && c.action.empty() && c.bloqueaReloj(),"back returns to the offer");
    touchPress(134);
    check(c.action.empty() && !c.bloqueaReloj() && siteEffects().empty(),"cancel village");
    requestSite();
    proposal["x"]=80;
    loadDefense();
    press(135);
    check(c.action.empty() && c.bloqueaReloj(),"stale site quote rejected");
    proposal["x"]=84;
    proposal["affordable"]=false;
    loadDefense();
    press(135);
    check(c.action.empty() && c.bloqueaReloj(),"reject unaffordable settlement");
    key(c, SDLK_ESCAPE);
    requestSite();
    proposal["affordable"]=true;
    loadDefense();
    touchPress(135);
    check(c.action=="foundVillage" && !c.bloqueaReloj() && c.pointX==84 && c.pointZ==11,
          "confirm settlement at original requested location");
    c.action.clear();
    defense.erase("settlement");
    loadDefense();
    check(c.live.settlementCulture.empty() && !c.live.settlementCost,"no stale settlement after game reset");
    {
        using Json=nlohmann::json;
        WorldControls field;
        field.resize(1280,720);
        field.camera={0,.85f,0,0,.68f,22};
        field.live.active=true;
        Json message={{"fieldGestures",true}};
        auto &display=field.live.field;
        using wild::hud::micro::CardPhase;
        auto quads=[&](const char *id){
            const auto &s=ui.entries.at(id);
            const auto n=std::count_if(ui.vertices.begin(),ui.vertices.end(),[&](const UiVertex &v){
                return v.u0==float(s.x)/ui.width && v.v0==float(s.y)/ui.height &&
                       v.u1==float(s.x+s.w)/ui.width && v.v1==float(s.y+s.h)/ui.height;
            });
            return n/6;
        };
        display.read(message);
        field.observeField(.05f,false);
        check(!display.observation(),"empty field has no transport cost");
        field.live.crops={{"ripe",0,0,0,.6f,true},{"protected",1,0,0,.6f,false},
                          {"distant",800,0,0,.6f,true}};
        field.observeField(.05f,false);
        auto sample=display.observation();
        check(sample && sample->at("visible")==Json::array({"ripe"}) && !sample->at("blocked").get<bool>(),
              "field sends only projected available targets");
        field.observeField(.05f,false);
        check(!display.observation(),"stationary field has no repeated observations");
        wild::CameraObstacles catalog;
        catalog.buildings["house:test"]={{2.f,1.f,4.f}};
        std::vector<WorldItem> cover(1);
        cover.front().mesh="house:test";
        cover.front().z=1.f;
        field.observeField(.05f,false,catalog,cover);
        sample=display.observation();
        check(sample && sample->at("visible").empty(),"roof blocked by an occupied house");
        field.observeField(.05f,false);
        sample=display.observation();
        check(sample && sample->at("frequency")=="adaptive" && !sample->at("paused").get<bool>() &&
              sample->at("visible")==Json::array({"ripe"}),"field did not reopen after roof");
        message["microevent"]={{"id","micro:5"},{"type","flower"},{"targetId","ripe"},
            {"durationMicros",10000000},{"remainingMicros",7000000},{"status","active"},{"effect","G"},{"amount",5}};
        display.read(message);
        field.observeField(.05f,false);
        check(field.sessionHit(640,360)==180,"field hit after projected ticket");
        ui.begin();
        display.draw(ui);
        check(quads("micro34")==3 && quads("notice")>0,"three projected flowers and local card missing");
        for (int i=0;i<64;++i)
            check(ui.entries.count("micro"+std::to_string(i))==1,"missing microevent atlas cell");
        auto touch=[&](Uint32 type,int id) {
            SDL_Event e{};
            e.type=type;
            e.tfinger.x=.5f; e.tfinger.y=.5f;
            e.tfinger.fingerID=id;
            field.event(e);
        };
        check(!display.begin(0,0) && !display.observation(),"miss claimed a microevent");
        touch(SDL_EVENT_FINGER_DOWN,10);
        field.observeField(.05f,false);
        sample=display.observation();
        check(sample && sample->value("contact","")=="micro:5" && !sample->contains("completed"),
              "first deliberate microevent contact missing");
        touch(SDL_EVENT_FINGER_UP,11);
        check(display.held(),"other pointer cannot release field");
        touch(SDL_EVENT_FINGER_CANCELED,10);
        check(!display.held(),"field releases aborted press");
        touch(SDL_EVENT_FINGER_DOWN,12);
        for (int i=0;i<35;++i) {
            display.read(message);
            field.observeField(.05f,false);
        }
        touch(SDL_EVENT_FINGER_UP,12);
        sample=display.observation();
        check(sample && sample->value("completed","")=="micro:5" && !sample->contains("contact") && !display.held(),
            "hold submits only the observed ticket");
        field.observeField(.1f,false);
        // A held completion keeps its original visibility until the owner
        // takes it. The next frame synchronizes the view, never the gesture.
        auto refreshed=display.observation();
        if (sample) sample->erase("completed");
        check(refreshed && refreshed==sample && !refreshed->contains("completed") &&
              !refreshed->contains("contact") && field.sessionHit(640,360)!=180,
              "only the current visibility may follow a retained completion");
        field.observeField(.1f,false);
        check(!display.observation(),"stationary field reissued the synchronized frame");
        message["microevent"]["id"]="micro:star";
        message["microevent"]["type"]="star";
        message["microevent"]["effect"]="D";
        message["microevent"]["amount"]=1;
        display.read(message);
        field.observeField(.05f,false);
        touch(SDL_EVENT_FINGER_DOWN,14);
        touch(SDL_EVENT_FINGER_UP,14);
        field.observeField(.05f,false);
        sample=display.observation();
        check(sample && sample->value("completed","")=="micro:star","missing star observation");
        auto acknowledged=message;
        acknowledged.erase("microevent");
        field.observeField(.24f,false);
        check(display.testPhase()==CardPhase::Pending&&!display.held()&&!display.observation()&&
              field.sessionHit(640,360)!=180,"pending gesture repeated or celebrated before confirmation");
        acknowledged["microReceipt"]={{"ticket","micro:star"},{"targetId","ripe"},{"type","star"},
            {"effect","D"},{"amount",1},{"value",100},{"result","success"},{"delta",0},{"reason","ok"}};
        display.read(acknowledged);
        field.observeField(.05f,false);
        ui.begin();
        display.draw(ui);
        check(display.testPhase()==CardPhase::Success && quads("notice")>0 && quads("micro37")>=1 &&
              !display.held() && !display.observation() && field.sessionHit(640,360)!=180,
              "receipt retained a hit, lost a mark or repeated completion");
        for (int i=0;i<19;++i){display.read(acknowledged);field.observeField(.1f,false);}
        ui.begin();
        display.draw(ui);
        check(ui.vertices.empty() && !display.observation(),"stale microevent fade");
        message["microevent"]["id"]="micro:6";
        message["microevent"]["type"]="seeds";
        message["microevent"]["effect"]="M";
        display.read(message);
        field.observeField(.05f,false);
        ui.begin();
        display.draw(ui);
        check(quads("micro0")==14 && quads("seed-light")>=14 && quads("notice")>0,
              "seed cluster uses one fading light behind each seed");
        touch(SDL_EVENT_FINGER_DOWN,13);
        field.observeField(.05f,true);
        sample=display.observation();
        check(!display.held() && sample && sample->at("blocked")==true && !sample->contains("contact") && sample->at("visible").empty(),
              "covering a target cancels capture");
        touch(SDL_EVENT_FINGER_UP,13);
        field.live.speed=5;
        field.observeField(.05f,false);
        sample=display.observation();
        check(sample && sample->at("speed")==5,"field speed follows player");
        field.camera.yaw+=.15f;
        field.observeField(.05f,false);
        sample=display.observation();
        check(sample && sample->at("moving")==true && sample->at("visible")==Json::array({"ripe"}) &&
              !display.selectable() && !sample->contains("contact") && !sample->contains("completed"),
              "orbit tracks an active target without accepting accidental input");
        field.live.crops.clear();
        field.live.wood={{"wood",0,0,0,.6f,true}};
        field.observeField(.05f,false);
        sample=display.observation();
        check(sample && sample->at("moving")==false && sample->at("visible")==Json::array({"wood","ripe"}) &&
              display.offering("micro:6"),"wood and the retained crop position must coexist after motion");
        field.live.crops={{"ripe",0,0,0,.6f,true}};
        field.fieldSettings(1,true);
        field.observeField(.05f,false);
        sample=display.observation();
        check(sample&&sample->at("frequency")=="low"&&field.confirmField(true),"accessible confirmation");
        field.observeField(.35f,false);
        display.observation();
        field.live.paused=true;field.observeField(.5f,false);
        sample=display.observation();
        check(sample&&sample->at("paused")==true&&!display.held()&&!display.selectable(),"pause kept finger");
        field.confirmField(false);
        field.live.paused=false;field.observeField(.04f,false);
        display.observation();
        check(field.confirmField(true),"resume key");
        field.observeField(.84f,false);
        check(display.testPhase()==CardPhase::Offer,"hold too short at x5");
        field.observeField(.02f,false);
        sample=display.observation();
        check(sample&&sample->value("completed","")=="micro:6","progress lost across pause");
        field.confirmField(false);
        field.fieldSettings(0,false);
        field.observeField(.01f,false);
        sample=display.observation();
        check(sample&&sample->at("frequency")=="off"&&!display.selectable(),"disabled field captures");
        display.read(Json::object());
        check(!display.observation() && !display.held(),"cleared after leaving campaign");
    }
    WorldFrame village = f;
    village.items.push_back({});
    g.biome = 0;
    WorldControls focused;
    focused.resize(1280, 720);
    focused.open(village, g, p);
    check(focused.camera.distance == 25 && std::abs(focused.camera.pitch - .72f) < 1e-6,
          "savanna village framing");
    {
        auto canyon = village;
        canyon.items.front().x = 20;
        canyon.items.front().z = 1;
        auto initial = g;
        initial.biome = 4;
        initial.buildings = 0;
        WorldControls river;
        river.resize(1280, 720);
        river.open(canyon, initial, p);
        check(river.camera.x == 15 && river.camera.z == -2 && river.camera.distance == 35 &&
              std::abs(river.camera.yaw) <= .7f && river.camera.pitch == .36f, "canyon framing");
        const auto first = river.camera;
        river.camera.yaw = 2;
        river.camera.x += 40;
        river.recenter();
        check(river.camera.x == first.x && river.camera.z == first.z && river.camera.yaw == first.yaw,
              "canyon home orbit");
        for (float side : {-1.f,1.f}) {
            auto valley = [side](float x,float) {return std::abs(x - side*12) < 6 ? 3.f : 34.f;};
            const auto v = wild::homeOrbit(0,0,4,true,1, valley);
            check(valley(std::sin(v.yaw)*v.distance*std::cos(v.pitch),0)==3.f, "home in canyon");
        }
        river.resize(390, 844);
        check(river.camera.distance == 35.f * 1.55f, "portrait canyon orbit");
        initial.buildings = 1;
        river.open(canyon, initial, p);
        check(river.camera.x == 10 && river.camera.z == -5, "existing settlement origin");
    }
    focused.focusCenter(14, 3);
    check(focused.camera.x == 10 && focused.camera.z == -5, "focus transition starts at existing camera");
    for (int i = 0; i < 8; i++)
        focused.update(.1f);
    check(std::abs(focused.camera.x - 14) < 1e-5 && std::abs(focused.camera.z - 3) < 1e-5,
          "focus transition reaches center");
    focused.recenter();
    check(focused.camera.x == 14 && focused.camera.z == 3, "recenter uses new home");
    focused.focusCenter(16, 6);
    key(focused, SDLK_LEFT);
    focused.update(.1f);
    key(focused, SDLK_LEFT, false);
    float heldX = focused.camera.x, heldZ = focused.camera.z;
    for (int i = 0; i < 8; i++)
        focused.update(.1f);
    check(focused.camera.x == heldX && focused.camera.z == heldZ, "pan interrupts automatic focus");
    Preferences reduced = p;
    reduced.reduced = true;
    focused.open(village, g, reduced);
    focused.focusCenter(14, 3);
    check(focused.camera.x == 14 && focused.camera.z == 3, "reduced motion focuses immediately");
    {
        for (auto size : {std::pair{1920,1080}, {390,844}}) {
            wild::render::EventFrame alert;
            WorldCamera view{83,.18f,-11.1f,.5f,.72f,size.first>size.second ? 25.f : 38.75f};
            LiveHud live;
            live.raid=true;
            live.raidWave=0;
            live.beasts={{"next",83,0,1.275f,1,true}};
            auto notify=[&](bool blocked=false) {
                return alert.notify(live,view,size.first,size.second,blocked);
            };
            check(!notify(),"loaded raid stays still");
            ++live.raidWave;
            check(notify() && !notify(),"second flank once per wave");
            live.beasts.push_back({"visible",83,0,-11.1f,1,true});
            ++live.raidWave;
            check(!notify(),"visible threat preserves camera");
            live.beasts.pop_back();
            check(!notify(),"removing target does not rearm");
            ++live.raidWave;
            check(!notify(true) && !notify(),"no delayed takeover");
            alert.interrupt();
            ++live.raidWave;
            check(!notify(),"manual orbit precedes next wave");
        }
        WorldControls raid;
        raid.open(village,g,p);
        raid.live.active = true;
        raid.camera.distance = 4;
        raid.camera.pitch = .12f;
        raid.update(.05f);
        raid.live.raid = true;
        raid.update(.05f);
        raid.live.beasts = {{"far",-20,2,4,1,false},{"lead",4,2,2,1,true},{"near",7,2,2,1,true}};
        raid.update(.05f);
        check(raid.camera.x>4 && raid.camera.x<10, "new raid interpolates once targets exist");
        for (int i=0;i<8;i++) raid.update(.1f);
        check(raid.camera.x==4 && raid.camera.z==2 && raid.camera.distance>4, "raid follows eligible lead");
        for (auto size : {std::pair{1280,720}, {390,844}, {740,360}}) {
            wild::render::EventFrame alert;
            WorldCamera close{0,.18f,0,1.1f,.12f,4};
            alert.alert(close,*raid.threat(),raid.live.beasts,size.first,size.second);
            alert.advance(close,0,true);
            for (float dx : {-2.f,2.f,5.f})
                for (float y : {0.f,2.8f}) {
                    auto point=wild::render::projectGuide(4+dx,y,2,close,size.first,size.second);
                    check(point && point->x>.1f*size.first && point->x<.9f*size.first &&
                          point->y>.1f*size.second && point->y<.9f*size.second,"pack fits alert margins");
                }
        }
        raid.live.beasts[1].x=0;
        raid.update(.1f);
        check(raid.camera.x==4, "raid snapshots once without tracking");
        raid.recenter();
        check(raid.camera.x==10 && raid.camera.z==-5, "raid preserves village");
        raid.focusRaid();
        raid.update(.1f);
        SDL_Event wheel{};
        wheel.type=SDL_EVENT_MOUSE_WHEEL;
        wheel.wheel.y=1;
        raid.event(wheel);
        auto held=raid.camera;
        for (int i=0;i<8;i++) raid.update(.1f);
        check(raid.camera.distance==held.distance && raid.camera.x==held.x,"wheel takes over alert");
        raid.live.raid=false;
        raid.update(.1f);
        raid.live.raid=true;
        raid.update(.1f);
        check(raid.camera.x==held.x,"manual camera precedes raid");
        raid.open(village,g,reduced);
        {
            WorldControls split;
            split.open(village,g,reduced);
            split.resize(390,844);
            split.live.active=split.live.raid=true;
            split.camera={0,2,0,.5f,.72f,38.75f};
            for (auto pos : {std::pair{20.1511f,7.8489f},{20.1511f,-7.8489f},
                             {25.8345f,10.8867f},{25.8345f,-10.8867f},{29.088f,11.0466f}})
                split.live.beasts.push_back({"",pos.first,village.heightAt(pos.first,pos.second),
                                             pos.second,1.1f,true});
            auto &pack=split.live.beasts;
            auto tap=[&] {
                for (auto r : split.testControls()) if (r[0]==22) {
                    SDL_Event e{};
                    e.type=SDL_EVENT_FINGER_DOWN;
                    e.tfinger.fingerID=97;
                    e.tfinger.x=(r[1]+r[3]/2)/390;
                    e.tfinger.y=(r[2]+r[4]/2)/844;
                    split.event(e);
                    for (int j=0;j<3;j++) split.update(.04f);
                    e.type=SDL_EVENT_FINGER_UP;
                    split.event(e);
                    return;
                }
                check(false,"raid button available");
            };
            tap();
            check(split.camera.x==pack.front().x,"first request keeps the original threat");
            tap();
            check(split.camera.x!=pack.front().x,"repeat shows the split pack");
            const auto bar=wild::HudActions(390,844,false);
            const auto top=bar.rect(17), bottom=bar.rect(21);
            for (const auto &b : pack) {
                auto p=wild::render::projectGuide(b.x,b.y+1.1f,b.z,split.camera,390,844);
                check(p && p->x>46.8f && p->x<343.2f && p->y>126.6f && p->y<717.4f,
                      "all eligible threats in the overview");
                check(p && (p->x<top.x-15 || p->y<top.y-15 || p->y>bottom.y+bottom.h+15),
                      "touch overview clears the action column");
            }
            split.focusRaid();
            split.event(wheel);
            tap();
            check(split.camera.x==pack.front().x,"wheel cancels overview");
            pack.push_back({"far",-80,2,-80,1,true});
            tap();
            check(split.camera.x==pack.front().x,"unreachable overview preserves lead");
        }
        raid.live.beasts={{"lead",2,2,3,1,true}};
        raid.focusRaid();
        check(raid.camera.x==2 && raid.camera.z==3,"reduced motion alert");
        raid.camera.distance=4;
        const auto beforeHouse = raid.camera;
        raid.focusVillage(5,-4);
        check(raid.camera.x==beforeHouse.x && raid.camera.z==beforeHouse.z &&
              raid.camera.distance==beforeHouse.distance, "center registration keeps the camera");
        raid.recenter();
        check(raid.camera.x==5 && raid.camera.z==-4,"new center becomes home");
    }
    g.biome = 4;
    std::printf("world controls: %d failures\n", failures);
    return failures ? 1 : 0;
}
