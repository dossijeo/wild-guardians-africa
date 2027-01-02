#pragma once
#include "micro-response.h"
#include "micro-card.h"
#include "world-camera.h"
#include "world-frame.h"
#include <utility>
#include <json.hpp>
#include <optional>
#include <vector>
#include <type_traits>

namespace wild::hud::micro {

// One presentation per live HUD. Only the authority may finish a ticket,
// change resources, advance its deadline or decide on a retry suggestion.
class Field {
    using Json=nlohmann::json;
    Interaction gesture;
    Card card;
    CardPhase phase=CardPhase::Interrupted;
    bool reduced=false,english=false,hold=false,dirty=false,extra=false;
    bool contactSent=false,touching=false,keyboard=false,wasPaused=false;
    std::string ticket,type,target,effect,frequency="adaptive";
    std::vector<std::string> visible,scratch;
    bool enabled=false,moving=false,blocked=false,located=false,anchored=false,published=false;
    int speed=0,amount=0,value=-1;
    float x=0,y=0,wx=0,wy=0,wz=0,age=0,remaining=0,duration=0;
    WorldCamera last{};
    int lastWidth=0,lastHeight=0;
    bool previous=false;
    std::optional<Json> pending;
    // Duplicate confirmed replies must not restart a message or the selection prompt.
    std::array<std::string,8> recent{};
    unsigned head=0;
    bool seen(const std::string &key) const {
        return std::find(recent.begin(),recent.end(),key)!=recent.end();
    }
    bool live()const{return phase==CardPhase::Offer||phase==CardPhase::Pending;}
    void change(CardPhase next) {
        if(phase==next)return;
        age=0;phase=next;card.phase(next);
    }
    void discardInput(){
        cancelPointer();touching=contactSent=false;
        if(pending){pending->erase("completed");pending->erase("contact");}
    }
    void clearEvent(){
        discardInput();gesture.clear();card.reset();
        ticket.clear();type.clear();target.clear();effect.clear();
        age=0;anchored=located=published=false;
        phase=CardPhase::Interrupted;card.phase(phase);
    }
    bool open(const Json &m,const std::string &key) {
        if(key.empty() || seen(key) || !m.contains("targetId") || !m.contains("type"))return false;
        clearEvent();
        type=m.at("type");
        if(!gesture.bind(key,type,hold))return false;
        target=m.at("targetId");ticket=key;published=true;
        effect=m.value("effect",std::string(gesture.style()->effect));
        amount=m.value("amount",effect=="G"?5:1);
        value=-1;
        if(target.empty() || effect!=gesture.style()->effect) {clearEvent();return false;}
        remaining=float(m.value("remainingMicros",0.)*1.e-6);
        duration=float(m.value("durationMicros",double(remaining)*1.e6)*1.e-6);
        change(CardPhase::Offer);
        return true;
    }
    static CardPhase resolution(const Json &m) {
        const auto result=m.value("result","");
        if(result=="success")return CardPhase::Success;
        if(result=="expired")return m.value("attempted",false)?CardPhase::Expired:CardPhase::Silent;
        const auto reason=m.value("reason","");
        if(reason=="served")return CardPhase::Farmer;
        if(reason=="full")return CardPhase::Full;
        if(reason=="mature")return CardPhase::Mature;
        if(reason=="water")return CardPhase::Water;
        if(reason=="short")return CardPhase::Short;
        if(reason=="target")return CardPhase::Missing;
        if(reason=="limit")return CardPhase::Limit;
        return CardPhase::Interrupted;
    }
    void receive(const Json &m){
        if(!m.is_object() || !m.contains("ticket"))return;
        const auto &key=m.at("ticket").get_ref<const std::string &>();
        if(seen(key) || (!ticket.empty() && key!=ticket))return;
        if(ticket.empty() && !open(m,key))return;
        if(m.value("targetId",target)!=target || m.value("type",type)!=type ||
           m.value("effect",effect)!=effect)return;
        recent[head++%recent.size()]=key;
        discardInput();
        const auto next=resolution(m);
        if(next==CardPhase::Interrupted){clearEvent();return;}
        if(next!=CardPhase::Silent) amount=m.value("amount",0);
        if(next==CardPhase::Success && amount!=(effect=="G"?5:1)){clearEvent();return;}
        value=m.value("value",-1);
        change(next);
        if(m.value("suggestHold",false) && !hold)card.suggest(english,float(lastWidth),float(lastHeight));
    }
  public:
#ifdef WILD_HUD_TEST
    bool testReducedMotion() const { return reduced; }
    CardPhase testPhase() const { return phase; }
    float testProgress() const {return gesture.progress();}
    int testDone() const {return gesture.done();}
    bool testLocated()const{return located;}
    bool testPrompt()const{return card.promptVisible();}
#endif
    void settings(std::string_view mode,bool accessible,bool en) {
        english=en;
        if(mode!="low"&&mode!="high"&&mode!="off")mode="adaptive";
        if(frequency!=mode){
            frequency=mode;dirty=true;
            if(frequency=="off"){if(!ticket.empty())clearEvent();pending.reset();}
        }
        if(accessible!=hold && phase==CardPhase::Offer){
            discardInput();
            gesture.bind(ticket,type,accessible);
        }
        hold=accessible;
    }
    void read(const Json &d,bool additional=false) {
        extra=additional;
        if(!d.value("fieldGestures",false)){
            if(enabled){
                clearEvent();pending.reset();visible.clear();scratch.clear();
                previous=enabled=false;speed=0;dirty=true;
                for(auto &old:recent)old.clear();
            }
            return;
        }
        enabled=true;
        if(frequency=="off")return;
        if(const auto r=d.find("microReceipt");r!=d.end())receive(*r);
        if(const auto m=d.find("microevent");m!=d.end()&&m->is_object()){
            const auto &key=m->at("id").get_ref<const std::string &>();
            if(key!=ticket){open(*m,key);return;}
            if(live()){
                published=true;
                remaining=float(m->value("remainingMicros",0.)*1.e-6);
            }
        } else if(live()) {
            // Pausing hides the published ticket. Drop input immediately but
            // keep partial progress until the same ID returns or a receipt wins.
            published=located=false;
            cancelPointer();
        }
    }
    template<class Targets,class Occluded=std::nullptr_t>
    void frame(const Targets &plants,const Targets &walls,const WorldCamera &cam,
               int width,int height,int rate,bool suspended,float dt,bool reducedMotion=false,
               bool paused=false,Occluded occluded=nullptr){
        if(!enabled)return;
        if(!(dt>=0 && std::isfinite(dt)))dt=0;
        const bool changed=previous&&(width!=lastWidth || height!=lastHeight ||
            cam.x!=last.x || cam.y!=last.y || cam.z!=last.z || cam.distance!=last.distance ||
            cam.pitch!=last.pitch || cam.yaw!=last.yaw);
        last=cam;lastWidth=width;lastHeight=height;previous=true;
        card.resize(float(width),float(height));
        scratch.clear();reduced=reducedMotion;located=false;
        const bool active=!paused && !suspended && !changed && frequency!="off";
        const bool tracking=live() && !paused && !suspended && frequency!="off";
        if((active||tracking) && (!plants.empty() || !walls.empty() || anchored)){
            WorldScene scene{};
            float vp[16];
            if(worldView(cam.x,cam.y,cam.z,cam.yaw,cam.pitch,cam.distance,width,height,scene,vp)){
                auto project=[&](float ax,float ay,float az,bool current) {
                    float u,v;
                    if(!worldNdc(vp,ax,ay,az,u,v))return false;
                    float px=(.5f+.5f*u)*width,py=(.5f-.5f*v)*height;
                    if(!Card::locate(px,py,float(width),float(height)))return false;
                    if constexpr(!std::is_same_v<Occluded,std::nullptr_t>)
                        if(occluded(ax,ay,az))return false;
                    if(current){
                        x=px;y=py;wx=ax;wy=ay;wz=az;
                        anchored=located=true;
                    }
                    return true;
                };
                bool present=false;
                for(const auto *rows:{&plants,&walls})for(const auto &row:*rows){
                    const bool current=!ticket.empty()&&row.id==target;
                    if(current)present=true;
                    if(!current && (!active || !row.eligible || scratch.size()>=256))continue;
                    if(!project(row.x,row.y+.85f,row.z,current&&(!live()||published)))continue;
                    if(!row.eligible && !(current&&live()))continue;
                    if(scratch.size()<256)scratch.push_back(row.id);
                    else if(current)scratch.back()=row.id;
                }
                // A serving worker, a harvest or removal may already have
                // consumed the anchor. Retain its world position for the notice.
                if(!present && anchored && project(wx,wy,wz,!live()||published) && live()) {
                    if(scratch.size()<256)scratch.push_back(target);
                    else scratch.back()=target;
                }
            }
        }
        if(!located || !live() || changed) {
            gesture.cancel();keyboard=touching=false;
            if(!active)card.promptCancel();
        }
        if(phase==CardPhase::Offer && located && active)gesture.update(dt,reduced);
        auto completion=phase==CardPhase::Offer&&located ? gesture.takeCompletion():std::string{};
        if(!completion.empty()){change(CardPhase::Pending);keyboard=false;}
        const bool contact=std::exchange(touching,false)&&located;
        if(!ticket.empty()){
            const float step=paused?0.f:dt;
            // Hide notices behind a modal and do not resurrect their touches.
            if(!paused && suspended && !live())clearEvent();
            else {
                if(!paused && (located||!live()))age+=step;
                card.frame(step,active && (located||!live()),reduced,contact,gesture.held(),gesture.progress());
                if(!live()&&age>=2 && !card.promptVisible() && active)clearEvent();
            }
        }
        // Keep the exact visible observation that finished the gesture until
        // the owner takes it, even if a camera frame intervenes.
        if(pending && pending->contains("completed")){dirty=true;return;}
        if(!dirty&&!contact&&completion.empty()&&scratch==visible&&rate==speed&&
           moving==changed&&blocked==suspended&&paused==wasPaused)return;
        if(!dirty&&!speed&&scratch.empty()&&ticket.empty()&&!paused)return;
        speed=rate;moving=changed;blocked=suspended;wasPaused=paused;dirty=false;
        visible.swap(scratch);
        const bool prior=located&&pending&&!ticket.empty()&&pending->value("contact","")==ticket;
        pending=Json{{"speed",rate},{"moving",moving},{"blocked",blocked},{"visible",visible},
                     {"frequency",frequency},{"paused",paused}};
        if(contact||prior){(*pending)["contact"]=ticket;contactSent=true;}
        if(!completion.empty())(*pending)["completed"]=std::move(completion);
    }
    std::optional<Json> observation(){return std::exchange(pending,std::nullopt);}
    bool holdMode()const{return hold;}
    bool selectable()const{return !moving&&located&&phase==CardPhase::Offer;}
    bool offering(const std::string &id) const { return selectable() && ticket == id; }
    bool hit(float u,float v)const{return card.promptHit(u,v)||(selectable()&&gesture.hit(u-x,v-y));}
    bool begin(float u,float v){
        if(card.promptBegin(u,v))return true;
        if(!selectable() || !gesture.begin(u-x,v-y))return false;
        if(!contactSent)touching=true;
        return true;
    }
    void move(float u,float v){
        if(card.promptHeld())card.promptMove(u,v);
        else if(!keyboard)gesture.move(u-x,v-y);
    }
    bool held()const{return card.promptHeld()||gesture.held();}
    void release(){
        if(card.promptHeld())card.promptRelease();
        else gesture.release();
        keyboard=false;
    }
    void cancelPointer(){
        touching=keyboard=false;card.promptCancel();gesture.cancel();
    }
    bool confirm(bool down){
        if(!down){if(!keyboard)return false;release();return true;}
        if(keyboard)return true;
        if(!hold || !selectable())return false;
        const auto p=gesture.piece();
        keyboard=begin(x+p.x,y+p.y);return keyboard;
    }
    bool takeHoldChoice(){return card.takeHoldChoice();}
    template<class Renderer>void draw(Renderer &ui)const{
        if(!enabled||frequency=="off")return;
        if(located&&!card.finished()){
            const Response<Renderer> signal{ui,x,y,reduced};
            if(phase==CardPhase::Offer || phase==CardPhase::Silent)
                signal.offer(gesture,phase==CardPhase::Silent?std::max(0.f,1.f-age/.35f):std::min(1.f,.25f+age/.18f),hold);
            else if(phase==CardPhase::Pending)signal.glow(0,0,66,.85f);
            else if(phase==CardPhase::Success)signal.success(gesture,age);
            const auto p=gesture.piece(),end=gesture.goal();
            CardView v{};
            v.type=type;v.x=x;v.y=y;v.width=float(lastWidth);v.height=float(lastHeight);
            v.english=english;v.reduced=reduced;v.hold=hold;v.extra=extra;
            v.progress=gesture.progress();v.done=gesture.done();v.total=gesture.total();
            v.remaining=remaining;v.duration=duration;v.amount=amount;v.phase=phase;
            v.pieceX=p.x;v.pieceY=p.y;v.goalX=end.x;v.goalY=end.y;
            v.value=value;v.effect=effect;
            card.draw(ui,v);
        }
        card.drawPrompt(ui);
    }
};
} // namespace wild::hud::micro
