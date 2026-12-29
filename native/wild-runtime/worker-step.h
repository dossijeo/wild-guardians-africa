#pragma once
#include "village-acting.h"
#include "worker-load.h"

namespace wild::acting {
inline CratePoses::Sample watchTurn(const ActorPackage &asset, const CratePoses &poses,
                                    unsigned a, unsigned b, float mix) noexcept {
    // A straight matrix blend into the extreme Alert turns narrows the
    // head. Pass through the corresponding three-quarter pose in this clip.
    const auto watchId = poses.stepIndex[unsigned(Step::watch)-1];
    const auto *watch = watchId < asset.clips.size() ? &asset.clips[watchId] : nullptr;
    auto watching = [&](unsigned key) {
        return watch && watch->frames == 123 && key >= watch->baseFloat4 &&
               key - watch->baseFloat4 < 123 * CratePoses::skeleton;
    };
    using Sample = CratePoses::Sample;
    const bool leaving = watching(a);
    if (leaving == watching(b)) return {a,b,mix};
    const unsigned row = ((leaving ? a : b) - watch->baseFloat4) / CratePoses::skeleton;
    const unsigned mid = row >= 8 && row <= 64 ? 6 : row >= 78 && row <= 106 ? 76 : 0;
    if (!mid) return {a,b,mix};
    const auto via = poses.offset(*watch, 0, mid);
    const float split = leaving ? .40f : .60f;
    return mix < split ? Sample{a,via,mix/split} : Sample{via,b,(mix-split)/(1-split)};
}
// A transition walks a path through existing rows, never interpolating
// a pair of rows on each of two layers. The shader still reads two rows.
inline CratePoses::Sample stepRoute(const WorldActor &a, const ActorPackage &asset, const ActorClip &clip,
                                    const CratePoses &poses, CratePoses::Sample normal,
                                    const WorldActor::StepCue &cue, Step to, float clock) noexcept {
    using Sample = CratePoses::Sample;
    const auto from = cue.from;
    if (to == Step::water && (!poses.returnReady || !a.load.field ||
        (!travelling(from) && from != Step::rest) || cue.phase < 0 || cue.age < 0))
        return normal;
    if (to == Step::harvest && ((!travelling(from) && from!=Step::rest) || !poses.rest || !(clock >= 0) ||
                                clip.times.size() != clip.frames || clip.times.front() != 0 || !(clip.duration > 0))) return normal;
    const float duration = stepDuration(from, to);
    if (from == Step::none || to == Step::none || to == Step::box || cue.age >= duration || a.recoveryExit ||
        a.motionId || a.sampleId || !a.bones.empty())
        return normal;
    if (!poses.stepReady || unsigned(from) > unsigned(Step::water) || (from == Step::box && !travelling(to)))
        return normal;
    const bool finished = from == Step::water || from == Step::harvest;
    if (finished && !travelling(to) && to != Step::rest)
        return normal;
    const unsigned source = from == Step::water ? poses.waterIndex :
                            from == Step::harvest ? poses.harvestIndex : poses.stepIndex[unsigned(from) - 1];
    if (source >= asset.clips.size() || (from == Step::water && !poses.returnReady))
        return normal;
    const auto *src = &asset.clips[source];
    if (finished && (src->times.size() != src->frames || src->times.front() != 0 ||
                     !std::isfinite(cue.phase) || cue.phase < 0 || !(src->duration > 0)))
        return normal;
    const unsigned destination = to == Step::water ? poses.waterIndex :
                                 to == Step::harvest ? poses.harvestIndex : poses.stepIndex[unsigned(to) - 1];
    if (destination >= asset.clips.size() || &clip != &asset.clips[destination])
        return normal;
    auto wrap = [](const ActorClip &c, float t) {
        if (t < 0)
            t += float(c.duration);
        return std::fmod(t, float(c.duration));
    };
    auto index = [&](const ActorClip &c, float time) {
        // A finished task holds its last row even if its preview loops.
        // Match actors::sample when the task clock rounds to the duration.
        const double t = finished && &c == src ? std::min(double(time), c.times.back()) : wrap(c, time);
        const auto i =
            std::min(unsigned(std::upper_bound(c.times.begin(), c.times.end(), t) - c.times.begin() - 1),
                     c.frames - 2);
        return Sample{i, i + 1,
                      std::clamp(float((t - c.times[i]) / (c.times[i + 1] - c.times[i])), 0.f, 1.f)};
    };
    auto nearestFrame = [](Sample s) { return s.mix < .5f ? s.a : s.b; };
    auto at = [&](const ActorClip &c, float time, unsigned layer) {
        return poses.offset(c, layer, nearestFrame(index(c, time)));
    };
    auto stopping = [](Step step) { return step == Step::rest || step == Step::watch; };
    // Finish on the live phase, including a wrap in the 35 ms tail.
    auto finishPhase = [&](const ActorClip &c, unsigned anchor, float elapsed, float liveTime, Step step) {
        const float t = float(c.times[anchor]), advance = elapsed * (step == Step::walk ? 1.5f : 1.f);
        const float diff = std::remainder(liveTime - t, float(c.duration));
        return index(c, t + advance + (diff - advance) * CratePoses::ease(elapsed / .035f));
    };
    const bool interrupted = travelling(from) && stopping(cue.halt) && (stopping(to) || travelling(to));
    if (interrupted && (!std::isfinite(cue.haltTarget) || !std::isfinite(cue.haltAge) || cue.haltAge < 0))
        return normal;
    const bool cancelled = interrupted && stopping(to);
    const float join = cancelled ? stepDuration(cue.halt,from) - .035f : 0.f;
    const auto first = cancelled && cue.haltAge >= join
        ? finishPhase(*src, nearestFrame(index(*src, cue.haltTarget)), cue.haltAge - join, cue.phase, from)
        : index(*src, cue.phase);
    const unsigned start = poses.offset(*src, 0, nearestFrame(first));
    if (to==Step::harvest && from==Step::rest) {
        if (!(cue.age>=0 && cue.age<cue.target && cue.target>=.032f && cue.target<=.125f))
            return normal;
        constexpr float lead=.012f;
        if (cue.age<lead)
            return {poses.offset(*src,0,first.a),poses.offset(*src,0,first.b),
                    first.mix+(float(first.mix>=.5f)-first.mix)*(cue.age/lead)};
        return {start,poses.offset(clip,0,0),(cue.age-lead)/(cue.target-lead)};
    }
    // A late cancellation has no box. Lower the hands from their
    // displayed position before resuming the ordinary release route.
    if (from==Step::harvest && cue.planted==1.f && cue.phase>=3.3f && cue.phase<=3.6f &&
        cue.age<workRelease(from,to)) {
        const float u=std::max(0.f,cue.age-.012f)/(workRelease(from,to)-.012f);
        const float hand=CratePoses::cropHand(cue.phase);
        const auto drop=poses.rise+(CratePoses::riseSteps+1)*CratePoses::loaded;
        return CratePoses::pair(drop,CratePoses::skeleton,CratePoses::releaseSteps,
                                hand+(CratePoses::releaseSteps-hand)*u);
    }
    if (to == Step::water) {
        // Walk down the braking layers, then reverse the three unloaded
        // release poses. The can must never read a skeleton-only palette.
        const float brake = travelling(from) ? .162f : .028f;
        const float age = cue.age;
        if (age < .012f) {
            float mix = first.mix + (float(first.mix >= .5f) - first.mix) * (age / .012f);
            return {poses.offset(*src, 0, first.a), poses.offset(*src, 0, first.b), mix, false, true};
        }
        if (age < brake) {
            if (from == Step::rest)
                return {start, poses.rest, (age - .012f) / (brake - .012f), false, true};
            // The two middle layers carry most of the swing.
            constexpr float knots[]{0, .16f, .5f, .84f, 1};
            const float u = (age - .012f) / (brake - .012f);
            const unsigned k = u < knots[1] ? 0 : u < knots[2] ? 1 : u < knots[3] ? 2 : 3;
            return {poses.offset(*src, k, nearestFrame(first)),
                    poses.offset(*src, k + 1, nearestFrame(first)),
                    (u - knots[k]) / (knots[k + 1] - knots[k]), false, true};
        }
        // Resolve the moving handoff through a fixed key. Return to the
        // live pair before the six pieces appear, still sampling only two rows.
        const auto key = nearestFrame(index(clip, cue.target));
        const bool quick = a.model=="youngMale" || a.model=="youngFemale";
        const float join = duration - (quick ? .036f : .024f);
        if (age >= join) {
            const float u = (age - join) / (duration - join);
            const float anchor = float(clip.times[key]);
            auto s = index(clip, anchor + (clock - anchor) * u * (2 - u));
            return {poses.offset(clip, 0, s.a), poses.offset(clip, 0, s.b), s.mix, true, true};
        }
        const float u = (age - brake) / (join - brake);
        const float split = quick ? (travelling(from) ? .56f : .73f) : .74f;
        if (u >= split)
            return {poses.returnOffset(3), poses.offset(clip, 0, key), (u - split) / (1 - split), true, true};
        const float t = u * 3 / split;
        const unsigned k = std::min(2u, unsigned(t));
        return {k ? poses.returnOffset(k) : poses.rest, poses.returnOffset(k + 1),
                t - k, true, true};
    }
    const auto end = nearestFrame(index(clip, cue.target));
    const float settle = to == Step::harvest ? .12f : duration - .035f;
    if (to == Step::harvest && cue.age >= settle) {
        const float u = (cue.age - settle) / (duration - settle);
        const float t = float(clip.times[end]);
        const float visual = t + (clock - t) * (1 - (1-u)*(1-u)*(1-u));
        if (a.load.pickup && visual > .4f && a.load.lastPhase <= .4f) return poses.pickupSample(visual);
        auto s = index(clip, visual);
        const Sample raw{poses.offset(clip, 0, s.a), poses.offset(clip, 0, s.b), s.mix};
        return a.load.pickup && visual > .4f ? poses.latePickup(visual, a.load.lastPhase, raw) : raw;
    }
    if (cue.age >= settle) {
        auto s = finishPhase(clip, end, cue.age - settle, clock, to);
        return {poses.offset(clip, 0, s.a), poses.offset(clip, 0, s.b), s.mix};
    }
    auto turn = [&](unsigned a, unsigned b, float mix) -> Sample {
        if (from != Step::watch && to != Step::watch && cue.halt != Step::watch) return {a,b,mix};
        return watchTurn(asset,poses,a,b,mix);
    };
    // Both the outward and the interrupted path use the very same anchors.
    auto launch = [&](const ActorClip &stride, Step step, float target, unsigned origin,
                      float begin, float span, float u, float last = 0.f, float firstKey = .16f, int support = -1) -> Sample {
        for (unsigned l = 3; l > 0; --l) {
            float k = begin + (1 - begin) * (l == 3 ? firstKey : l == 2 ? .50f : .82f);
            float time = target - (1 - k) * span * (step == Step::walk ? 1.5f : 1.f);
            const auto next = l == 3 && support >= 0 ? poses.offset(stride, 2, unsigned(support))
                                                   : at(stride, time, l);
            if (u <= k) {
                const float mix = (u-last)/(k-last);
                return l == 3 && begin > 0 ? turn(origin,next,mix) : Sample{origin,next,mix};
            }
            origin = next;
            last = k;
        }
        return {origin, at(stride, target, 0), (u - last) / (1 - last)};
    };
    if (cancelled && cue.haltAge < join) {
        const auto id = poses.stepIndex[unsigned(cue.halt)-1];
        if (id >= asset.clips.size()) return normal;
        const auto &halt = asset.clips[id];
        const auto prior = index(halt, cue.phase);
        const auto held = poses.offset(halt, 0, nearestFrame(prior));
        const auto target = poses.offset(clip, 0, end);
        if (poses.farewellReady && cue.farewell && cue.halt==Step::rest && from==Step::walk) {
            const float span=join-.012f, end=join-.5f*span;
            if (cue.haltAge<end) {
                const auto glance=poses.farewellRow(cue.farewell>0,cue.lowered);
                const auto foot=at(*src,cue.haltTarget-.75f*span,2);
                // Return from the nearer endpoint, retaining the exact pair at age zero.
                const bool right=cue.haltAge>=.5f*end;
                const float lead=right ? end-cue.haltAge : cue.haltAge;
                if (cue.age<lead)
                    return {glance,foot,(cue.haltAge+(right ? cue.age : -cue.age))/end};
                return turn(right ? foot : glance,target,(cue.age-lead)/(settle-lead));
            }
        }
        if (cue.haltAge < .012f) {
            const float age = cue.haltAge + cue.age;
            if (age < .012f)
                return {poses.offset(halt,0,prior.a), poses.offset(halt,0,prior.b),
                        prior.mix + (float(prior.mix >= .5f) - prior.mix) * (age / .012f)};
            return turn(held,target,(age-.012f)/(settle+cue.haltAge-.012f));
        }
        const float span = join - .012f;
        const float begin = cue.halt == Step::watch ? .49f : 0.f;
        const float unloaded = begin + (1 - begin) * .16f;
        const float u = (cue.haltAge - .012f) / span;
        const float exit = u < .5f * unloaded ? 0.f : unloaded;
        const float lead = std::min(.55f * settle, std::abs(u - exit) * span);
        if (cue.age < lead)
            return launch(*src, from, cue.haltTarget, held, begin, span,
                          u + (exit-u) * (cue.age/lead));
        const auto origin = exit == 0 ? held : at(*src, cue.haltTarget -
            (1 - unloaded) * span * (from == Step::walk ? 1.5f : 1.f), 3);
        return turn(origin,target,(cue.age-lead)/(settle-lead));
    }
    auto brake = [&](Step stop, float age, unsigned anchor) -> Sample {
        if (age < .012f)
            return {poses.offset(*src, 0, first.a), poses.offset(*src, 0, first.b),
                    first.mix + (float(first.mix >= .5f) - first.mix) * (age / .012f)};
        const float u = (age - .012f) / (stepDuration(from, stop) - .035f - .012f);
        const float width = stop == Step::watch ? .42f : .84f;
        unsigned prior = start;
        float lo = 0;
        for (unsigned l=1; l<=3; ++l) {
            const float hi = width * (l == 1 ? .20f : l == 2 ? .59f : 1.f);
            const auto next = poses.offset(*src,l,nearestFrame(first));
            if (u <= hi) return {prior,next,(u-lo)/(hi-lo)};
            prior = next;
            lo = hi;
        }
        return turn(prior,anchor,std::clamp((u-lo)/(1.f-lo),0.f,1.f));
    };
    if (travelling(from) && stopping(to))
        return brake(to, cue.age, poses.offset(clip, 0, end));
    if (poses.farewellReady && cue.farewell && from==Step::rest && to==Step::walk &&
        cue.halt==Step::none && cue.planted==0) {
        const float span=settle-.012f, join=settle-.5f*span;
        if (cue.age<join) {
            const auto glance=poses.farewellRow(cue.farewell>0,cue.lowered);
            const auto foot=at(clip,cue.target-.75f*span,2);
            const float t=cue.age/join;
            return {glance,foot,t};
        }
    }
    const bool restart = interrupted && travelling(to);
    unsigned origin = start;
    float lead = .012f;
    if (from == Step::rest && travelling(to) && cue.planted >= .86f && cue.planted < 1.f) {
        const auto pose = CratePoses::finishDrop(poses.offset(*src, 0, 0),
            {poses.offset(*src, 0, first.a), poses.offset(*src, 0, first.b), first.mix}, cue.planted);
        const bool right = pose.mix >= .5f;
        origin = right ? pose.b : pose.a;
        lead = .012f + .035f * std::min(pose.mix, 1.f - pose.mix);
        if (cue.age < lead)
            return {pose.a, pose.b, pose.mix + (float(right) - pose.mix) * (cue.age / lead)};
    }
    if (restart) {
        const auto id = poses.stepIndex[unsigned(cue.halt) - 1];
        if (id >= asset.clips.size()) return normal;
        const auto &halt = asset.clips[id];
        const float oldEnd = stepDuration(from, cue.halt) - .035f;
        const unsigned anchor = nearestFrame(index(halt, cue.haltTarget));
        origin = poses.offset(halt, 0, anchor);
        const float clear = .012f + (oldEnd - .012f) * (cue.halt == Step::watch ? .42f : .84f);
        if (cue.haltAge < clear) {
            // The stop was cancelled before it reached an idle or alert
            // key. Complete just the unloaded stride, then push off again.
            lead = std::min(.081f, clear - cue.haltAge);
            if (cue.age < lead)
                return brake(cue.halt, cue.haltAge + cue.age * ((clear - cue.haltAge) / lead), origin);
            origin = poses.offset(*src, 3, nearestFrame(first));
        } else if (cue.haltAge < oldEnd) {
            // Release the partly raised hands from the actual pose.
            const auto pose = brake(cue.halt, cue.haltAge, origin);
            const bool finish = pose.mix > .5f;
            lead = (cue.halt == Step::watch ? .066f : .105f) * std::min(pose.mix, 1.f - pose.mix);
            if (cue.age < lead)
                return {pose.a,pose.b,pose.mix + (float(finish) - pose.mix) * (cue.age / lead)};
            origin = finish ? pose.b : pose.a;
        } else {
            const auto pose = finishPhase(halt, anchor, cue.haltAge - oldEnd, cue.phase, cue.halt);
            origin = poses.offset(halt, 0, nearestFrame(pose));
            if (cue.age < lead)
                return {poses.offset(halt,0,pose.a), poses.offset(halt,0,pose.b),
                        pose.mix + (float(pose.mix >= .5f) - pose.mix) * (cue.age / lead)};
        }
    }
    const auto hold = poses.rise + CratePoses::riseSteps * CratePoses::loaded;
    if (from==Step::box && poses.carryEnd && cue.halt==Step::box) {
        // The root already moves at evacuation speed. Resolve the visible
        // lift pair, then lower the arms while taking the first step.
        if (cue.pickupDash && to==Step::run) {
            Sample pose{};
            if (a.load.release>0) {
                // In the final 49 ms the release already includes Idle breathing.
                Sample rest{};
                if (a.load.release>=.86f) {
                    const auto id=poses.stepIndex[unsigned(Step::rest)-1];
                    if (id>=asset.clips.size()) return normal;
                    const auto &idle=asset.clips[id];
                    const auto key=index(idle,cue.phase);
                    rest={poses.offset(idle,0,key.a),poses.offset(idle,0,key.b),key.mix};
                }
                pose=poses.releasePose(a,rest);
            } else {
                pose=poses.launchPose(cue.planted,a.load.rise,cue.phase,cue.haltAge,cue.haltTarget);
            }
            const bool right = pose.mix>=.5f;
            constexpr float resolve=.016f;
            if (cue.age<resolve)
                return {pose.a,pose.b,pose.mix+(float(right)-pose.mix)*(cue.age/resolve)};
            // From a stationary pickup use the planted recovery foot only
            // when the next stride rolls onto that same side of the cycle.
            int support = -1;
            const bool pickup = cue.planted == 1 && !a.load.release;
            if (clip.frames == 21 && (pickup || a.load.release>=.86f)) {
                const auto key = nearestFrame(index(clip,cue.target-settle));
                if (key >= 18 || key == 0) support = 0;
                else if (key >= 8 && key <= 10) support = 10;
            } else if (cue.planted==0 && a.load.rise==1 && !a.load.release &&
                       clip.frames==21 && src->frames==88) {
                // In each of the two Carry cycles the lead foot changes
                // every half-stride. Use the same lead only if Run is
                // approaching that contact within a quarter cycle.
                const float stride = std::fmod(cue.phase,1.4375f);
                const auto key = nearestFrame(index(clip,cue.target-settle));
                if (stride>=.16f && stride<.625f && (key>=15 || !key)) support=18;
                else if (stride>=.88f && stride<1.34f && key>=5 && key<=8) support=8;
            }
            return launch(clip,to,cue.target,right ? pose.b : pose.a,0,settle-resolve,
                          (cue.age-resolve)/(settle-resolve),0,pickup && support>=0 ? .30f : .275f,support);
        }
        const float progress = (cue.age-.012f)/(.30f*(settle-.012f));
        if (progress < 1)
            return poses.interruptedLift(a,cue.phase,cue.planted,cue.age/.012f,std::max(0.f,progress));
    }
    if (!restart && cue.age < .012f) {
        if (from == Step::box && cue.planted > 0)
            return {start, hold, CratePoses::ease(cue.planted)};
        float mix = first.mix + (float(first.mix >= .5f) - first.mix) * (cue.age / .012f);
        return {poses.offset(*src, 0, first.a), poses.offset(*src, 0, first.b), mix, from == Step::water};
    }
    const float u = (cue.age - lead) / (settle - lead);
    unsigned prev = origin;
    float last = 0;
    Sample result{};
    auto segment = [&](float k, unsigned next) {
        if (u <= k) {
            result = {prev, next, (u - last) / (k - last)};
            return true;
        }
        prev = next;
        last = k;
        return false;
    };
    if (!restart && from == Step::run && to == Step::walk) {
        // Keep the trailing foot in flight across the change of cadence.
        // On this 20-sample loop, rows 2 through 11 lead with the left foot.
        const unsigned row = nearestFrame(first);
        const bool leftFree = row < 2 || row >= 12;
        const float span = (settle - .012f) * 1.5f;
        if (segment(.11f, poses.offset(*src, 1, row)) || segment(.29f, poses.offset(*src, 2, row)) ||
            segment(.50f, poses.passingOffset(leftFree)) ||
            segment(.71f, at(clip, cue.target - .29f * span, 2)) ||
            segment(.89f, at(clip, cue.target - .11f * span, 1)) || segment(1, poses.offset(clip, 0, end)))
            return result;
        return normal;
    }
    if (from == Step::box) {
        // Draw only the skeleton. Preserve both wrists until the box is gone.
        if (segment(.30f, hold)) {
            const float planted = CratePoses::ease(cue.planted);
            result.mix = planted + (1 - planted) * result.mix;
            return result;
        }
        const float x = std::min(1.f, (u - .30f) / .33f) * CratePoses::releaseSteps;
        const auto n = std::min(CratePoses::releaseSteps - 1, unsigned(x));
        prev = hold + CratePoses::loaded + n * CratePoses::skeleton;
        if (u < .63f)
            return {prev, prev + CratePoses::skeleton, x - n};
        prev += CratePoses::skeleton;
        last = .63f;
    } else if (finished) {
        // Use the ordinary shoulder line before resuming the first swing.
        // Only the skeleton survives. No attachment is drawn in the new clip.
        const float width = releaseWidth(from, to);
        if (from == Step::water) {
            if (segment(width * .29f, poses.returnOffset(3)) ||
                segment(width * .50f, poses.returnOffset(2)) ||
                segment(width * .71f, poses.returnOffset(1)) || segment(width, poses.rest)) {
                result.canGrip = true;
                return result;
            }
        } else if (segment(width, poses.rest)) {
            result.mix = CratePoses::ease(result.mix);
            return result;
        }
    } else if (!restart && travelling(from)) {
        const float width = travelling(to) ? .46f : .84f;
        for (unsigned l = 1; l <= 3; l++)
            if (segment(width * (l == 1 ? .20f : l == 2 ? .59f : 1.f), poses.offset(*src, l, nearestFrame(first))))
                return result;
    }
    if (travelling(to)) {
        float begin = from == Step::watch ? .49f : last;
        if (restart && cue.halt == Step::watch) {
            const auto &watch = asset.clips[poses.stepIndex[unsigned(Step::watch)-1]];
            // A restart from the intermediate key has already released
            // half the turn. Leave more of the stride for the feet.
            const auto row = (prev - watch.baseFloat4) / CratePoses::skeleton;
            if (row < watch.frames) begin = row == 6 || row == 76 ? .26f : .39f;
        }
        return launch(clip, to, cue.target, prev, begin, settle - lead, u, last);
    }
    if ((from == Step::rest && to == Step::watch) || (from == Step::watch && to == Step::rest))
        return turn(prev,poses.offset(clip,0,end),u);
    if (!segment(1, poses.offset(clip, 0, end)))
        return normal;
    return result;
}
inline CratePoses::Sample stepSample(const WorldActor &a, const ActorPackage &asset, const ActorClip &clip,
                                     const CratePoses &poses, CratePoses::Sample normal) noexcept {
    const auto to = a.clip == "harvest" ? Step::harvest : a.clip == "water" ? Step::water : workerStep(a.clip);
    const auto &cue = a.step;
    const auto &old = cue.redirect;
    if (old.to == Step::none)
        return stepRoute(a,asset,clip,poses,normal,cue,to,a.time);
    auto gait = [](Step s) { return travelling(s) || s == Step::rest || s == Step::watch; };
    const bool released = (cue.from == Step::water || cue.from == Step::harvest) &&
                          travelling(old.to) && old.age >= workRelease(cue.from,old.to);
    if (!poses.stepReady || !gait(old.to) || !gait(to) || (!gait(cue.from) && !released) ||
        a.motionId || a.sampleId || !a.bones.empty() || a.recoveryExit ||
        !(cue.age >= 0 && cue.age < redirectEnd) || !std::isfinite(old.target) ||
        !std::isfinite(old.time) || !(old.age >= 0 && old.age < stepDuration(cue.from,old.to)))
        return normal;
    const auto dest = poses.stepIndex[unsigned(to)-1];
    if (dest >= asset.clips.size() || &clip != &asset.clips[dest]) return normal;
    if (cue.age >= redirectHome)
        return stepRoute(a,asset,clip,poses,normal,afterHome(cue,to),to,a.time);
    const auto id = poses.stepIndex[unsigned(old.to)-1];
    const auto idle = poses.stepIndex[unsigned(Step::rest)-1];
    if (id >= asset.clips.size() || idle >= asset.clips.size()) return normal;
    auto prior = cue;
    prior.age = old.age;
    prior.target = old.target;
    prior.redirect = {};
    auto pose = stepRoute(a,asset,asset.clips[id],poses,normal,prior,old.to,old.time);
    const bool second = pose.mix >= .5f;
    const float lead = .078f * std::min(pose.mix,1-pose.mix);
    if (cue.age < lead) {
        pose.mix += (float(second)-pose.mix) * (cue.age/lead);
        return pose;
    }
    const auto home = poses.offset(asset.clips[idle],0,0);
    return watchTurn(asset,poses,second ? pose.b : pose.a,home,(cue.age-lead)/(redirectHome-lead));
}
} // namespace wild::acting
