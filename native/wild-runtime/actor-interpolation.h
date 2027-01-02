#pragma once
#include "actor-publication.h"
#include "village-acting.h"
#if defined(WILD_NATIVE_ANIMALS) || defined(__EMSCRIPTEN__)
#include "motion/live-animal.h"
#endif

namespace wild::render {
// Both presenters use the same confirmed endpoints. The caller supplies
// a copy of the destination poses and the fraction already displayed.
template<class Surface>
inline void interpolateActors(std::vector<WorldActor> &visible,const std::vector<WorldActor> &before,
                              const Surface &frame,float blend,float workerSpan,bool continuousActing) {
    for (auto &a : visible) {
        auto prev =
            std::find_if(before.begin(), before.end(), [&](const auto &b) { return a.id == b.id; });
#if defined(WILD_NATIVE_ANIMALS) || defined(__EMSCRIPTEN__)
        if (prev != before.end() && a.sampleId != prev->sampleId)
            continue;
#endif
        if (prev == before.end() || a.model == "guardian" || !a.bones.empty() || !prev->bones.empty() ||
            std::hypot(a.x - prev->x, a.z - prev->z) > 4)
            continue;
        const float tail = 1 - blend;
        if(a.water.depth>0 && prev->water.depth>0) {
            a.water.phase+=std::remainder(prev->water.phase-a.water.phase,1.3f)*tail;
            if(a.water.phase<0)a.water.phase+=1.3f;
        } else if(prev->water.depth>0) {
            a.water.level=prev->water.level;
            a.water.phase=prev->water.phase;
        }
        a.water.depth+=(prev->water.depth-a.water.depth)*tail;
        a.water.wet+=(prev->water.wet-a.water.wet)*tail;
        if (prev->clip == a.clip && a.recoveryExit == 0) a.blink += (prev->blink-a.blink)*tail;
        if (prev->clip == a.clip && a.recoveryExit == 0) {
            a.gazeX += (prev->gazeX-a.gazeX)*tail;
            a.gazeY += (prev->gazeY-a.gazeY)*tail;
            a.smile += (prev->smile-a.smile)*tail;
            a.mouth += (prev->mouth-a.mouth)*tail;
        }
        // GetUp already travelled in the skin. The new origin is the
        // accepted destination, which can be shortened by an obstacle.
        // Replaying the old origin would rewind the planted feet.
        if (!wild::acting::landedWorker(*prev,a,workerSpan)) {
            a.x += (prev->x - a.x) * tail;
            a.z += (prev->z - a.z) * tail;
        }
#if defined(WILD_NATIVE_ANIMALS) || defined(__EMSCRIPTEN__)
        if (a.stance==WorldActor::Stance::leave && prev->clip!="run" && a.clip=="run" &&
            a.sampleId && a.model=="rhino" && !a.motionId && !prev->motionId)
            a.halfExit=std::abs(std::abs(std::remainder(prev->yaw-a.yaw,6.2831853f))-3.14159265f)<.00001f;
        // A paused publication has not started moving yet. Do not spend
        // the first frame of the reversal on a stationary sample.
        if (a.halfExit && blend==0) {
            a=*prev;
            continue;
        }
#endif
        a.yaw += std::remainder(prev->yaw - a.yaw, 6.2831853f) * tail;
#if defined(WILD_NATIVE_ANIMALS) || defined(__EMSCRIPTEN__)
        if (a.sampleId && a.model == prev->model && a.clip == prev->clip &&
            a.stance == prev->stance && !a.motionId && !prev->motionId &&
            workerSpan > 0 && (a.clip=="walk" || a.clip=="run") &&
            (prev->gaitSample >= 0 || a.time < prev->time) &&
            !(a.stance==WorldActor::Stance::pause && a.time==0)) {
            const float end = float(wild::animation::actionDuration(a.model,wild::motion::actionName(a.clip)));
            const float start = prev->gaitSample >= 0 ? prev->gaitSample : prev->time;
            const float step = a.time - start + (a.time < start ? end : 0.f);
            if (end>0 && start<=end && step>=0 && step<=workerSpan+.0001f) {
                const float t=start+step*blend;
                a.gaitSample=t<end ? t : t-end;
            }
        }
#endif
        if (a.clip == prev->clip) {
            if (a.time >= prev->time)
                a.time += (prev->time - a.time) * tail;
            else if (a.faceTraits)
                a.time = wild::acting::wrapWorkerTime(*prev, a, workerSpan, blend);
        }
        if (a.faceTraits) {
            // Keep the published recovery owner and root. Only the
            // locomotion palette follows the displayed exit weight.
            if (continuousActing && (prev->recoveryExit>0 || prev->gaitSample>0) &&
                !a.sampleId && !prev->sampleId && !a.motionId && !prev->motionId &&
                a.model==prev->model && a.faceTraits==prev->faceTraits &&
                a.clip==prev->clip && (a.clip=="walk" || a.clip=="run") &&
                a.recoveryExit<=prev->recoveryExit) {
                const float prior=prev->gaitSample>=0 ? prev->gaitSample : prev->recoveryExit;
                const float drop=prior-a.recoveryExit;
                // Exit lasts 240 ms. Reject an unrelated reset or seek.
                if (drop>0 && prior<=1 && drop*.24f<=workerSpan+.00001f)
                    a.gaitSample=a.recoveryExit+drop*tail;
            }
            wild::acting::interpolateLoad(*prev,a,tail,workerSpan);
            wild::acting::interpolateStep(*prev,a,tail);
            if (continuousActing) wild::acting::interruptWork(*prev,a,tail);
        }
        if (a.clip == "idle" && prev->clip == a.clip) {
            a.restTurn += (prev->restTurn - a.restTurn) * tail;
            a.restTilt += (prev->restTilt - a.restTilt) * tail;
            a.torsoTurn += (prev->torsoTurn - a.torsoTurn) * tail;
            a.torsoTilt += (prev->torsoTilt - a.torsoTilt) * tail;
            a.glance += (prev->glance - a.glance) * tail;
            a.lift += (prev->lift - a.lift) * tail;
        }
        const auto y = frame.heightAt(a.x, a.z);
        if (std::isfinite(y))
            a.y = wild::render::actorSurfaceY(y);
    }
}
} // namespace wild::render
