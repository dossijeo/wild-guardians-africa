#pragma once
#include "worker-hoe-phase.h"
#include "acting-beat.h"
#include "world-frame.h"
#include <string_view>

namespace wild::acting {
inline bool worker(const WorldActor &p) noexcept {
    return p.faceTraits && p.recoveryExit==0 && p.bones.empty() && !p.motionId && !p.sampleId &&
           p.clip!="fall" && p.clip!="getup";
}
// Only locomotion and passive loops have continuous phase across a wrap.
// Never bridge work events, clip changes, or a new pose owner.
inline float wrapWorkerTime(const WorldActor &prev, const WorldActor &next,
                            float span, float blend) noexcept {
    if (!(span > 0 && span <= .25f) || !worker(next) || !worker(prev) ||
        prev.faceTraits != next.faceTraits || prev.model != next.model || prev.clip != next.clip)
        return next.time;
    const bool walking = next.clip == "walk" || next.clip == "carry";
    const float duration = walking ? 2.875f : next.clip == "run" ? 2.f/3.f :
                           next.clip == "idle" ? 3.8f : next.clip == "alert" ? 97.f/24.f : 0.f;
    // Walking and carrying advance by distance at up to 1.5 cycles of
    // animation time per simulation second. Reject backwards seeks.
    const float step = duration - prev.time + next.time;
    if (!(next.time >= 0 && prev.time > next.time && prev.time <= duration &&
          step <= (walking ? 1.5f : 1.f)*span + .0001f))
        return next.time;
    const float t = prev.time + blend*step;
    return t < duration ? t : t-duration;
}

using Step = WorldActor::Step;
inline Step workerStep(std::string_view clip) noexcept {
    if (clip == "walk") return Step::walk;
    if (clip == "run") return Step::run;
    if (clip == "idle") return Step::rest;
    if (clip == "alert") return Step::watch;
    if (clip == "carry") return Step::box;
    return Step::none;
}
inline bool travelling(Step k) noexcept { return k == Step::walk || k == Step::run; }
inline float stepDuration(Step from, Step to) noexcept {
    if (to == Step::harvest) return .24f;
    if (from == Step::water) return .32f;
    if (from == Step::harvest) return .19f;
    if (from == Step::box) return .30f;
    if (from == Step::watch || to == Step::watch) return .21f;
    if (travelling(from) && travelling(to)) return .21f;
    return to == Step::run ? .14f : .17f;
}
// Resume the same roll even if the worker rested for one publication.
inline float resumedPour(float age) noexcept {
    constexpr float first=.012f, span=.32f-.035f-first;
    if (age<=first) return age;
    const float u=std::min(.80f,(age-first)/span);
    return first+span*u*(.52f/.80f);
}
// Resume the same grip and hand descent after even a single idle publication.
inline float releaseAge(float t) noexcept {
    const float r=t/.34f;
    const float u=t<.34f ?  .30f*r*r*(3-2*r) : .30f+.33f*((t-.34f)/.52f);
    return .012f + (.30f-.035f-.012f)*u;
}
// Use the last displayed actor, including an unfinished publication.
// The target clock is only an anchor. The last segment rejoins live phase.
inline void projectStep(WorldActor &a, const WorldActor &p, float span) noexcept {
    const auto to = workerStep(a.clip);
    auto from = workerStep(p.clip);
    // Ordinary crop work and accelerated pickup share the same first pose.
    // Accept only a fresh start after an established walk.
    if (a.clip == "harvest") {
        if (p.clip == a.clip && p.step.from == Step::walk && a.time >= p.time &&
            p.step.age < stepDuration(Step::walk, Step::harvest)) {
            a.step = p.step;
            a.step.age += span;
        } else if (from == Step::walk && span > 0 && span <= .125f && a.time >= 0 && a.time <= .28f &&
                   (p.step.from == Step::none || p.step.age >= stepDuration(p.step.from, from))) {
            a.step = {from, p.time, .1f, span, 0};
        }
        return;
    }
    // The publication has no completion flag. Stay within one update of the
    // final pose and skip accelerated crate pickups. Work still owns contacts.
    if ((to == Step::walk || to == Step::rest) && !p.load.pickup && span>0 && span<=.125f) {
        const float window = 1.5f * span + .04f;
        if (p.clip=="water" && p.time>=3.4f-window && p.time<=3.4f) from=Step::water;
        if (p.clip=="harvest" && p.time>=3.6f-window && p.time<=3.6f) from=Step::harvest;
    }
    if (to == Step::none || to == Step::box || from == Step::none ||
        (from == Step::box && !travelling(to)))
        return;
    if (from == to) {
        if (p.step.from == Step::none || p.step.age >= stepDuration(p.step.from,to)) return;
        a.step = p.step;
        a.step.age += span;
        return;
    }
    if (span <= 0 || span > .125f || (from == Step::box && p.load.rise < 1)) return;
    const float rate = to == Step::walk ? 1.5f : 1.f;
    if (from==Step::rest && to==Step::walk && p.step.from==Step::water &&
        p.step.age < .012f+.80f*(.32f-.035f-.012f)) {
        const float age=span+resumedPour(p.step.age);
        a.step={Step::water,p.step.phase,a.time+rate*(stepDuration(Step::water,to)-.035f-age),age,0};
        return;
    }
    const bool dropping = from==Step::rest && travelling(to) && p.load.release>0 && p.load.release<.86f;
    const auto source = dropping ? Step::box : from;
    const float age = span + (dropping ? releaseAge(p.load.release) : 0.f);
    a.step = {source, dropping ? p.load.lastPhase : p.time,
              a.time + rate*(stepDuration(source,to) - .035f - age), age, p.load.planted};
}
inline void interpolateStep(const WorldActor &p, WorldActor &a, float tail) noexcept {
    if (a.step.from == Step::none) return;
    const float start = p.clip == a.clip ? p.step.age :
        a.step.from==Step::water && p.clip=="idle" && p.step.from==Step::water ? resumedPour(p.step.age) :
        a.step.from==Step::box && p.clip=="idle" ? releaseAge(p.load.release) : 0.f;
    a.step.age += (start - a.step.age)*tail;
    if (p.clip != a.clip) {
        a.blink += (p.blink-a.blink)*tail;
        a.gazeX += (p.gazeX-a.gazeX)*tail;
        a.gazeY += (p.gazeY-a.gazeY)*tail;
        a.smile += (p.smile-a.smile)*tail;
        a.mouth += (p.mouth-a.mouth)*tail;
    }
}

// Harvest and pickup share a clip name. Only the latter advances all 3.6 s
// in one work second. Require continuous early samples at the published rate.
// A late join or ambiguous interval leaves the normal Harvest untouched.
inline void projectWorkerTransition(WorldActor &a,const std::vector<WorldActor>& before,float span) noexcept {
    if(!worker(a) || (a.clip!="harvest" && workerStep(a.clip)==Step::none))return;
    auto it=std::find_if(before.begin(),before.end(),[&](const auto& p){return p.id==a.id;});
    if(it==before.end()||!worker(*it)||it->model!=a.model||it->faceTraits!=a.faceTraits)return;
    const auto &p=*it;
    float dx=p.x-a.x,dz=p.z-a.z;
    if(dx*dx+dz*dz>1.f)return;
    projectStep(a,p,span);
    if(span==0){
        if(p.clip==a.clip&&p.time==a.time&&dx==0&&dz==0)a.load=p.load;
        return;
    }
    if(a.clip=="harvest" && p.clip=="harvest"){
        const float delta=a.time-p.time;
        const float rate=a.model=="youngMale"||a.model=="youngFemale"?5.4f:3.6f;
        a.load.pickup=delta>=0 && (p.load.pickup ||
            (p.time<=.4f && span>.001f && std::abs(delta-rate*span)<.025f*span+.0001f));
    }else if(a.clip=="carry"){
        const bool pickup=p.clip=="harvest"&&p.load.pickup&&p.time>2.2f;
        if(!pickup&&p.clip!="carry")return;
        const bool still=dx*dx+dz*dz<1e-8f && (pickup||p.time==a.time);
        a.load.carry=true;
        float start=pickup?1.f:p.load.planted;
        a.load.planted=std::clamp(start+(still?span/.20f:-span/.17f),0.f,1.f);
        a.load.rise=std::min(1.f,(pickup?0.f:p.load.rise)+span/.18f);
    }else if(a.clip=="idle"){
        if(p.clip=="carry"){
            a.load.release=std::min(1.f,span/.35f);
            a.load.lastPhase=p.time;
            a.load.planted=p.load.planted;
        }else if(p.clip=="idle" && p.load.release>0 && p.load.release<1){
            a.load=p.load;
            a.load.release=std::min(1.f,p.load.release+span/.35f);
        }
    }
}
inline void interpolateLoad(const WorldActor &p,WorldActor &a,float tail) noexcept {
    if(a.model!=p.model||a.faceTraits!=p.faceTraits)return;
    if(a.load.carry&&(a.load.planted>0||p.load.planted>0||a.load.rise<1)){
        const bool picking=p.clip=="harvest"&&p.load.pickup;
        a.load.planted+=((picking?1.f:p.load.planted)-a.load.planted)*tail;
        a.load.rise+=((picking?0.f:p.load.rise)-a.load.rise)*tail;
    }else if(a.clip=="idle"&&a.load.release>0){
        const float start=p.clip=="idle"?p.load.release:0.f;
        a.load.release=std::max(.000001f,a.load.release+(start-a.load.release)*tail);
    }
}

enum class Notice { arrival, repair, blessing };

// Let a small welcome soften fatigue without erasing serious concern.
// A silent cue always returns the original expression, even below zero.
inline float greetingSmile(float mood,float cue) noexcept {
    if (mood>=0) return std::max(mood,cue);
    return mood+cue*std::max(0.f,1.f+1.6f*mood);
}

// Keep the existing neighbour selection and look-at target. Arrival is a
// welcome; a finished repair gets a short appraisal; a blessing opens the face.
inline void acknowledge(WorldActor &p, Notice kind,float age) noexcept {
    if (!worker(p) || p.clip!="idle") return;
    const float t=age-.055f*(1-p.energy());
    if (kind==Notice::arrival) {
        const float hello=beat(t,.16f,.34f,.48f,.84f)*(.52f+.48f*p.sociability());
        p.smile=greetingSmile(p.smile,.71f*hello);
        p.mouth=std::max(p.mouth,.19f*beat(t,.23f,.37f,.41f,.59f)*hello);
        p.torsoTilt+=.022f*beat(t,.29f,.47f,.52f,.94f);
        p.lift+=.06f*hello-.046f*beat(t,.46f,.61f,.64f,.89f);
    } else if (kind==Notice::repair) {
        const float inspect=beat(t,.12f,.35f,.48f,.68f);
        p.gazeY-=.36f*beat(t,.045f,.21f,.4f,.60f);
        p.torsoTilt-=.025f*beat(t,.24f,.45f,.53f,.82f);
        p.lift-=.084f*inspect;
        p.smile=greetingSmile(p.smile,.33f*beat(t,.48f,.69f,.75f,.98f));
    } else {
        const float wonder=beat(t,.1f,.32f,.48f,.72f)*(.43f+.57f*p.curiosity());
        p.gazeY+=.41f*beat(t,.04f,.18f,.39f,.64f)*(.43f+.57f*p.curiosity());
        p.lift+=.11f*wonder;
        p.mouth=std::max(p.mouth,.35f*wonder*beat(t,.18f,.32f,.45f,.62f));
        p.smile=greetingSmile(p.smile,.57f*beat(t,.42f,.66f,.73f,1.f));
    }
}

inline bool fieldTask(const WorldActor &p) noexcept {
    return worker(p) && (p.clip == "plant" || p.clip == "water" || p.clip == "harvest" || p.clip == "Dig");
}

// Contact frames in the 30 Hz Dig palette. The final interval includes the loop seam.
inline float hoePhase(float time) noexcept {
    unsigned stroke;
    return hoePhaseAtFrame(time * 30.f, stroke);
}
inline float workEffort(const WorldActor &p) noexcept {
    if (p.load.field) {
        const float t=p.time;
        if (p.clip=="Dig") {
            const float u=hoePhase(t);
            return 1.f-beat(u,.085f,.49f,.65f,.985f);
        }
        if (p.clip=="harvest") {
            if (p.load.pickup) return beat(t,.65f,2.55f,3.04f,3.60f);
            return std::max(beat(t,.76f,1.46f,1.59f,1.92f),
                            .58f*beat(t,2.24f,2.65f,2.81f,3.33f));
        }
    }
    return .5f+.5f*std::sin(p.time*(3.f+2.f*p.energy())+(p.faceTraits&255)*.025f);
}
inline float effortSmile(const WorldActor &p,float effort) noexcept {
    return -(.29f-.14f*p.energy())*effort;
}

// Look follows the active hand before the confirmed village contact.
// The eye and lip fields are already evaluated. Never trigger a new
// eyelid or mouth vertex stream for sowing or watering.
inline void followWork(WorldActor &p, float effort) noexcept {
    if (!p.load.field) return;
    const bool older=p.model=="olderMale" || p.model=="olderFemale";
    const float t=p.time, focus=.31f+.22f*p.curiosity();
    const float lead=.07f*(older?1.f:.55f)+.04f*p.energy();
    const float look=t+lead;
    if (p.clip=="plant") {
        const float sow=beat(look,.34f,.98f,1.32f,2.02f);
        const float smooth=beat(t,1.47f,1.92f,2.59f,3.14f);
        const float reach=beat(t,3.14f,3.54f,3.59f,3.8f);
        p.gazeY=-focus*(sow+.62f*smooth+.52f*reach);
        p.gazeX=-.18f*sow+.09f*smooth-.24f*reach;
        p.smile=.15f*beat(t,1.28f,1.71f,2.04f,2.47f)-.09f*reach;
    } else if (p.clip=="water") {
        const float tip=beat(look,.18f,.61f,.93f,1.37f);
        const float stream=beat(t,.54f,1.24f,2.61f,3.13f);
        const float level=beat(t,2.65f,2.99f,3.06f,3.38f);
        p.gazeX=-.24f*tip-.10f*stream-.17f*level;
        p.gazeY=-focus*(.78f*tip+.65f*stream+.46f*level);
        p.smile=.15f*stream-.105f*tip-.08f*level;
    } else if (p.clip=="Dig") {
        const float release=beat(hoePhase(t),.1f,.42f,.52f,.86f);
        p.gazeY=-focus*(.92f-.31f*release);
        p.gazeX=.32f-.23f*release;
    } else if (p.clip=="harvest") {
        const float pull=p.load.pickup?effort:beat(look,.43f,1.15f,1.59f,2.36f);
        p.gazeY=-focus*pull;
        p.gazeX=p.load.pickup?0.f:-.16f*beat(look,.25f,.76f,.86f,1.38f);
    }
}

// One responsive face per published contact. No IK, gaze targeting of the
// hands, new task clock, or attempt to infer delivery from a walk cycle.
inline void contact(std::vector<WorldActor> &people, std::string_view kind, float x,float z,float age,double started=0.) noexcept {
    const bool wet=kind=="splash", found=kind=="leaf", sow=kind=="seed", lift=kind=="lift";
    if (!(wet || found || sow || lift || kind=="soil") || !(age>=0 && age<.55f)) return;
    WorldActor *nearest=nullptr;
    float best=2.1f*2.1f;
    for (auto &p:people) {
        if (!worker(p)) continue;
        const bool matching=wet ? p.clip=="water" : found ? p.clip=="harvest" :
                            sow ? p.clip=="plant" : lift ? (p.clip=="carry" || p.clip=="harvest") :
                            (p.clip=="Dig" || p.clip=="plant");
        if (!matching) continue;
        float d=(p.x-x)*(p.x-x)+(p.z-z)*(p.z-z);
        if (d<best || (nearest && d==best && p.id<nearest->id)) {
            nearest=&p;
            best=d;
        }
    }
    if (!nearest) return;
    auto &p=*nearest;
    // Distinct timing for the four authored faces. Energy still separates
    // individuals within a profile. Keep the last release inside the marker.
    const bool deliberate=p.model=="olderFemale", brisk=p.model=="youngMale";
    const bool steady=p.model=="olderMale", curious=p.model=="youngFemale";
    const float pace=brisk ? 1.16f : curious ? 1.08f : deliberate ? .98f : 1.f;
    // The marker origin stays fixed across frames, pauses and skipped views.
    // Vary the recovery more than the initial reflex. Never retime the clip.
    const float accent=float(std::sin(started*2.37+(p.faceTraits&255)*.025));
    const float t=(age-.052f*(1-p.energy()))*pace;
    const float settle=t+.036f*accent*beat(t,.10f,.26f,.32f,.48f);
    const float glance=beat(settle,.015f,.12f,sow || deliberate ? .31f : .24f,.45f);
    const float effort=beat(t,.035f,.138f,.165f,.37f);
    const float release=lift || steady ? beat(settle,.183f,.29f,.35f,.48f) :
                                       beat(settle,.145f,.268f,.29f,.48f);
    // Max/min composition is commutative across repeated markers.
    if (glance>0)
        p.gazeY=std::min(p.gazeY,-(.17f+.19f*p.curiosity()+(curious?.08f:0.f))*(1.f+.17f*accent)*glance);
    if (wet || sow) {
        if (wet) {
            // A fast protective squeeze and a slower reopening after the splash.
            const float flinch=beat(t,.024f,.103f,.15f,deliberate?.41f:.34f);
            // The older man's spherical lids already cover the iris at ~0.65.
            // Keep a splash distinct from a full spontaneous blink.
            const float squeeze=steady ? .416f+.104f*(1-p.energy()) : .55f+.27f*(1-p.energy());
            p.blink=std::max(p.blink,squeeze*(.85f+.15f*accent)*flinch);
        }
        p.mouth=std::max(p.mouth,(wet?.16f:.09f)*(1.f-.35f*accent)*release);
    } else if (found) {
        // Harvest already carries a negative effort smile. Release that
        // baseline gradually, leaving stronger negative moods untouched.
        const float base=effortSmile(p,workEffort(p));
        if (p.smile>=base) {
            const float joy=(.18f+.21f*p.sociability())*(1.f-.33f*accent);
            const float see=beat(settle,.11f,.29f,.34f,.48f);
            p.smile=std::max(p.smile,base+(joy-base)*see);
        }
        p.mouth=std::max(p.mouth,(.14f+.14f*p.sociability())*(1.f+.28f*accent)*release);
    } else {
        p.blink=std::max(p.blink,(1.f+.22f*accent)*(lift ? .34f*beat(settle,.045f,.16f,.24f,.41f) : .29f*effort));
        p.mouth=std::max(p.mouth,(.32f-.12f*p.energy())*(1.f-.21f*accent)*release);
    }
}

// Average height of the eye midpoint through the four WGA Idle clips.
// Using the mean avoids chasing the other person's breathing or nod.
inline float socialEyeHeight(const WorldActor &p) noexcept {
    const float h=p.model=="youngMale" ? 1.395f : p.model=="youngFemale" ? 1.305f :
                  p.model=="olderFemale" ? 1.291f : p.model=="olderMale" ? 1.226f : 0.f;
    return h*p.scale;
}

// Match the eyes-first timing in lookAt. Keep some of the greeting lift,
// then counter the chin dip with the pupils while the other person replies.
inline void socialFocus(WorldActor &p,float age,float target,float greeting,float readiness=0.f) noexcept {
    const float follow=beat(age,.17f,.59f-.20f*p.energy(),1.1f,1.65f);
    const float focus=beat(age,.025f,.14f,1.18f,1.56f);
    // A small head turn leaves most of the idle pose in the renderer.
    // Yield that pose during eye contact, even for a face-on greeting.
    p.restTilt*=1.f-follow;
    p.restTurn*=1.f-follow;
    p.lift+=follow*(.52f*target-.45f*greeting);
    // A familiar listener lifts the chin slightly to make room for the nod.
    // Share the last part of upward travel with the chin before the
    // pupils hit their stop. Keep the eye lead and some of the nod.
    constexpr float up=.28f, gain=3.2f;
    p.lift+=follow*readiness*std::clamp(.05f+.5f*target,0.f,.06f);
    const float excess=std::max(0.f,target-p.lift-.05f);
    p.lift+=follow*.52f*excess*excess/(excess+.0125f);
    p.gazeY=focus*std::clamp(gain*(target-p.lift),-.52f,up);
}

// Give each turn its own lip movement above the resting expression.
// Leave already wide open mouths alone.
inline float speechOpening(float rest, float cue) noexcept {
    return rest + cue*std::clamp(1.f-2.f*rest,0.f,1.f);
}

// The talker waits for the response, lets go of the smile, then answers it.
// Do not replace the listener's recognition nod or the existing eye lead.
inline void reply(WorldActor &a, WorldActor &b, float t,float delay,float familiarity,float blinkRoom=1.f) noexcept {
    if (!worker(a) || !worker(b) || a.clip!="idle" || b.clip!="idle") return;
    const float u=t-delay;
    a.mouth=speechOpening(a.mouth,a.smile*(.19f+.15f*a.sociability())*beat(t,.19f,.32f,.36f,.55f));
    b.mouth=speechOpening(b.mouth,b.smile*(.16f+.15f*b.sociability())*beat(u,.34f,.48f,.54f,.80f));
    const float answer=beat(u,.57f,.73f,.78f,.98f);
    a.lift-=answer*(.032f+.032f*familiarity);
    a.torsoTilt-=beat(u,.65f,.82f,.86f,1.08f)*.021f;
    // The listener releases the nod before the shoulders settle.
    b.torsoTilt-=.024f*familiarity*beat(u,.46f,.68f,.74f,1.04f);
    const float trust=std::clamp((familiarity-.35f)/.30f,0.f,1.f);
    a.blink=std::max(a.blink,blinkRoom*.84f*trust*trust*(3-2*trust)*beat(u,.49f,.57f,.58f,.72f));
    const float ha=socialEyeHeight(a),hb=socialEyeHeight(b);
    const float dx=b.x-a.x,dz=b.z-a.z,rangeSq=dx*dx+dz*dz;
    if (ha>0 && hb>0 && rangeSq>.01f) {
        const float target=std::clamp(std::atan2((b.y-a.y)+(hb-ha),std::sqrt(rangeSq)),-.19f,.19f);
        socialFocus(a,t,target,.055f);
        socialFocus(b,u*(1.65f/(2.05f-delay)),-target,-.07f,trust*trust*(3-2*trust));
    }
}
}
