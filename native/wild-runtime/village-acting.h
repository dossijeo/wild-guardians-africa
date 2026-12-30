#pragma once
#include "worker-hoe-phase.h"
#include "acting-beat.h"
#include "world-frame.h"
#include <string_view>
#include <array>

namespace wild::acting {
inline bool worker(const WorldActor &p) noexcept {
    return p.faceTraits && p.recoveryExit==0 && p.bones.empty() && !p.motionId && !p.sampleId &&
           p.clip!="fall" && p.clip!="getup";
}
inline uint32_t faceTraits(const std::string &person) {
    // Mix the persistent person ID, not the daily contract or drawing order.
    uint32_t h = 2166136261u;
    for (unsigned char c : person) h = (h ^ c) * 16777619u;
    h = (h ^ (h >> 16)) * 0x7feb352du;
    h = (h ^ (h >> 15)) * 0x846ca68bu;
    return std::max(1u,h ^ (h >> 16));
}
inline double blinkPhase(uint32_t seed, double clock, bool centred) {
    // Stagger neighbours with stable offsets, without consuming simulation RNG.
    const double period = 3.2 + 2.1 * (seed & 255) / 255.;
    const double t = std::fmod(clock + period * (seed >> 8) / 16777216., period);
    return centred && t > period*.5 ? t-period : t;
}
inline float blinkAt(uint32_t seed, double clock) {
    const double t = blinkPhase(seed,clock,false);
    const float u = float(std::clamp(std::min(t/.085, (.235-t)/.12),0.,1.));
    return u*u*(3-2*u);
}
inline void applyMood(WorldActor &actor, float joy, float fatigue, float concern, float relief,
                      bool raid, double elapsed, bool act) noexcept {
    if (act && !raid && actor.blink>0 && fatigue>0 && blinkPhase(actor.faceTraits,elapsed,false)>.115) {
        // Slow the reopening only, keeping both ends of the spontaneous blink.
        const float b=actor.blink;
        actor.blink+=.72f*fatigue*(1.f-.4f*actor.energy())*b*(1.f-b);
    }
    actor.expressMood(joy,fatigue,concern,relief,raid,act ? elapsed : -1.);
}

inline bool landedWorker(const WorldActor &p,const WorldActor &a,float span) noexcept {
    if (p.clip!="getup" || !(a.recoveryExit>0 && a.recoveryExit<=1) || p.recoveryExit ||
        !(span>0 && span<=.25f) || !(p.time+span>=3.199f && p.time<=3.201f) ||
        (a.clip!="idle" && a.clip!="walk" && a.clip!="run")) return false;
    return p.faceTraits && p.faceTraits==a.faceTraits && p.model==a.model && p.id==a.id &&
           p.bones.empty() && a.bones.empty() && !p.motionId && !a.motionId && !p.sampleId && !a.sampleId;
}
// Only locomotion and passive loops have continuous phase across a wrap.
// Never bridge work events, clip changes, or a new pose owner.
inline float wrapWorkerTime(const WorldActor &prev, const WorldActor &next,
                            float span, float blend) noexcept {
    // An already released worker may cross the gait seam during the
    // 240 ms exit. Interpolate the phase only, never the pose owner.
    const bool exiting = prev.recoveryExit>0 && prev.recoveryExit<=1 &&
        next.recoveryExit>=0 && next.recoveryExit<=prev.recoveryExit &&
        (next.clip=="walk" || next.clip=="run") && prev.faceTraits &&
        prev.bones.empty() && next.bones.empty() && !prev.motionId && !next.motionId &&
        !prev.sampleId && !next.sampleId && prev.id==next.id;
    if (!(span > 0 && span <= .25f) || (!exiting && (!worker(next) || !worker(prev))) ||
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
    if (to == Step::water) return travelling(from) ? .28f : .18f;
    if (to == Step::harvest) return .24f;
    if (from == Step::water) return to == Step::run ? .25f : .32f;
    if (from == Step::harvest) return .24f;
    if (from == Step::box) return .30f;
    if (from == Step::watch || to == Step::watch) return .21f;
    if (travelling(from) && travelling(to)) return .21f;
    return to == Step::run ? .14f : .17f;
}
inline constexpr float redirectHome = .085f, redirectEnd = .245f;
inline float activeStep(const WorldActor::StepCue &cue, Step to) noexcept {
    return cue.redirect.to != Step::none ? redirectEnd : stepDuration(cue.from,to);
}
// The path beyond home is an ordinary departure from the first idle key.
// Convert its clock back to that path when another interruption arrives.
inline WorldActor::StepCue afterHome(const WorldActor::StepCue &cue, Step to) noexcept {
    const float span = stepDuration(Step::rest,to);
    const float join = redirectEnd - .035f;
    const float age = cue.age < join ? (cue.age - redirectHome) * ((span-.035f)/(join-redirectHome))
                                     : (span-.035f) + (cue.age-join);
    return {Step::rest,0,cue.target,age,0};
}
// Keep the same point on the release curve across a short idle publication.
inline float releaseWidth(Step from, Step to) noexcept {
    // Start the first running stride before the root travels far.
    if (from == Step::water) return to == Step::run ? .33f : to == Step::walk ? .52f : .80f;
    return to == Step::run ? .36f : to == Step::walk ? .42f : .54f;
}
inline float workRelease(Step from, Step to) noexcept {
    return .012f + releaseWidth(from, to) * (stepDuration(from, to) - .035f - .012f);
}
// Water and Harvest release through the same local keys for every
// destination, but a runner reaches each key sooner than a stopped worker.
inline float resumedWork(Step from, Step prior, Step to, float age) noexcept {
    constexpr float first = .012f;
    if (age <= first) return age;
    const float fraction = (age - first) / (workRelease(from, prior) - first);
    return first + fraction * (workRelease(from, to) - first);
}
// Resume the same grip and hand descent after even a single idle publication.
inline float releaseAge(float t) noexcept {
    if (t < crateLead) return .012f * (t / crateLead);
    const float u=t<.34f ? .30f*crateSettle(t) : .30f+.33f*((t-.34f)/.52f);
    return .012f + (.30f-.035f-.012f)*u;
}
// Use the last displayed actor, including an unfinished publication.
// The target clock is only an anchor. The last segment rejoins live phase.
inline void projectStep(WorldActor &a, const WorldActor &p, float span) noexcept {
    const auto to = workerStep(a.clip);
    auto from = workerStep(p.clip);
    if (a.clip == "plant") {
        if (a.time < 0 || (p.clip == a.clip && p.time >= .20f)) return;
        if (p.clip == a.clip && travelling(p.step.from) && a.time >= p.time) {
            a.step = p.step;
            a.step.age += span;
        } else if (travelling(from) && span > 0 && span <= .125f && a.time <= .07501f &&
                   (p.step.from == Step::none || p.step.age >= activeStep(p.step, from))) {
            // The first visible key may follow a skipped start. Admit only
            // progress that fits inside this stride-to-task interval.
            const float rate = a.model=="youngMale" || a.model=="youngFemale" ? 1.5f : 1.f;
            if (a.time <= rate*span+.00001f)
                a.step = {from, p.time, 0, span, 0};
        }
        return;
    }
    // A standalone watering task starts with the same closed grip as
    // Plant ends on. Only bridge a fresh start from a stable stride or idle.
    if (a.clip == "water") {
        if (p.clip == a.clip && (travelling(p.step.from) || p.step.from == Step::rest) &&
            a.time >= p.time && p.step.age < stepDuration(p.step.from, Step::water)) {
            a.step = p.step;
            a.step.age += span;
        } else if ((travelling(from) || from == Step::rest) && span > 0 && span <= .125f &&
                   a.time >= 0 && a.time <= .10f && !p.load.release &&
                   (p.step.from == Step::none || p.step.age >= activeStep(p.step, from))) {
            // Lock one Water key for the handoff so the reach never chases
            // a new nearest frame. The final segment uses the real clock.
            const float rate = a.model=="youngMale" || a.model=="youngFemale" ? 1.5f : 1.f;
            const float end = a.time + rate * (stepDuration(from, Step::water) - span);
            a.step = {from, p.time, std::max(0.f, end - .082f), span, 0};
        }
        return;
    }
    // Ordinary crop work and accelerated pickup share the same first pose.
    // A worker already at the approach can start without a visible stride.
    // Only take a settled idle sample, never the pose of an interrupted drop.
    if (a.clip == "harvest") {
        if (p.clip==a.clip && p.step.from==Step::rest && p.step.age<p.step.target && a.time>=p.time) {
            a.step=p.step;
            a.step.age+=span;
        } else if (p.clip == a.clip && travelling(p.step.from) && a.time >= p.time &&
            p.step.age < stepDuration(p.step.from, Step::harvest)) {
            a.step = p.step;
            a.step.age += span;
        } else if (from==Step::rest && p.step.from==Step::none && !p.load.release &&
                   !p.recoveryExit && !p.step.pickupDash && a.x==p.x && a.z==p.z &&
                   span>=.032f && span<=.125f && a.time==0) {
            // Finish on key zero within this publication. Keep the next
            // live phase unchanged even for accelerated crate pickups.
            a.step = {from, p.time, span, span, 0};
        } else if (travelling(from) && span > 0 && span <= .125f && a.time >= 0 && a.time <= .28f &&
                   (p.step.from == Step::none || p.step.age >= activeStep(p.step, from))) {
            a.step = {from, p.time, .1f, span, 0};
        }
        return;
    }
    // The publication has no completion flag. Stay within one update of the
    // final pose and skip accelerated crate pickups. Work still owns contacts.
    if ((travelling(to) || to == Step::rest) && !p.load.pickup && span>0 && span<=.125f) {
        const float window = 1.5f * span + .04f;
        if (p.clip=="water" && p.time>=3.4f-window && p.time<=3.4f) from=Step::water;
        if (p.clip=="harvest" && p.time>=3.6f-window && p.time<=3.6f) from=Step::harvest;
    }
    if (to == Step::none || to == Step::box || from == Step::none ||
        (from == Step::box && !travelling(to)))
        return;
    if (from == to) {
        if (p.step.from == Step::none || p.step.age >= activeStep(p.step,to)) return;
        a.step = p.step;
        a.step.age += span;
        return;
    }
    if (span <= 0 || span > .125f) return;
    if (from==Step::box && p.load.rise<1 &&
        (!p.load.carry || (p.load.planted>0 && p.load.planted<1 && p.step.from!=Step::box))) return;
    const float rate = to == Step::walk ? 1.5f : 1.f;
    // After the shared arm release the first stride is still blending.
    // Redirect its displayed rows instead of starting from raw locomotion.
    const auto work = p.step.from;
    const bool leavingField = (work == Step::water || work == Step::harvest) && travelling(from) &&
                              p.step.age >= workRelease(work,from);
    // Stop/start reversals below retrace their own anchors. Other changes
    // of gait or attention need the two rows still visible on screen.
    const auto gait = [](Step s) { return travelling(s) || s == Step::rest || s == Step::watch; };
    const bool reversal = travelling(work) != travelling(from) && travelling(from) != travelling(to);
    if ((leavingField || (gait(work) && !reversal) ||
         (p.step.halt != Step::none && p.step.halt != Step::box) ||
         p.step.redirect.to != Step::none) && gait(from) && gait(to) &&
        p.step.age >= 0 && p.step.age < activeStep(p.step,from)) {
        auto prior = p.step;
        float start = 0;
        if (prior.redirect.to != Step::none && prior.age < redirectHome) {
            // The common return has not finished. Only its destination changes.
            start = prior.age;
        } else {
            if (prior.redirect.to != Step::none) prior = afterHome(prior,from);
            prior.redirect = {from,prior.age,prior.target,p.time};
        }
        prior.age = start + span;
        prior.target = a.time + rate*(redirectEnd - .035f - prior.age);
        a.step = prior;
        return;
    }
    if (travelling(from) && (to == Step::rest || to == Step::watch) &&
        (work == Step::rest || work == Step::watch) && p.step.age >= 0 &&
        p.step.age < stepDuration(work,from)) {
        // A cancelled start is still partway between the stop and the first stride.
        const float phase = p.step.age < stepDuration(work,from) - .035f ? p.step.phase : p.time;
        a.step = {from, phase, a.time + stepDuration(from,to) - .035f - span,
                  span, 0, work, p.step.age, p.step.target};
        // Preserve the optional departure pose only for the sampler that owns it.
        a.step.farewell = p.step.farewell;
        a.step.lowered = p.step.lowered;
        return;
    }
    if ((from == Step::rest || from == Step::watch) && travelling(to) && travelling(work) &&
        p.step.age >= 0 && p.step.age < stepDuration(work,from)) {
        // Keep the braking path until its last anchor. During the final
        // clock correction only the time in the stopped clip is needed.
        const float phase = p.step.age < stepDuration(work,from) - .035f ? p.step.phase : p.time;
        a.step = {work, phase, a.time + rate * (stepDuration(work,to) - .035f - span),
                  span, 0, from, p.step.age, p.step.target};
        return;
    }
    if ((work == Step::water || work == Step::harvest) &&
        (from == Step::rest || travelling(from)) && (to == Step::rest || travelling(to)) &&
        p.step.age >= 0 && p.step.age < workRelease(work, from)) {
        const float age = span + resumedWork(work, from, to, p.step.age);
        a.step = {work, p.step.phase, a.time + rate * (stepDuration(work,to) - .035f - age), age, p.step.planted};
        return;
    }
    const bool dropping = from==Step::rest && travelling(to) && p.load.release>0 && p.load.release<.86f;
    const auto source = dropping ? Step::box : from;
    const float age = span + (dropping ? releaseAge(p.load.release) : 0.f);
    // After lowering the arms the only remaining load cue is the
    // interpolation from the first idle key to the live breathing phase.
    const float weight = source == Step::box ? p.load.planted :
                         source == Step::harvest && p.load.field ? 1.f :
                         from == Step::rest && travelling(to) && p.load.release >= .86f &&
                         p.load.release < 1.f ? p.load.release : 0.f;
    a.step = {source, dropping ? p.load.lastPhase : p.time,
              a.time + rate*(stepDuration(source,to) - .035f - age), age, weight};
    if (source==Step::rest && to==Step::walk && !weight && !p.load.release &&
        std::abs(p.glance)>=.49f && std::abs(p.lift)<=.21f && std::isfinite(p.glance)) {
        a.step.farewell=p.glance>0 ? 1 : -1;
        a.step.lowered=p.lift<-.04f;
    }
}
inline void interpolateStep(const WorldActor &p, WorldActor &a, float tail) noexcept {
    if (a.step.from == Step::none || a.clip=="carry") return;
    const bool returning = a.step.redirect.to != Step::none && p.step.redirect.to != Step::none &&
                           p.step.age < redirectHome;
    const float start = p.clip == a.clip || returning ? p.step.age :
        (a.step.from==Step::water || a.step.from==Step::harvest) && p.step.from==a.step.from &&
        a.step.redirect.to==Step::none
            ? resumedWork(a.step.from, workerStep(p.clip), workerStep(a.clip), p.step.age) :
        a.step.from==Step::box && p.clip=="idle" && !a.step.pickupDash ? releaseAge(p.load.release) : 0.f;
    // A second publication can arrive while the hands are still entering
    // Harvest zero. Its remaining work clock starts at the end of the hold.
    if (p.clip=="harvest" && a.clip==p.clip && a.step.from==Step::rest &&
        start<a.step.target && a.step.age>a.step.target && p.time==0 && tail<1.f) {
        const float u=1.f-tail*(a.step.age-start)/(a.step.age-a.step.target);
        a.time*=std::clamp(u/(1.f-tail),0.f,1.f);
    }
    a.step.age += (start - a.step.age)*tail;
    // Keep the established alarm interpolation in interruptWork.
    if (a.step.pickupDash) return;
    if (p.clip != a.clip) {
        // Start on the displayed foot and keep the furrow offset at zero
        // there. The confirmed target and all subsequent samples stay live.
        if (a.clip=="plant" && travelling(a.step.from)) a.time *= 1.f-tail;
        a.blink += (p.blink-a.blink)*tail;
        a.gazeX += (p.gazeX-a.gazeX)*tail;
        a.gazeY += (p.gazeY-a.gazeY)*tail;
        a.smile += (p.smile-a.smile)*tail;
        a.mouth += (p.mouth-a.mouth)*tail;
    }
}

// Harvest and pickup share a clip name. Only the latter advances all 3.6 s
// in one work second. Require continuous early samples at the published rate.
// Follow the bend with the eyes only. Reuse the publication that owns the
// stride, leaving root orientation, planted feet and hand contacts alone.
inline void followPath(WorldActor &a,const WorldActor &p,float span,float travelSq) noexcept {
    if (p.clip!=a.clip || (a.clip!="carry" && a.clip!="walk" && a.clip!="run")) return;
    if (span==0) {
        if (travelSq==0 && p.yaw==a.yaw && p.time==a.time) a.gazeX=p.gazeX;
        return;
    }
    if (!(span>0 && span<=.25f) || (!p.gazeX && a.yaw==p.yaw)) return;
    const float arc=std::remainder(a.yaw-p.yaw,6.2831853f);
    if (!std::isfinite(arc) || std::abs(arc)>2.94f) return;
    // Across missing samples continue only an established, moving
    // bend. A reversal, a stop or a sharp change needs fresh evidence.
    if (span>.125f && (travelSq<1.e-8f || p.gazeX*arc<=0 || std::abs(arc)>3.f*span)) return;
    const float gain=a.clip=="carry" ? .22f : .27f;
    const float goal=travelSq<1.e-8f ? 0.f : std::clamp(gain*arc/span,-.62f,.62f);
    const float lag=goal ? .078f-.03f*a.energy() : .092f;
    a.gazeX=p.gazeX+(goal-p.gazeX)*(1.f-std::exp(-span/lag));
    if (std::abs(a.gazeX)<.002f) a.gazeX=0;
}

// Only in Carry, lastPhase holds the remaining crop pivot in seconds.
// Pickup uses it in Harvest, and a release replaces it with the Carry
// sample. No additional actor state or second interpolation of the root.
inline constexpr float cropPivot = .15f;
inline bool inCropPivot(const WorldActor &p) noexcept {
    return p.load.carry && p.load.lastPhase>0 &&
           (p.load.lastPhase<cropPivot || (p.load.lastPhase==cropPivot && p.step.from==Step::box));
}
inline void turnFromCrop(WorldActor &a,const WorldActor &p,float span,float travelSq,bool crop,bool still) noexcept {
    if (!crop && !(p.load.carry && p.load.lastPhase>0 && p.clip=="carry")) return;
    const bool turning = !crop && inCropPivot(p);
    if (!turning && still) {
        // The confirmation of the pick can precede route assignment by
        // one publication. A longer wait belongs to the gate.
        if (crop) a.load.lastPhase=cropPivot;
        return;
    }
    const float left = turning ? p.load.lastPhase : cropPivot;
    if (span+.000001f>=left || (!turning && (span>.125f || travelSq<1.e-8f || a.step.from!=Step::box))) return;
    const float arc=std::remainder(a.yaw-p.yaw,6.2831853f);
    if (!turning && std::abs(arc)<1.4f) return;
    a.yaw=p.yaw+arc*(span/left);
    a.load.lastPhase=left-span;
}

// During an empty Run only, lastPhase can hold seconds left in a
// delivery pivot. The Carry sample already lives in step.phase. Never
// borrow the lift/release clocks of an alarm or a crop pickup.
inline constexpr float deliveryTurn = .20f;
inline bool inDeliveryTurn(const WorldActor &p) noexcept {
    return p.clip=="run" && !p.step.pickupDash && !p.load.carry && !p.load.release &&
           p.load.lastPhase>0 && p.load.lastPhase<=deliveryTurn;
}
inline void turnAfterDrop(WorldActor &a,const WorldActor &p,float span,float travel) noexcept {
    if (a.clip!="run" || a.step.from!=Step::box || a.step.pickupDash ||
        !(span>0 && span<=.125f) || !(travel>1.e-8f)) return;
    const bool active=inDeliveryTurn(p);
    if (!active) {
        const bool direct=p.clip=="carry" && p.load.carry && p.step.from!=Step::box;
        const bool stopped=p.clip=="idle" && p.load.release>0 && p.load.release<=.36f;
        if ((!direct && !stopped) || p.load.planted!=0 || p.load.rise<1 ||
            p.step.halt==Step::box || p.step.pickupDash) return;
    }
    const float left=active?p.load.lastPhase:deliveryTurn;
    if (span+.000001f>=left) return;
    float arc=std::remainder(a.yaw-p.yaw,6.2831853f);
    if (!std::isfinite(arc) || (!active && std::abs(arc)<2.6f)) return;
    // At an exact half turn the sign of remainder depends on rounding.
    if (!active && std::abs(arc)>3.14158f) arc=-3.14159265f;
    a.yaw=p.yaw+arc*(span/left);
    a.load.lastPhase=left-span;
}

// A late join or ambiguous interval leaves the normal Harvest untouched.
inline void projectWorkerTransition(WorldActor &a,const std::vector<WorldActor>& before,float span,
                                    bool pathLook=true, bool escapeOnly=false, bool resumeOnly=false) noexcept {
    if(!worker(a) || (a.clip!="plant" && a.clip!="harvest" && a.clip!="water" && workerStep(a.clip)==Step::none))return;
    auto it=std::find_if(before.begin(),before.end(),[&](const auto& p){return p.id==a.id;});
    if(it==before.end()||!worker(*it)||it->model!=a.model||it->faceTraits!=a.faceTraits)return;
    const auto &p=*it;
    float dx=p.x-a.x,dz=p.z-a.z;
    const float travel=dx*dx+dz*dz;
    if(travel>1.f)return;
    if (escapeOnly) {
        if (a.id.empty() || (resumeOnly && !p.step.pickupDash)) return;
        // A porter can already be in mid-stride at the alarm. Retain the
        // sampled carry rows without attaching the prop or replaying a lift.
        // The zero-travel Run at raid entry can be skipped. A blocked
        // reservation must release the same partial lift as Run -> Idle.
        const bool lifting = p.clip=="carry" && p.load.carry && p.load.rise<1.f &&
            p.load.planted>0 && (p.step.from==Step::box || (p.load.planted==1 && p.step.from==Step::none)) &&
            span<=.125f && (span>0 || travel==0);
        if ((lifting && a.clip=="idle" && travel==0) ||
            (p.clip=="carry" && p.load.carry && p.load.rise==1 && span<=.125f &&
             (p.load.planted==0 || p.load.planted==1 || p.step.from==Step::box))) {
            const float start=p.step.from==Step::box ? p.step.phase : p.load.rise;
            if (a.clip=="run" && (span>0 || travel==0)) {
                const float age=travel>0 ? span : 0.f;
                a.step={Step::box,p.time,a.time+stepDuration(Step::box,Step::run)-.035f-age,
                        age,p.load.planted,Step::box,start,p.step.target};
                a.step.pickupDash=true;
            } else if (a.clip=="idle" && travel==0) {
                a.load.lastPhase=p.time;
                a.load.planted=p.load.planted;
                a.load.rise=p.load.rise;
                a.load.release=std::max(.000001f,span/.35f);
                a.step.halt=Step::box;
                a.step.haltAge=start;
                a.step.haltTarget=p.step.target;
                a.step.pickupDash=true;
            }
            return;
        }
        // An alarm publishes returning before the route is reserved. A
        // blocked reservation can go straight to Idle on the next tick.
        const bool waiting = p.clip=="run" && p.step.pickupDash &&
                             p.step.from==Step::box && p.step.age==0;
        const bool releasing = p.clip=="idle" && p.step.pickupDash &&
                               p.load.release>0 && p.load.release<1;
        if (a.clip=="idle" && (waiting || releasing) && travel==0 && span<=.125f) {
            a.load=p.load;
            if (waiting && !p.load.release) {
                a.load.lastPhase=p.step.phase;
                a.load.planted=p.step.planted;
            }
            a.load.release=std::clamp(a.load.release+span/.35f,.000001f,1.f);
            a.step.pickupDash=a.load.release<1;
            a.step.halt=Step::box;
            a.step.haltAge=p.step.haltAge;
            a.step.haltTarget=p.step.haltTarget;
            return;
        }
        if (a.clip!="run") return;
        // A route may open before the hands have finished releasing.
        // Freeze the displayed Idle subframe as the origin of this dash.
        if (releasing && !resumeOnly && span<=.125f && (span>0 || travel==0)) {
            const float age=travel>0 ? span : 0.f;
            a.load=p.load;
            a.step={Step::box,p.time,a.time+stepDuration(Step::box,Step::run)-.035f-age,
                    age,p.load.planted,Step::box,p.step.haltAge,p.step.haltTarget};
            a.step.pickupDash=true;
            return;
        }
        if (waiting && travel==0 && p.time==a.time) {
            a.step=p.step;
            a.load=p.load;
            return;
        }
        if (lifting && travel==0) {
            // Keep the two visible lift rows, without the crate. Only the
            // first displacement should consume the launch curve.
            a.step={Step::box,p.time,a.time+stepDuration(Step::box,Step::run)-.035f,0,p.load.planted};
            a.step.halt=Step::box;
            a.step.haltAge=p.step.from==Step::box ? p.step.phase : p.load.rise;
            a.step.haltTarget=p.step.target;
            a.step.pickupDash=true;
            a.load.rise=p.load.rise;
            return;
        }
        const bool resume = p.clip=="run" && p.step.pickupDash && p.step.from==Step::box &&
            p.step.age<stepDuration(Step::box,Step::run) && (span>0 || (travel==0 && p.time==a.time));
        if (!lifting && !resume) return;
        if (resume && p.load.release>0) a.load=p.load;
    }
    projectStep(a,p,span);
    if (pathLook && !inDeliveryTurn(p)) followPath(a,p,span,dx*dx+dz*dz);
    if (pathLook && !escapeOnly) turnAfterDrop(a,p,span,travel);
    // A delivery can interrupt the first stride out of a queue. The box
    // route has no stop redirect, so retain its interrupted clocks here.
    if (a.clip=="idle" || (a.clip!="carry" && a.step.from==Step::box)) {
        // A pickup can be interrupted before the first stride exists.
        // At zero travel the launch curve starts on the exact lift pair.
        const bool lifting = p.clip=="carry" && p.load.carry && p.load.planted==1 &&
                             p.load.rise<1 && p.step.from==Step::none;
        const bool leaving = p.clip=="carry" && p.step.from==Step::box &&
                             p.load.planted>0 && (p.load.planted<1 || p.load.rise<1);
        if (lifting || leaving || (p.step.halt==Step::box &&
                        ((p.load.release>0 && p.load.release<.34f) || a.step.from==Step::box))) {
            a.step.halt = Step::box;
            a.step.haltAge = lifting ? p.load.rise : leaving ? p.step.phase : p.step.haltAge;
            a.step.haltTarget = leaving ? p.step.target : p.step.haltTarget;
            a.load.rise = p.load.rise;
            if (a.clip=="run" && a.step.from==Step::box && (lifting || leaving) &&
                p.load.rise<1.f && dx*dx+dz*dz>1.e-8f)
                a.step.pickupDash=true;
        }
    }
    if(span==0){
        if(p.clip==a.clip&&p.time==a.time&&dx==0&&dz==0) {
            a.load=p.load;
            if (inDeliveryTurn(p)) a.yaw=p.yaw;
            if (a.clip=="carry") {
                if (p.step.from==Step::box) a.step=p.step;
                if (inCropPivot(p)) a.yaw=p.yaw;
            }
        }
        return;
    }
    if(a.clip=="harvest" && p.clip=="harvest"){
        const float delta=a.time-p.time;
        const float rate=a.model=="youngMale"||a.model=="youngFemale"?5.4f:3.6f;
        const float work=p.step.from==Step::rest && p.time==0 ?
            span-std::max(0.f,p.step.target-p.step.age) : span;
        a.load.pickup=delta>=0 && (p.load.pickup ||
            (p.time<=2.4f && work>.001f && std::abs(delta-rate*work)<.025f*work+.0001f));
        // Last visible Harvest phase before the pickup cadence became known.
        if (a.load.pickup) a.load.lastPhase=p.load.pickup ? p.load.lastPhase : p.time;
    }else if(a.clip=="carry"){
        const bool pickup=p.clip=="harvest"&&p.load.pickup&&p.time>2.2f;
        bool crop=p.clip=="harvest" && p.load.field && !p.load.pickup &&
                  p.time>=3.375f && p.time<=3.6f;
        // A missed publication can skip the last fraction of the grip.
        // Both soles already match the hold here. Only bridge a stationary
        // confirmation when enough work time elapsed to finish this crop.
        if (crop && p.time<3.41f) {
            const float rate=a.model=="youngMale" || a.model=="youngFemale" ? 1.5f : 1.f;
            crop=travel<1.e-8f && span<=.25f && p.time+rate*span>=3.6f-.00001f;
        }
        if(!pickup&&!crop&&p.clip!="carry")return;
        const bool still=dx*dx+dz*dz<1e-8f && (pickup||crop||p.time==a.time);
        a.load.carry=true;
        float start=(pickup||crop)?1.f:p.load.planted;
        a.load.planted=std::clamp(start+(still?span/.20f:-span/.17f),0.f,1.f);
        a.load.rise=std::min(1.f,(pickup?0.f:p.load.rise)+span/.18f);
        // Keep a single stride anchor through the transfer. Re-evaluating
        // the nearest gait frame while holding the crate skips whole keys.
        if (p.clip=="carry" && p.step.from==Step::box && start>0 && (start<1 || (still && p.load.rise<1))) {
            a.step=p.step;
            // While both feet still share the standing pose, a restart can
            // safely aim at a fresh stride. Once visible, keep its key fixed.
            const float progress=.17f*(1.f-start);
            if (still) {
                // A second obstruction can last just one publication.
                // Keep that brief hold from rewinding an unfinished step.
                if (p.step.planted>0 && p.step.age<.05f)
                    a.load.planted=std::min(1.f,start+std::max(0.f,p.step.age+span-.05f)/.20f);
                a.step.age+=span;
            } else if (p.step.age>0) {
                // A brief closure can leave less than a third of a key
                // before standing. Finish braking before aiming a new step.
                if (p.load.rise==1.f && progress<=.010f && span>=.012f && span<=.125f &&
                    liftBeforeStride(p.step.phase)<.052f) {
                    a.load.planted=1.f-span/.17f;
                    a.step={Step::box,1.f,a.time+1.5f*(.129f-span),0,start};
                } else {
                    if (p.step.phase<1.f && progress<=liftBeforeStride(p.step.phase))
                        a.step.target=a.time+1.5f*(.129f-progress-span);
                    a.step.planted=start;
                    a.step.age=0;
                }
            }
        } else if (start==0.f && still && span<=.25f) {
            // At a closed gate the gait clock freezes. Traverse the same
            // path backwards from that exact subframe to the standing hold.
            a.step={Step::box,1.f,p.time,span,0};
        } else if (start==1.f && !still && span<=.25f) {
            // Loaded strides advance at 1.5 clip seconds per second for all ages.
            float phase=a.time+1.5f*(.129f-span);
            if (span>.125f) {
                // A missing publication may include standing time. Aim at the
                // middle of the 129 to 170 ms handoff to the live gait.
                if (p.clip!="carry") return;
                const float advance=a.time-p.time+(a.time<p.time ? 2.875f : 0.f);
                if (!(advance>=0 && advance<=1.5f*span+.0001f)) return;
                phase=p.time+advance*std::min(1.f,.1495f/std::min(span,.17f));
            }
            const float lift = pickup ? 0.f : p.step.from==Step::box ? p.step.phase : p.load.rise;
            a.step={Step::box,lift,phase,0,0};
        }
        turnFromCrop(a,p,span,travel,crop,still);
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
inline void interpolateLoad(const WorldActor &p,WorldActor &a,float tail,float span=0) noexcept {
    if(a.model!=p.model||a.faceTraits!=p.faceTraits)return;
    // Plant and Water share one initial task. Do not expose the can
    // until the hands close. Require the exact rate of that task.
    bool pouring=false;
    if (a.load.field && p.load.field && a.clip=="water" && p.clip=="plant" &&
        span>0 && span<=.25f && p.time<=3.8f && a.time>=0) {
        const float rate = a.model=="youngMale" || a.model=="youngFemale" ? 1.5f : 1.f;
        const float advance = (3.8f-p.time)+a.time;
        if (std::abs(advance-rate*span)<.0001f) {
            pouring=true;
            const float t=a.time-advance*tail;
            // One rounded Plant key can fall just short of the boundary.
            if (t<-.0000005f) {
                a.clip="plant";
                a.time=tail==1.f ? p.time : 3.8f+t;
            } else a.time=std::max(0.f,t);
        }
    }
    // These handovers cross clips without a normal step blend. Keep
    // the eyes and effort with the hands. Never open an extra stream.
    if(pouring || (a.load.carry && p.clip=="harvest" && (p.load.pickup||p.load.field)) ||
       (a.clip=="idle" && a.load.release>0 && (p.clip=="carry" ||
         (p.clip=="run" && p.step.pickupDash && a.step.halt==Step::box)))) {
        if (a.blink>0) a.blink+=(p.blink-a.blink)*tail;
        a.gazeX+=(p.gazeX-a.gazeX)*tail;
        a.gazeY+=(p.gazeY-a.gazeY)*tail;
        a.smile+=(p.smile-a.smile)*tail;
        if (a.mouth>0) a.mouth+=(p.mouth-a.mouth)*tail;
    }
    // A new publication may arrive before the first or final arc has
    // finished. Resume from the displayed angle and its matching clock.
    if (a.clip=="run" && !a.step.pickupDash && (inDeliveryTurn(a) || inDeliveryTurn(p))) {
        const float left=inDeliveryTurn(p)?p.load.lastPhase:deliveryTurn;
        a.load.lastPhase+=(left-a.load.lastPhase)*tail;
    }
    if (a.load.carry && (a.load.lastPhase>0 || inCropPivot(p)) && a.clip=="carry") {
        const float left=p.clip=="carry" ? p.load.lastPhase : cropPivot;
        a.load.lastPhase+=(left-a.load.lastPhase)*tail;
    }
    if(a.load.carry&&(a.load.planted>0||p.load.planted>0||a.load.rise<1)){
        // Change stride keys only at the shared standing pose. The two
        // segments use the existing pair of palette rows on either side.
        if (p.clip=="carry" && p.step.from==Step::box && p.step.age>0 &&
            p.load.planted<1.f && p.load.rise==1.f && a.step.age==0 &&
            a.step.from==Step::box && a.step.phase==1.f && a.step.planted==p.load.planted &&
            liftBeforeStride(p.step.phase)<.052f && .17f*(1.f-p.load.planted)<=.010f &&
            span>=.012f && span<=.125f) {
            const float pivot=std::min(.5f,.17f*(1.f-p.load.planted)/span);
            const float age=1.f-tail;
            if (age<pivot) {
                a.load.planted=p.load.planted+(1.f-p.load.planted)*(age/pivot);
                a.step=p.step;
            } else a.load.planted+=(1.f-a.load.planted)*tail/(1.f-pivot);
            return;
        }
        const bool picking=p.clip=="harvest"&&p.load.pickup;
        a.load.planted+=((p.clip=="harvest"?1.f:p.load.planted)-a.load.planted)*tail;
        a.load.rise+=((picking?0.f:p.load.rise)-a.load.rise)*tail;
    }else if(a.clip=="idle"&&a.load.release>0){
        const float start=p.clip=="idle"?p.load.release:0.f;
        a.load.release=std::max(.000001f,a.load.release+(start-a.load.release)*tail);
    }
}

enum class Notice { arrival, repair, blessing };

// Keep the target pose and all contact clocks. Blend only expression
// channels already evaluated on the destination worker.
inline void interruptWork(const WorldActor &p, WorldActor &a, float tail) noexcept {
    if (p.clip==a.clip || (a.clip!="alert" && a.clip!="run") ||
        (a.step.from!=Step::none && !a.step.pickupDash) || a.model!=p.model || a.faceTraits!=p.faceTraits ||
        !worker(a) || !worker(p)) return;
    if (p.clip!="carry" && p.clip!="plant" && p.clip!="water" && p.clip!="harvest" &&
        p.clip!="Dig" && p.clip!="idle" && p.clip!="alert" &&
        !(p.clip=="walk" && a.clip=="run")) return;
    // Drop a smile immediately on alarm. Let effort and fatigue settle.
    const float hold=tail*tail;
    a.smile+=(std::min(p.smile,0.f)-a.smile)*hold;
    if (a.mouth>0) a.mouth+=(p.mouth-a.mouth)*hold;
    if (a.blink>0) a.blink+=(p.blink-a.blink)*tail;
    a.gazeX+=(p.gazeX-a.gazeX)*hold;
    a.gazeY+=(p.gazeY-a.gazeY)*hold;
}

// A completed repair is inspected first. At equal priority choose the
// freshest cue, then a stable position independent of publication order.
inline int priority(Notice n) noexcept {
    return n==Notice::repair ? 2 : n==Notice::arrival ? 1 : 0;
}
inline bool preferNotice(Notice a,double at,float x,float z,
                         Notice b,double bt,float bx,float bz) noexcept {
    if (a!=b) return priority(a)>priority(b);
    if (at!=bt) return at>bt;
    return x!=bx ? x<bx : z<bz;
}

// Let a small welcome soften fatigue without erasing serious concern.
// A silent cue always returns the original expression, even below zero.
inline float greetingSmile(float mood,float cue) noexcept {
    if (mood>=0) return std::max(mood,cue);
    return mood+cue*std::max(0.f,1.f+1.6f*mood);
}

// Keep the existing neighbour selection and look-at target. Arrival is a
// welcome; a finished repair gets a short appraisal; a blessing opens the face.
inline float repairGaze(float t) noexcept {
    return .36f*beat(t,.045f,.21f,.4f,.60f);
}
inline void acknowledge(WorldActor &p, Notice kind,float age,float response=1.f) noexcept {
    if (!worker(p) || p.clip!="idle") return;
    const float t=age-.055f*(1-p.energy());
    if (kind==Notice::arrival) {
        const float hello=beat(t,.16f,.34f,.48f,.84f)*(.52f+.48f*p.sociability())*response;
        p.smile=greetingSmile(p.smile,.71f*hello);
        p.mouth=std::max(p.mouth,.19f*beat(t,.23f,.37f,.41f,.59f)*hello);
        p.torsoTilt+=.022f*beat(t,.29f,.47f,.52f,.94f);
        p.lift+=.06f*hello-.046f*beat(t,.46f,.61f,.64f,.89f);
    } else if (kind==Notice::repair) {
        const float inspect=beat(t,.12f,.35f,.48f,.68f);
        p.gazeY-=repairGaze(t);
        p.torsoTilt-=.025f*beat(t,.24f,.45f,.53f,.82f);
        p.lift-=.084f*inspect;
        p.smile=greetingSmile(p.smile,.33f*beat(t,.68f,.78f,.81f,.98f));
    } else {
        const float wonder=response*beat(t,.1f,.32f,.48f,.72f)*(.43f+.57f*p.curiosity());
        p.gazeY+=.41f*response*beat(t,.04f,.18f,.39f,.64f)*(.43f+.57f*p.curiosity());
        p.lift+=.11f*wonder;
        p.mouth=std::max(p.mouth,.35f*wonder*beat(t,.18f,.32f,.45f,.62f));
        p.smile=greetingSmile(p.smile,.57f*response*beat(t,.42f,.66f,.73f,1.f));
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
    if (p.load.carry && p.clip=="carry") {
        // Four weight transfers per Carry_Crate loop. Settle as the carrier
        // plants both feet, independently of the last sampled stride.
        const float phase=p.time*(4.f/2.875f);
        const float step=beat(phase-std::floor(phase),.32f,.64f,.78f,.99f);
        const float walk=.32f+.29f*step;
        const float hold=.23f+.06f*(1.f-p.energy());
        const float effort=walk+(hold-walk)*p.load.planted;
        const float rise=p.load.rise;
        return .93f+(effort-.93f)*(rise*rise*(3.f-2.f*rise));
    }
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
    if (p.load.carry && p.clip=="carry" && p.load.rise<1.f) {
        const float u=p.load.rise;
        p.gazeY=-.48f*(1.f-u*u*(3.f-2.f*u));
    }
    if (!p.load.field) return;
    const bool older=p.model=="olderMale" || p.model=="olderFemale";
    const float t=p.time;
    const float lead=.07f*(older?1.f:.55f)+.04f*p.energy();
    const float look=t+lead;
    const float ground=.79f+.13f*p.curiosity();
    if (p.clip=="plant") {
        const float sow=beat(look,.34f,.98f,1.32f,2.02f);
        const float smooth=beat(t,1.47f,1.92f,2.59f,3.14f);
        const float reach=beat(t,3.14f,3.54f,3.59f,3.8f);
        // The field projects the first .60 s to Dig after this cue. Settle
        // before the blade arrives at .30 s, then follow the sowing hand.
        float focus=beat(look,.06f,.30f,3.54f,4.12f)*(.92f+.08f*sow);
        if (t>3.54f) {
            // End on the same eye position as the first Water frame.
            const float hold=beat(lead,-.12f,.28f,3.06f,3.46f)*.91f;
            focus=hold+(.92f-hold)*reach;
        }
        p.gazeY=-ground*focus;
        p.gazeX=-.18f*sow+.09f*smooth-.24f*reach;
        // The seeds and gaze stay on the shared task clock. An outgoing
        // worker lets the smile linger while pressing down the soil.
        const float warmth = p.sociability();
        p.smile=(.09f+.12f*warmth)*beat(t,1.28f,1.71f,1.86f+.36f*warmth,2.47f)-.09f*reach;
    } else if (p.clip=="water") {
        const float tip=beat(look,.18f,.61f,.93f,1.37f);
        const float stream=beat(t,.54f,1.24f,2.61f,3.13f);
        const float level=beat(t,2.65f,2.99f,3.06f,3.38f);
        p.gazeX=-.24f*tip-.10f*stream-.17f*level;
        p.gazeY=-ground*beat(look,-.12f,.28f,3.06f,3.46f)*(.91f+.09f*stream);
        // Watch the first pour before relaxing. Let the expression fade
        // independently of the stream, before the can returns upright.
        const float warmth = p.sociability();
        const float ease = beat(t,.54f,1.24f,1.97f+.64f*warmth,3.13f);
        p.smile=(.09f+.12f*warmth)*ease-.105f*tip-.08f*level;
    } else if (p.clip=="Dig") {
        const float release=beat(hoePhase(t),.1f,.42f,.52f,.86f);
        p.gazeY=-ground*(.94f-.12f*release);
        p.gazeX=.32f-.23f*release;
    } else if (p.clip=="harvest") {
        const float pull=p.load.pickup?effort:beat(look,.43f,1.15f,1.59f,2.36f);
        p.gazeY=-ground*beat(look,.12f,.48f,3.18f,3.65f)*(.84f+.16f*pull);
        if (p.load.pickup) p.gazeY=std::min(p.gazeY,-.48f*beat(t,.8f,1.3f,3.61f,4.f));
        p.gazeX=p.load.pickup?0.f:-.16f*beat(look,.25f,.76f,.86f,1.38f);
    }
}

inline void expressWork(WorldActor &actor, bool raid, double elapsed = -1.) noexcept {
    // Run wraps every two thirds of a second. Keep the same breathing
    // rate and individual phase through successive strides.
    // With acting disabled, hold the midpoint without adding motion.
    const bool fleeing = raid && actor.clip=="run";
    const float effort = !fleeing ? workEffort(actor) : elapsed<0 ? .5f :
        float(.5+.5*std::sin(elapsed*(3.+2.*actor.energy())+(actor.faceTraits&255)*.025));
    followWork(actor,effort);
    // Follow the descending grip, then look ahead before the arms settle.
    // The same hand key can be reached standing or already stepping away.
    if (!raid && elapsed>=0 && !actor.recoveryExit) {
        const bool still=actor.clip=="idle" && actor.load.release>0 && actor.load.release<.86f;
        if (still || (actor.step.from==Step::box && travelling(workerStep(actor.clip)))) {
            const float age=still ? releaseAge(actor.load.release) : actor.step.age;
            const float down=.33f+.10f*actor.curiosity();
            actor.gazeY=std::min(actor.gazeY,-down*beat(age,0.f,.077f,.105f,.171f));
        }
    }
    if (fleeing) {
        actor.mouth = .36f+.20f*effort;
        actor.smile = -.55f;
    } else if (raid && actor.step.pickupDash && actor.clip=="idle" && actor.load.release>0) {
        // A blocked escape is still part of the alarm. Retain the brow
        // through the first weight transfer, then settle with the hands.
        // Leave the mouth stream to the destination's mood.
        const float u=std::clamp((actor.load.release-.35f)/.65f,0.f,1.f);
        actor.smile=-.55f*(1.f-u*u*(3.f-2.f*u));
    } else if (actor.clip == "carry" || actor.clip == "Dig" || actor.clip == "harvest") {
        actor.mouth = (.24f-.12f*actor.energy())*effort;
        actor.smile = effortSmile(actor,effort);
    }
}

// VillageContacts publishes at most 24 immutable points. Retain the
// first actor ID and face for the marker lifetime, never a pointer into a frame.
struct ContactOwners {
    struct Entry {
        double at=0;
        float x=0,z=0;
        uint32_t face=0;
        unsigned kind=0;
        std::string id;
    };
    std::array<Entry,24> rows{};
    unsigned next=0;
    Entry &find(unsigned kind,float x,float z,double at) noexcept {
        for(auto &e:rows)
            if(e.kind==kind && e.x==x && e.z==z && std::abs(e.at-at)<.00001) return e;
        auto &slot=rows[next];
        next=(next+1)%rows.size();
        slot.at=at; slot.x=x; slot.z=z; slot.face=0; slot.kind=kind;
        slot.id.clear();
        return slot;
    }
};

inline bool newCarrier(const WorldActor &p,const std::vector<WorldActor> &previous) noexcept {
    if (p.clip!="carry") return false;
    for (const auto &old:previous) {
        if (old.id!=p.id) continue;
        const float dx=p.x-old.x, dz=p.z-old.z;
        return old.clip=="harvest" && !old.load.pickup && old.model==p.model &&
               old.faceTraits==p.faceTraits && worker(old) && dx*dx+dz*dz<=1.f;
    }
    return false;
}

// Only batch fresh lifts from the same publication. A worker can stand
// closer to two plants than either of the other harvesters. Try free
// neighbours first, then move a provisional match if it has another option.
inline void shareLifts(const std::vector<WorldActor> &people,const std::vector<WorldActor> &previous,
                       const std::vector<WorldEffect> &effects,const unsigned *indices,unsigned count,
                       double elapsed,ContactOwners &owners) {
    using Entry=ContactOwners::Entry;
    std::array<Entry*,24> plants;
    unsigned n=0;
    for (unsigned i=0;i<count;++i) {
        const auto &e=effects[indices[i]];
        if (!std::isfinite(e.x) || !std::isfinite(e.z)) return;
        auto &slot=owners.find(4,e.x,e.z,elapsed-e.age);
        // A lift published at age zero still meets the onset test at
        // age == gap. Keep its owner and match the other fresh plants.
        if (slot.face) continue;
        if (std::find(plants.begin(),plants.begin()+n,&slot)==plants.begin()+n) plants[n++]=&slot;
    }
    if (n<2) return;
    std::array<const WorldActor*,24> carriers;
    unsigned m=0;
    for (const auto &p:people) if (worker(p) && newCarrier(p,previous)) {
        if (m==carriers.size()) return;
        carriers[m++]=&p;
    }
    if (m<2) return;
    std::sort(plants.begin(),plants.begin()+n,[](auto a,auto b){
        if (a->x!=b->x) return a->x<b->x;
        return a->z==b->z ? a->at<b->at : a->z<b->z;
    });
    // Each search visits a carrier at most once. Recursion is bounded
    // by the 24 published contacts, with no dynamically allocated graph.
    std::array<int,24> owner;
    owner.fill(-1);
    auto match=[&](auto &self,unsigned i,uint32_t &seen)->bool {
        for (;;) {
            unsigned next=m;
            float best=2.1f*2.1f;
            for (unsigned j=0;j<m;++j) {
                if (seen & (1u<<j)) continue;
                const auto &p=*carriers[j];
                const float dx=p.x-plants[i]->x, dz=p.z-plants[i]->z, d=dx*dx+dz*dz;
                if (!(d<2.1f*2.1f)) continue;
                if (next<m) {
                    const bool free=owner[j]<0, priorFree=owner[next]<0;
                    if (free!=priorFree ? !free :
                        d>best || (d==best && p.id>=carriers[next]->id)) continue;
                }
                next=j;
                best=d;
            }
            if (next==m) return false;
            seen|=1u<<next;
            if (owner[next]<0 || self(self,unsigned(owner[next]),seen)) {
                owner[next]=int(i);
                return true;
            }
        }
    };
    for (unsigned i=0;i<n;++i) {
        uint32_t seen=0;
        match(match,i,seen);
    }
    for (unsigned j=0;j<m;++j) if (owner[j]>=0) {
        auto &slot=*plants[owner[j]];
        slot.id=carriers[j]->id;
        slot.face=carriers[j]->faceTraits;
    }
}

// Water attachment 30, centre of the outward face (+21.5 mm on local Y).
// Four WGA profiles share the path. Fit only the first splash, in actor space.
inline void pourOrigin(WorldEffect &e, const WorldActor &p) noexcept {
    if (!p.load.field || p.scale!=1.f || !(p.time>=.55f && p.time<=1.85f) ||
        (p.model!="youngFemale" && p.model!="olderFemale" && p.model!="youngMale" && p.model!="olderMale"))
        return;
    const float sn=std::sin(p.yaw), cs=std::cos(p.yaw);
    const float dx=e.x-p.x, dz=e.z-p.z, ahead=sn*dx+cs*dz;
    if (!(ahead>.60f && ahead<1.20f && std::abs(cs*dx-sn*dz)<.10f && std::abs(e.y-p.y)<.30f))
        return;
    const float u=std::clamp((.91f-p.time)/.34f,0.f,1.f);
    const float settle=std::max(0.f,p.time-1.28f);
    const float front=.463f+u*(.012f+.014f*u)-.013f*settle;
    e.toX=p.x-.262f*cs+front*sn;
    e.toZ=p.z+.262f*sn+front*cs;
    e.toY=p.y+.025f+.534f+u*(.004f+.106f*u)-.036f*settle;
}

// One responsive face per published contact. No IK, gaze targeting of the
// hands, new task clock, or attempt to infer delivery from a walk cycle.
inline void contact(std::vector<WorldActor> &people, std::string_view kind, float x,float z,float age,
                    double started=0.,ContactOwners *owners=nullptr,
                    const std::vector<WorldActor> *previous=nullptr, WorldEffect *effect=nullptr) {
    const bool wet=kind=="splash", found=kind=="leaf", sow=kind=="seed", lift=kind=="lift";
    if (!(wet || found || sow || lift || kind=="soil") || !(age>=0 && age<.55f)) return;
    auto key=wet?1u:found?2u:sow?3u:lift?4u:5u;
    auto *entry=owners ? &owners->find(key,x,z,started) : nullptr;
    WorldActor *nearest=nullptr;
    bool picked=false;
    float best=2.1f*2.1f;
    for (auto &p:people) {
        if (!worker(p)) continue;
        const bool matching=wet ? p.clip=="water" : found ? p.clip=="harvest" :
                            sow ? p.clip=="plant" : lift ? (p.clip=="carry" || p.clip=="harvest") :
                            (p.clip=="Dig" || p.clip=="plant");
        if (!matching || (entry && entry->face && (p.faceTraits!=entry->face || p.id!=entry->id))) continue;
        float d=(p.x-x)*(p.x-x)+(p.z-z)*(p.z-z);
        if (!(d < 2.1f*2.1f)) continue;
        // A crop becomes a carried crate in this publication. Prefer
        // the worker who finished harvesting to a passing carrier.
        // Recovering a dropped crate uses the accelerated pickup clip.
        if (lift && previous && entry && !entry->face) {
            const bool fresh=newCarrier(p,*previous);
            if (fresh!=picked) {
                if (fresh) { nearest=&p; best=d; picked=true; }
                continue;
            }
        }
        // Initial planting and watering face the confirmed target. Resolve
        // competing workers only on first contact. Harvest has no such heading.
        if (nearest && (wet || sow || kind=="soil")) {
            auto aimed = [x,z](const WorldActor &a, float distance2) {
                if (distance2 < .01f) return true; // marker at the worker
                if (distance2 > 1.2f*1.2f || a.clip=="Dig") return false;
                const float along = (x-a.x)*std::sin(a.yaw) + (z-a.z)*std::cos(a.yaw);
                return along > 0 && along*along >= .99f*distance2;
            };
            const bool candidate = aimed(p,d), current = aimed(*nearest,best);
            if (candidate != current) {
                if (candidate) { nearest=&p; best=d; }
                continue;
            }
        }
        if (d<best || (nearest && d==best && p.id<nearest->id)) {
            nearest=&p;
            best=d;
        }
    }
    if (!nearest) return;
    auto &p=*nearest;
    if (wet && effect) pourOrigin(*effect,p);
    if(entry && !entry->face) { entry->id=p.id; entry->face=p.faceTraits; }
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

inline bool eyeTarget(const WorldActor &a,const WorldActor &b,float &target) noexcept {
    const float ha=socialEyeHeight(a),hb=socialEyeHeight(b);
    const float dx=b.x-a.x,dz=b.z-a.z,rangeSq=dx*dx+dz*dz;
    if (ha>0 && hb>0 && rangeSq>.01f) {
        target=std::clamp(std::atan2((b.y-a.y)+(hb-ha),std::sqrt(rangeSq)),-.19f,.19f);
        return true;
    }
    return false;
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
    float target;
    if (eyeTarget(a,b,target)) {
        socialFocus(a,t,target,.055f);
        socialFocus(b,u*(1.65f/(2.05f-delay)),-target,-.07f,trust*trust*(3-2*trust));
    }
}
}
