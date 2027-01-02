#pragma once
#include "../actor-interpolation.h"
#include "actor-view.h"

namespace wild::webgpu {
// Worker publications can be several display refreshes apart, especially
// at 1x. Sample just the interval between confirmed poses. A view change
// never requests extra worker advances or predicts an unconfirmed action.
class ActorInbetweens {
    std::vector<WorldActor> target_;
    float span_=0, period_=0, shown_=0;
    std::uint64_t last_=0;
public:
    bool active() const { return !target_.empty(); }
    void begin(const ActorView &view,double gap,int speed,bool playing) {
        const float remaining=active()?span_*(1-shown_):0;
        target_.clear();
        if(!playing || gap<=0 || gap>.15 || speed<=0 || speed>=5 || view.next.empty() ||
           view.actors.empty() || !view.exits.empty())return;
        // An external owner supplies its own time and palette. Never blend
        // physical frames a second time or separate a carried hit from its pose.
        for(const auto &a:view.actors)if(a.motionId || !a.bones.empty() || a.water.physical)return;
        period_=float(gap*1000/speed);
        if(period_<20)return;
        span_=acting::VillageScene::poseSpan({gap,remaining,true},speed);
        target_=view.actors;
        shown_=0;
    }
    template<class Surface>
    bool present(ActorView &view,const Surface &surface,std::uint64_t now) {
        const float dt=now>=last_?float(now-last_):period_;
        last_=now;
        if(!active())return false;
        shown_=std::min(1.f,shown_+(shown_==0?std::min(dt,16.f):dt)/period_);
        if(shown_==1) {
            view.actors.swap(target_);
            target_.clear();
        } else {
            view.actors=target_;
            render::interpolateActors(view.actors,view.next,surface,shown_,span_,true);
        }
        return true;
    }
};
} // namespace wild::webgpu
