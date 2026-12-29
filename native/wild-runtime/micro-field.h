#pragma once
#include "micro-interaction.h"
#include "world-camera.h"
#include "world-frame.h"
#include <utility>
#include <json.hpp>
#include <optional>
#include <vector>

namespace wild::hud::micro {

// Local observations, not part of a save. Only send the set of visible
// anchors when it changes. Projection uses one matrix for the whole field.
class Field {
    using Json=nlohmann::json;
    Interaction gesture;
    Afterglow tail;
    bool reduced=false;
    unsigned learned=0;
    std::string ticket,type,target;
    std::vector<std::string> visible,scratch;
    bool enabled=false, moving=false, blocked=false, located=false;
    bool touching=false,contactSent=false;
    int speed=0;
    float x=0,y=0;
    WorldCamera last{};
    int lastWidth=0,lastHeight=0;
    bool previous=false;
    std::optional<Json> pending;
  public:
#ifdef WILD_HUD_TEST
    bool testReducedMotion() const { return reduced; }
#endif
    void read(const Json &d) {
        if (!d.value("fieldGestures",false)) {
            if (enabled) *this=Field{};
            return;
        }
        enabled=true;
        if (!d.contains("microevent")) {
            if (!ticket.empty()) {
                gesture.clear();
                ticket.clear();
                located=false;
            }
            return;
        }
        const auto &m=d.at("microevent");
        const auto &id=m.at("id").get_ref<const std::string &>();
        if (id!=ticket) {
            tail.count=0;
            touching=contactSent=false;
            ticket=id;
            type=m.at("type");
            target=m.at("targetId");
            located=false;
            gesture.bind(ticket,type);
        }
    }
    template<class Targets> void frame(const Targets &plants,const Targets &walls,const WorldCamera &cam,
                                     int width,int height,int rate,bool suspended,float dt,bool reducedMotion=false) {
        if (!enabled) return;
        const bool changed=previous && (width!=lastWidth || height!=lastHeight ||
            cam.x!=last.x || cam.y!=last.y || cam.z!=last.z || cam.distance!=last.distance ||
            cam.pitch!=last.pitch || cam.yaw!=last.yaw);
        last=cam;
        lastWidth=width; lastHeight=height;
        previous=true;
        scratch.clear();
        reduced=reducedMotion;
        bool tailVisible=false;
        located=false;
        if (!suspended && !changed && (!plants.empty() || !walls.empty())) {
            WorldScene scene{};
            float vp[16];
            if (worldView(cam.x,cam.y,cam.z,cam.yaw,cam.pitch,cam.distance,width,height,scene,vp)) {
                for (auto *rows:{&plants,&walls}) for (const auto &row:*rows) {
                    if (!row.eligible) continue;
                    float u,v;
                    if (!worldNdc(vp,row.x,row.y+.85f,row.z,u,v)) continue;
                    const float px=(.5f+.5f*u)*width,py=(.5f-.5f*v)*height;
                    if (!(px>=90 && px<width-160 && py>=150 && py<height-100)) continue;
                    if (tail.count && row.id==target) tailVisible=true;
                    const bool current=!ticket.empty() && row.id==target;
                    if (scratch.size()<256) scratch.push_back(row.id);
                    else if (current) scratch.back()=row.id;
                    if (current) {x=px; y=py; located=true;}
                }
            }
        }
        tail.step(dt,tailVisible);
        if (!located) gesture.release();
        else gesture.update(dt,reducedMotion);
        auto completion=located ? gesture.takeCompletion() : std::string{};
        if (!completion.empty()) {
            gesture.snapshot(tail);
            learned|=gesture.modeBit();
        }
        // A hit is observed only while the same target remains visible.
        // Taps may release before the next projection, holds may be retried.
        const bool contact=std::exchange(touching,false) && located;
        if (!contact && completion.empty() && scratch==visible && rate==speed && moving==changed && blocked==suspended) return;
        if (!speed && scratch.empty() && ticket.empty()) return;
        speed=rate; moving=changed; blocked=suspended;
        visible.swap(scratch);
        if (completion.empty() && located && pending && pending->value("completed","")==ticket)
            completion=ticket;
        const bool keepContact=located && pending && pending->value("contact","")==ticket;
        pending=Json{{"speed",rate},{"moving",moving},{"blocked",blocked},{"visible",visible}};
        if (contact || keepContact) {
            (*pending)["contact"]=ticket;
            contactSent=true;
        }
        if (!completion.empty()) (*pending)["completed"]=std::move(completion);
    }
    std::optional<Json> observation() {
        return std::exchange(pending,std::nullopt);
    }
    bool hit(float u,float v) const { return located && gesture.hit(u-x,v-y); }
    bool begin(float u,float v) {
        if (!located || !gesture.begin(u-x,v-y)) return false;
        if (!contactSent) touching=true;
        return true;
    }
    void move(float u,float v) { gesture.move(u-x,v-y); }
    bool held() const { return gesture.held(); }
    void release() { gesture.release(); }
    template<class Renderer> void draw(Renderer &ui) const {
        // The authority normally removes the ticket before the visual
        // fade is over. Never keep its hit target or submit a second reward.
        const auto emit=[&](Cue cue,float dx,float dy,float size,float alpha) {
            ui.sprite(cue.glow ? "seed-light" : "micro"+std::to_string(cue.cell),
                      x+dx-size*.5f,y+dy-size*.5f,size,size,0xffffff00u|unsigned(alpha*255));
        };
        tail.draw(reduced,emit);
        if (!located) return;
        const float hint=gesture.hint(learned,reduced);
        // Backlight the whole cluster first so overlapping glows cannot cover the grain.
        if (type=="seeds") gesture.draw([&](int,float dx,float dy,float size,float alpha){
            size*=hint;
            const auto radius=size*.85f;
            ui.sprite("seed-light",x+dx-radius,y+dy-radius,2*radius,2*radius,
                      0xffffff00u|unsigned(alpha*255));
        });
        gesture.draw([&](int cell,float dx,float dy,float size,float alpha){
            if (!gesture.isGatherTarget(cell)) size*=hint;
            ui.sprite("micro"+std::to_string(cell),x+dx-size*.5f,y+dy-size*.5f,size,size,
                      0xffffff00u|unsigned(alpha*255));
        });
        gesture.drawFeedback(reduced,emit);
        if (gesture.held()) {
            ui.sprite("white",x-40,y+64,80,5,0x231408d0);
            ui.sprite("white",x-40,y+64,80*gesture.progress(),5,0xffdd85ff);
        }
    }
};
} // namespace wild::hud::micro
