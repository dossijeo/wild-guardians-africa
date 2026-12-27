#pragma once
#include "village-acting.h"
#include "worker-load.h"

namespace wild::acting {
// A transition walks a path through existing rows, never interpolating
// a pair of rows on each of two layers. The shader still reads two rows.
inline CratePoses::Sample stepSample(const WorldActor &a, const ActorPackage &asset, const ActorClip &clip,
                                     const CratePoses &poses, CratePoses::Sample normal) noexcept {
    using Sample = CratePoses::Sample;
    const auto &cue = a.step;
    auto from = cue.from, to = a.clip == "harvest" ? Step::harvest :
                               a.clip == "water" ? Step::water : workerStep(a.clip);
    if (to == Step::water && (!poses.returnReady || !a.load.field ||
        (from != Step::walk && from != Step::rest) || cue.phase < 0 || cue.age < 0))
        return normal;
    if (to == Step::harvest && (from != Step::walk || !poses.rest || !(a.time >= 0) ||
                                clip.times.size() != clip.frames || clip.times.front() != 0 || !(clip.duration > 0))) return normal;
    const float duration = stepDuration(from, to);
    if (from == Step::none || to == Step::none || to == Step::box || cue.age >= duration || a.recoveryExit ||
        a.motionId || a.sampleId || !a.bones.empty())
        return normal;
    if (!poses.stepReady || unsigned(from) > unsigned(Step::water) || (from == Step::box && !travelling(to)))
        return normal;
    const bool finished = from == Step::water || from == Step::harvest;
    if (finished && to != Step::walk && to != Step::rest)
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
        // Match the source sampler even at the short terminal key of Water.
        double t = finished && &c == src ? (c.loop ? std::fmod(double(time), c.duration)
                                                   : std::min(double(time), c.times.back()))
                                         : wrap(c, time);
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
    const auto first = index(*src, cue.phase);
    const unsigned start = poses.offset(*src, 0, nearestFrame(first));
    if (to == Step::water) {
        // Walk down the braking layers, then reverse the three unloaded
        // release poses. The can must never read a skeleton-only palette.
        const float brake = from == Step::walk ? .162f : .028f;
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
            auto s = index(clip, anchor + (a.time - anchor) * u * (2 - u));
            return {poses.offset(clip, 0, s.a), poses.offset(clip, 0, s.b), s.mix, true, true};
        }
        const float u = (age - brake) / (join - brake);
        const float split = quick ? (from == Step::walk ? .56f : .73f) : .74f;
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
        const float visual = t + (a.time - t) * (1 - (1-u)*(1-u)*(1-u));
        if (a.load.pickup && visual > .4f) return poses.pickupSample(visual);
        auto s = index(clip, visual);
        return {poses.offset(clip, 0, s.a), poses.offset(clip, 0, s.b), s.mix};
    }
    if (cue.age >= settle) {
        // Rejoin the true sample pair, including at the short last frame of Walk_Skip.
        float t = float(clip.times[end]);
        float diff = std::remainder(a.time - t, float(clip.duration));
        const float u = std::clamp((cue.age - settle) / .035f, 0.f, 1.f);
        // Keep the cadence through the last two samples. Ease only the
        // small difference between the anchor and the live clock.
        const float advance = (cue.age - settle) * (to == Step::walk ? 1.5f : 1.f);
        auto s = index(clip, t + advance + (diff - advance) * CratePoses::ease(u));
        return {poses.offset(clip, 0, s.a), poses.offset(clip, 0, s.b), s.mix};
    }
    const auto hold = poses.rise + CratePoses::riseSteps * CratePoses::loaded;
    if (cue.age < .012f) {
        if (from == Step::box && cue.planted > 0)
            return {start, hold, cue.planted};
        float mix = first.mix + (float(first.mix >= .5f) - first.mix) * (cue.age / .012f);
        return {poses.offset(*src, 0, first.a), poses.offset(*src, 0, first.b), mix, from == Step::water};
    }
    const float u = (cue.age - .012f) / (settle - .012f);
    unsigned prev = start;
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
    if (from == Step::run && to == Step::walk) {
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
            result.mix = cue.planted + (1 - cue.planted) * result.mix;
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
        if (from == Step::water) {
            const float width = to == Step::walk ? .52f : .80f;
            if (segment(width * .29f, poses.returnOffset(3)) ||
                segment(width * .50f, poses.returnOffset(2)) ||
                segment(width * .71f, poses.returnOffset(1)) || segment(width, poses.rest)) {
                result.canGrip = true;
                return result;
            }
        } else if (segment(to == Step::walk ? .28f : .54f, poses.rest)) {
            result.mix = CratePoses::ease(result.mix);
            return result;
        }
    } else if (travelling(from)) {
        const float width = travelling(to) ? .46f : to == Step::watch ? .42f : .84f;
        for (unsigned l = 1; l <= 3; l++)
            if (segment(width * (l == 1 ? .20f : l == 2 ? .59f : 1.f), poses.offset(*src, l, nearestFrame(first))))
                return result;
    }
    if (travelling(to)) {
        float begin = from == Step::watch ? .49f : last;
        for (unsigned l = 3; l > 0; l--) {
            float k = begin + (1 - begin) * (l == 3 ? .16f : l == 2 ? .50f : .82f);
            float time = cue.target - (1 - k) * (settle - .012f) * (to == Step::walk ? 1.5f : 1.f);
            if (segment(k, at(clip, time, l)))
                return result;
        }
    }
    if (!segment(1, poses.offset(clip, 0, end)))
        return normal;
    return result;
}
} // namespace wild::acting
