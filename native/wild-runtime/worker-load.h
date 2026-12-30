#pragma once
#include "worker-stride.h"
#include "acting-beat.h"
#include <array>
#include <algorithm>
#include "world-frame.h"

namespace wild::acting {
struct CratePoses {
    // All offsets use float4s, like ActorClip. The last Walk_Skip layer
    // contains 88 identical poses. Keep the first as its sole sample and
    // use the remaining rows for a planted pickup and a standing hold.
    static constexpr unsigned skeleton = 28 * 4, loaded = 37 * 4, reachSteps = 24, riseSteps = 8,
                              releaseSteps = 12;
    static constexpr unsigned capacity = 87 * skeleton;
    static constexpr unsigned returnRows = 3, canSteps = 18, plantFrames = 115, canStart = plantFrames - 1 - canSteps;
    static_assert((reachSteps + 1) * skeleton + (riseSteps + 1) * loaded +
                      (releaseSteps + 4 + canSteps + returnRows) * skeleton <=
                  capacity);
    unsigned rest = 0, reach = 0, rise = 0, carryBase = 0;
    // Resolve locomotion, load and optional work clips once at upload.
    unsigned hoeReach = 0, catchUp = 0, harvestBase = 0;
    bool stepReady = false;
    double carryEnd = 0;
    std::array<unsigned, 5> stepIndex{};
    unsigned harvestIndex = UINT32_MAX, waterIndex = UINT32_MAX;
    unsigned passingOffset(bool leftFree) const noexcept {
        return rise + (riseSteps + 1) * loaded + (releaseSteps + 1 + unsigned(leftFree)) * skeleton;
    }
    bool canReady = false, returnReady = false, farewellReady = false;
    unsigned farewellRow(bool right, bool low) const noexcept {
        // Run recovery endpoints 41, 62, 83 and the duplicate rest at 84.
        return hoeReach - (low ? (right ? 1u : 2u) : (right ? 23u : 44u))*skeleton;
    }
    unsigned returnOffset(unsigned n) const noexcept {
        return canOffset(plantFrames - 1) + n * skeleton;
    }
    unsigned canOffset(unsigned frame) const noexcept {
        return passingOffset(true) + (1 + frame - canStart) * skeleton;
    }
    // A straight matrix blend collapses the older man's forearm near the
    // half turn. Swing the elbow-to-wrist vector first, then roll about it.
    static bool turnSleeve(float *m, const float *end, const grip::Arm &arm, grip::V elbow, float weight,
                           float &last) {
        using namespace grip;
        const V axisBind = arm.wrist - arm.elbow;
        const V a = axis(m, axisBind), b = axis(end, axisBind);
        V toward = a * (1 - weight) + b * weight;
        toward.z += .06f * weight * (1 - weight);
        const V origin = point(m, arm.elbow);
        float final[16];
        std::memcpy(final, m, 64);
        if (!swing(final, origin, origin, a, b) || !swing(m, origin, elbow, a, toward))
            return false;
        const V n = b * (1.f / std::sqrt(dot(b, b)));
        auto radial = [&](const float *p) { return col(p) - n * dot(col(p), n); };
        const V x = radial(final), y = radial(end);
        if (!(dot(x, x) > .001f && dot(y, y) > .001f))
            return false;
        float angle = std::atan2(dot(n, cross(x, y)), dot(x, y));
        angle = last + std::remainder(angle - last, 6.283185307f);
        last = angle;
        twist(m, elbow, toward, angle * weight);
        return true;
    }
    // Interpolate around the knuckle line, not the wrist. The relative
    // transform encoded by Water is a hinge rotation with no axial travel.
    static bool openFingers(float *dst, const float *palm, const float *closed, float fraction) {
        using namespace grip;
        V n{};
        float trace = 0;
        for (int k : {0, 4, 8}) {
            n = n + cross(col(palm + k), col(closed + k));
            trace += dot(col(palm + k), col(closed + k));
        }
        std::memcpy(dst, palm, 64);
        const float cosine = std::clamp(.5f * (trace - 1.f), -1.f, 1.f);
        if (cosine > .99999f || fraction == 0)
            return true;
        const float sine = .5f * std::sqrt(dot(n, n));
        if (!(sine > .0001f))
            return false;
        n = n * (.5f / sine);
        const V p = col(palm + 12), delta = col(closed + 12) - p;
        const V hinge = p + (delta + cross(n, delta) * (sine / (1 - cosine))) * .5f;
        twist(dst, hinge, n, fraction * std::atan2(sine, cosine));
        return true;
    }
    static bool prepareCan(float *out, const uint8_t *plant, const uint8_t *water, const grip::Fit &fit,
                           bool returning = false) {
        using namespace grip;
        std::array<float, skeleton * 4> end{};
        std::memcpy(end.data(), water, sizeof end);
        float roll = 0;
        for (unsigned k = 0; k < (returning ? returnRows : canSteps + 1); k++) {
            float *row = out + k * skeleton * 4;
            std::memcpy(row, plant + (returning ? 0 : canStart + k) * skeleton * 16, skeleton * 16);
            if (!k && !returning)
                continue;
            for (unsigned side = 0; side < 2; side++) {
                const auto &arm = side ? fit.right : fit.left;
                const auto off = (side ? 14 : 9) * 16;
                auto m = row + off;
                const auto target = end.data() + off;
                if (k == canSteps) {
                    std::memcpy(m, target, 4 * 64);
                    continue;
                }
                const float t = returning ? (k + 1) * .25f : ease(float(k) / canSteps);
                const V oldElbow = point(m, arm.elbow), oldWrist = point(m + 16, arm.wrist);
                const V naturalElbow = oldElbow * (1 - t) + point(target, arm.elbow) * t;
                const V naturalWrist = oldWrist * (1 - t) + point(target + 16, arm.wrist) * t;
                const V seam = point(m + 16, arm.elbow) * (1 - t) + point(target + 16, arm.elbow) * t;
                if (!join(m, m, target, arm.shoulder, t))
                    return false;
                const auto elbow = seam + (point(m, arm.elbow) - naturalElbow);
                if (side) {
                    if (!turnSleeve(m + 16, target + 16, arm, elbow, t, roll))
                        return false;
                } else {
                    if (!join(m + 16, m + 16, target + 16, arm.elbow, t))
                        return false;
                    transform(m + 16, seam, elbow, [](V v) { return v; });
                }
                const auto wrist = point(m + 16, arm.wrist);
                for (int j : {32, 48}) {
                    if (returning && !side && j == 48) {
                        std::memcpy(m + 48, m + 32, 64);
                        continue;
                    }
                    if (side && j == 48) {
                        // Close late on approach and reopen with the release. Express the final
                        // finger pose relative to the moving palm during the reach.
                        float bent[16];
                        std::memcpy(bent, target + 48, sizeof bent);
                        transform(bent, col(target + 44), col(m + 44), [&](V v) {
                            return axis(m + 32, V{dot(v,col(target+32)),dot(v,col(target+36)),dot(v,col(target+40))});
                        });
                        const float curl = returning ? t : ease((float(k)-12.f)/6.f);
                        if (!openFingers(m + 48, m + 32, bent, curl))
                            return false;
                        continue;
                    }
                    if (!join(m + j, m + j, target + j, arm.wrist, t))
                        return false;
                    transform(m + j, naturalWrist, wrist, [](V v) { return v; });
                }
            }
        }
        return true;
    }
    static float ease(float x) {
        x = std::clamp(x, 0.f, 1.f);
        return x * x * (3 - 2 * x);
    }
    // Rotate about the skin seam rather than the origin. Correct the
    // interpolated frame to keep the arm volume during the reach.
    static bool join(float *dst, const float *a, const float *b, grip::V bind, float t) {
        using namespace grip;
        auto mix = [&](V u, V v) { return u * (1 - t) + v * t; };
        V x = mix(col(a), col(b)), y = mix(col(a + 4), col(b + 4)), z = cross(x, y);
        if (!(dot(x, x) > .02f && dot(z, z) > .02f))
            return false;
        x = x * (1.f / std::sqrt(dot(x, x)));
        z = z * (1.f / std::sqrt(dot(z, z)));
        y = cross(z, x);
        V p = mix(point(a, bind), point(b, bind)) - x * bind.x - y * bind.y - z * bind.z;
        const float row[]{x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, p.x, p.y, p.z, 1};
        std::memcpy(dst, row, sizeof row);
        return true;
    }
    // Keep each joint on the arc of its parent. Interpolating all three
    // pivots independently takes the hand on a chord through the sleeve.
    // Save the two chords before writing dst, which can alias a.
    static bool joinArm(float *dst, const float *a, const float *b, const grip::Arm &arm, float t) {
        using namespace grip;
        const V elbow = point(a, arm.elbow) * (1 - t) + point(b, arm.elbow) * t;
        const V wrist = point(a + 16, arm.wrist) * (1 - t) + point(b + 16, arm.wrist) * t;
        if (!join(dst, a, b, arm.shoulder, t) ||
            !join(dst + 16, a + 16, b + 16, arm.elbow, t))
            return false;
        transform(dst + 16, elbow, point(dst, arm.elbow), [](V v) { return v; });
        const V target = point(dst + 16, arm.wrist);
        for (int j : {32, 48}) {
            if (!join(dst + j, a + j, b + j, arm.wrist, t))
                return false;
            transform(dst + j, wrist, target, [](V v) { return v; });
        }
        return true;
    }
    struct Sample {
        unsigned a, b;
        float mix;
        bool canGrip = false;
        bool skeletonOnly = false;
    };
    Sample pickupSample(float time) const noexcept {
        float t = reachSteps * std::clamp((time - .4f) / 3.2f, 0.f, 1.f);
        unsigned part = std::min(reachSteps - 1, unsigned(t));
        unsigned first = reach + part * skeleton;
        return {first, first + skeleton, t - part};
    }
    // A resumed task can first become visible past the common bend.
    // Finish the next authored frame, then catch the ongoing lift in two rows.
    Sample latePickup(float time, float start, Sample normal) const noexcept {
        if (!(start > .4f && start <= 2.4f)) return pickupSample(time);
        if (!catchUp) return normal;
        const unsigned frame = unsigned(std::ceil(start * 30.f));
        const float at = frame / 30.f;
        if (time <= at) return normal;
        const unsigned row = frame < 20 ? frame - 12 : 7;
        const float end = at + std::min(.53f, (3.6f - at) * .30f);
        if (time < end) {
            const unsigned from = harvestBase + frame * skeleton, to = reach + row * skeleton;
            const float u = ease((time-at)/(end-at));
            if (frame < 20) return {from, to, u};
            const unsigned mid = catchUp + (frame < 26 ? 0 : frame < 60 ? 2 : 4) * skeleton;
            const unsigned path[]{from, mid, mid+skeleton, to};
            const auto part = std::min(2u, unsigned(u * 3));
            return {path[part], path[part+1], u * 3 - part};
        }
        const float t = row + (reachSteps-row) * std::clamp((time-end)/(3.6f-end),0.f,1.f);
        return pickupSample(.4f + t * (3.2f/reachSteps));
    }
    // After the hands return to idle, restore its exact subframe.
    static Sample finishDrop(unsigned home, Sample normal, float release) noexcept {
        const float side = float(normal.mix >= .5f);
        constexpr float settle = .986f; // Last 4.9 ms restore the live subframe.
        if (release < settle)
            return {home, side ? normal.b : normal.a, ease((release - .86f) / (settle - .86f))};
        normal.mix += (side - normal.mix) * ease((1 - release) / (1 - settle));
        return normal;
    }
    Sample carryPhase(float phase) const noexcept {
        const double t = phase >= 0 && std::isfinite(phase) ?
                         (phase >= 2.875f ? std::fmod(double(phase), 2.875) : phase) : 0.;
        const unsigned i = std::min(86u, unsigned(t*30));
        const double end = i == 86 ? carryEnd : (i+1)/30.;
        const float u = std::min(1.f, float((t - i/30.) / (end - i/30.)));
        return {carryBase+i*loaded,carryBase+(i+1)*loaded,u};
    }
    static Sample pair(unsigned first, unsigned step, unsigned count, float t) noexcept {
        const auto part = std::min(count - 1, unsigned(t));
        return Sample{first + part * step, first + (part + 1) * step, t - part};
    }
    // Three spans share exact endpoints. Resolve the lift subframe,
    // pass through one stride key, then recover the live gait subframe.
    Sample launchPose(float planted, float lift, float clock, float start, float target) const noexcept {
        // Only a pickup needs the lift. With the box already at chest
        // height use the whole approach to transfer weight to the stride.
        constexpr float launch = .129f;
        const float bend = liftBeforeStride(start);
        const float t = .17f*(1.f-planted);
        // Lift once. A blocked stride can run back to standing, but it
        // must never reverse the lift or take the crate back to the ground.
        if (t==0.f && start>=1.f) return pair(rise, loaded, riseSteps, float(riseSteps));
        if (t < bend) {
            const float elapsed = std::max(t, .18f*(lift-start));
            const float u = start+(1-start)*std::min(1.f,elapsed/bend);
            return pair(rise, loaded, riseSteps, riseSteps*ease(std::max(u,lift)));
        }
        const auto anchor = carryPhase(target);
        const unsigned frame = anchor.mix < .5f ? anchor.a : anchor.b;
        if (t < launch) {
            const float u=(t-bend)/(launch-bend);
            // Give a loaded step a steady middle with short ramps at both
            // ends. A full smoothstep concentrates the stride in two frames.
            const float edge=std::min(u,1.f-u);
            const float ramp=edge<.10f ? 5.f*edge*edge : edge-.05f;
            const float mix=u<.5f ? ramp/.9f : 1.f-ramp/.9f;
            // Join the loaded start continuously even when the last
            // fraction of the lift expires between two publications.
            const float stride = bend==0 ? mix : bend==.052f ? ease(u) :
                                 mix + (ease(u)-mix)*(bend/.052f);
            return {rise + riseSteps*loaded,frame,stride};
        }
        const unsigned index = (frame-carryBase)/loaded;
        const float phase = index == 87 ? float(carryEnd) : index/30.f;
        const float tail = (t-launch)/(.17f-launch);
        const float offset = std::remainder(clock-phase,2.875f);
        // Ease into the moving clock without passing it if the stride stalls.
        // Leave backwards corrections alone and cap stale targets at one normal stride rate.
        const float lead = std::clamp(offset,0.f,1.5f*(.17f-launch)*tail);
        const float time = phase+offset*tail + lead*tail*(1.f-tail);
        return carryPhase(time<0 ? time+2.875f : time);
    }
    Sample interruptedLift(const WorldActor &a, float clock, float planted, float lead, float settle) const noexcept {
        auto pose = launchPose(planted, a.load.rise, clock, a.step.haltAge, a.step.haltTarget);
        const unsigned hold = rise + riseSteps * loaded;
        if (pose.a == hold || pose.b == hold) {
            pose.mix += (float(pose.b == hold)-pose.mix)*settle;
            return pose;
        }
        const bool right = pose.mix >= .5f;
        if (lead < 1) {
            pose.mix += (float(right)-pose.mix)*lead;
            return pose;
        }
        return {right ? pose.b : pose.a, hold, settle};
    }
    static float cropHand(float time) noexcept {
        return 6.f*std::clamp((3.41f-time)/.17f,0.f,1.f);
    }
    Sample select(const WorldActor &a, Sample normal) const noexcept {
        if (!rest)
            return normal;
        if (a.clip == "harvest" && a.load.pickup && a.time > .4f)
            return latePickup(a.time, a.load.lastPhase, normal);
        const auto standing = rise + riseSteps * loaded;
        // The last ordinary pull is complete. Raise both hands on the
        // existing release arc in reverse, before the box becomes visible.
        if (a.clip=="harvest" && a.load.field && a.time>=92.f/30 && a.time<=3.6f) {
            const unsigned drop = standing + loaded;
            if (a.time<3.24f)
                return {harvestBase + 92*skeleton, drop + 6*skeleton,
                        (a.time-92.f/30)/(3.24f-92.f/30)};
            return pair(drop,skeleton,releaseSteps,cropHand(a.time));
        }
        if (a.clip == "carry" && a.load.planted > 0) {
            if (carryEnd && a.step.from==WorldActor::Step::box && a.step.phase>=0 && a.step.phase<=1)
                return launchPose(a.load.planted,a.load.rise,a.time,a.step.phase,a.step.target);
            float step = riseSteps * ease(a.load.rise);
            if (a.load.planted == 1)
                return pair(rise, loaded, riseSteps, step);
            const auto frame = normal.mix < .5f ? normal.a : normal.b;
            return {frame, rise + unsigned(step + .5f) * loaded, ease(a.load.planted)};
        }
        return a.clip == "idle" ? releasePose(a,normal) : normal;
    }
    Sample releasePose(const WorldActor &a, Sample normal) const noexcept {
        const auto standing = rise + riseSteps * loaded;
        if (a.load.release > 0 && a.load.release < 1) {
            float t = a.load.release;
            if (t < .34f) {
                unsigned k = unsigned(std::clamp(a.load.lastPhase * 30.f + .5f, 0.f, 87.f));
                if (carryEnd) {
                    // Carry_Crate ends on a short interval. Match the live
                    // sampler even on a half-key and at the loop boundary.
                    if (a.step.halt==WorldActor::Step::box)
                        return interruptedLift(a,a.load.lastPhase,a.load.planted,t/crateLead,crateSettle(t));
                    auto pose = carryPhase(a.load.lastPhase);
                    const bool right = pose.mix >= .5f;
                    k = ((right ? pose.b : pose.a)-carryBase)/loaded;
                    if (t < crateLead && !a.load.planted) {
                        pose.mix += (float(right)-pose.mix)*(t/crateLead);
                        return pose;
                    }
                }
                const float planted = ease(a.load.planted);
                return {carryBase + k * loaded, standing, planted + (1 - planted) * crateSettle(t)};
            }
            auto drop = standing + loaded;
            if (t < .86f)
                return pair(drop, skeleton, releaseSteps, releaseSteps * (t - .34f) / .52f);
            return finishDrop(drop + releaseSteps * skeleton, normal, t);
        }
        return normal;
    }
    unsigned offset(const ActorClip &clip, unsigned layer, unsigned frame) const noexcept {
        if (hoeReach && clip.name == "Run") {
            if (layer == 4) return farewellReady ? rest : hoeReach - skeleton;
            if (farewellReady && layer && frame==20) frame=0;
        }
        if (rest && layer == 4 && clip.name == "Walk_Skip")
            return rest;
        return clip.baseFloat4 +
               (layer * clip.frames + frame) * unsigned(clip.bones.size() + clip.attachments.size()) * 4;
    }
    // After the stride and sleeve passes, the three Run recovery loops
    // have matching endpoints. Keep their first keys and the shared rest.
    void prepareFarewell(std::string_view model, const ActorPackage &asset, const ActorUpload &upload,
                         std::vector<float> &run) noexcept {
        using namespace grip;
        constexpr unsigned width=skeleton*4;
        if (!stepReady || !hoeReach || !rest || farewellReady || run.size()!=105*width ||
            !asset.neckPivot[3] || asset.lookJoints!=std::array<Uint32,4>{4,5,6,7}) return;
        const auto &slices=upload.matrices.slices;
        const auto id=stepIndex[0], walk=stepIndex[1], sprint=stepIndex[2];
        if (id>=slices.size() || walk>=slices.size() || sprint>=slices.size() || sprint>=asset.clips.size() ||
            hoeReach!=asset.clips[sprint].baseFloat4+85*skeleton ||
            !slices[id].data || slices[id].length!=115*width*sizeof(float) ||
            !slices[walk].data || slices[walk].length!=440*width*sizeof(float) ||
            slices[sprint].data!=reinterpret_cast<const uint8_t*>(run.data()) ||
            std::memcmp(run.data()+84*width,slices[walk].data+352*width*sizeof(float),width*sizeof(float))) return;
        const auto &bones=asset.clips[sprint].bones;
        if (bones.size()!=28 || bones[1]!="mixamorigSpine" || bones[2]!="mixamorigSpine1" ||
            bones[3]!="mixamorigSpine2" || bones[8]!="mixamorigLeftShoulder") return;
        for (unsigned l=1;l<4;l++) {
            const float *p=run.data()+21*l*width;
            for (unsigned j=0;j<width;j++) if (!(std::abs(p[j]-p[20*width+j])<=.0000004f)) return;
        }
        const auto fit=std::find_if(std::begin(fits),std::end(fits),[&](const auto &f){return f.model==model;});
        if (fit==std::end(fits)) return;
        // Transfer the idle turn to bones without moving the feet.
        std::array<float,4*width> staged;
        const V neck=col(asset.neckPivot.data());
        for (bool right : {false,true}) for (bool low : {false,true}) {
            float *row=staged.data()+(2*unsigned(low)+unsigned(right))*width;
            std::memcpy(row,slices[id].data+52*width*sizeof(float),width*sizeof(float));
            const V pivot=point(row+4*16,neck), waist{pivot.x,.58f*pivot.y,pivot.z};
            const float side=right ? 1.f : -1.f;
            for (unsigned j=1;j<=7;++j) {
                auto *m=row+16*j;
                if (j>=4) {
                    const float w=j==4 ? .46f : 1.f;
                    twist(m,pivot,{1,0,0},w*(low ? .106f : -.035f));
                    twist(m,pivot,{0,1,0},w*.44f*side);
                }
                twist(m,waist,{0,1,0},(j<3 ? .045f : .10f)*side);
            }
            // Keep each sleeve connected from clavicle to wrist. The arm
            // hangs down as the shoulder follows the upper body.
            for (unsigned j : {9u,14u}) {
                const auto &arm=j==9 ? fit->left : fit->right;
                auto *upper=row+16*j;
                const V shoulder=point(upper,arm.shoulder);
                const V wrist=point(upper+16,arm.wrist);
                const V before=point(upper-16,arm.shoulder);
                twist(upper-16,waist,{0,1,0},.10f*side);
                const V delta=point(upper-16,arm.shoulder)-before;
                const V axis=wrist-shoulder;
                for (int k=0;k<4;k++)
                    if (!swing(upper+16*k,shoulder,shoulder+delta,axis,axis-delta)) return;
            }
        }
        for (bool right : {false,true}) for (bool low : {false,true}) {
            float *dst=run.data()+(farewellRow(right,low)-asset.clips[sprint].baseFloat4)*4;
            std::memcpy(dst,staged.data()+(2*unsigned(low)+unsigned(right))*width,width*sizeof(float));
        }
        farewellReady=true;
    }
    bool build(std::string_view model, const ActorPackage &asset, ActorUpload &source,
               std::vector<float> &storage) {
        using namespace grip;
        const Fit *fit = nullptr;
        for (auto &f : fits)
            if (f.model == model)
                fit = &f;
        const size_t count = asset.clips.size();
        if (!fit || source.matrices.slices.size() < count)
            return false;
        size_t walk = count, harvest = count, carry = count, idle = count;
        for (size_t i = 0; i < count; i++) {
            const auto &c = asset.clips[i];
            if (c.name == "Walk_Skip")
                walk = i;
            if (c.name == "Idle")
                idle = i;
            if (c.name == "Harvest")
                harvest = i;
            if (c.name == "Carry_Crate")
                carry = i;
        }
        if (walk == count || harvest == count || carry == count || idle == count)
            return false;
        const auto &wc = asset.clips[walk];
        auto valid = [&](size_t i, unsigned frames, unsigned layers, unsigned size) {
            const auto &c = asset.clips[i];
            const auto &s = source.matrices.slices[i];
            return c.bones == wc.bones && c.frames == frames && c.layers == layers &&
                   c.bones.size() + c.attachments.size() == size / 4 && s.data &&
                   s.length == size * 16 * frames * layers;
        };
        if (wc.bones.size() != 28 || !valid(walk, 88, 5, skeleton) || !valid(harvest, 109, 1, skeleton) ||
            !valid(carry, 88, 1, loaded) || !valid(idle, 115, 1, skeleton))
            return false;
        auto &dst = source.matrices.slices[walk];
        auto last = dst.data + 352 * skeleton * 16;
        for (unsigned k = 1; k < 88; ++k)
            if (std::memcmp(last, last + k * skeleton * 16, skeleton * 16))
                return false;
        // The stride pass usually owns this slice already. Reuse its allocation
        // and restore the duplicate rows if a joint cannot be interpolated.
        const bool reuse = dst.data == reinterpret_cast<const uint8_t *>(storage.data());
        if (reuse && storage.size() * sizeof(float) != dst.length)
            return false;
        if (!reuse) {
            storage.resize(dst.length / sizeof(float));
            std::memcpy(storage.data(), dst.data, 353 * skeleton * 16);
        }
        struct Rollback {
            float *rest;
            ~Rollback() {
                if (rest)
                    for (unsigned i = 1; i < 88; ++i)
                        std::memcpy(rest + i * skeleton * 4, rest, skeleton * 16);
            }
        } rollback{reuse ? storage.data() + 352 * skeleton * 4 : nullptr};
        auto rows = storage.data() + 353 * skeleton * 4;
        auto stands = rows + (reachSteps + 1) * skeleton * 4;
        std::array<float, loaded * 4> ref{}, v{};
        std::memcpy(ref.data(), source.matrices.slices[carry].data + 18 * loaded * 16, sizeof ref);
        auto shoulders = [&](const float *m) {
            return (point(m + 9 * 16, fit->left.shoulder) + point(m + 14 * 16, fit->right.shoulder)) * .5f;
        };
        const V origin = shoulders(ref.data());
        const float pitch = model == "youngMale" ? .31f : model == "olderMale" ? .04f : .22f;
        const float c = std::cos(pitch), s = std::sin(pitch);
        auto harvestFrame = [&](float *row, unsigned frame) {
            std::memcpy(row, source.matrices.slices[harvest].data + frame * skeleton * 16, skeleton * 16);
        };
        auto support = [&](float *row, const float *pose) {
            V target = shoulders(pose);
            for (unsigned k = 0; k < 37; k++) {
                bool follows = (k >= 9 && k <= 12) || (k >= 14 && k <= 17) || k >= 28;
                auto joint = row + k * 16;
                std::memcpy(joint, (follows ? ref.data() : pose) + k * 16, 64);
                if (follows)
                    transform(joint, origin, target,
                              [&](V a) { return V{a.x, c * a.y + s * a.z, c * a.z - s * a.y}; });
            }
        };
        // Ease into the existing bend, take the weight, then start to
        // rise. The crate is drawn only once the real carry clip owns it.
        for (unsigned k = 0; k <= reachSteps; k++) {
            float *row = rows + k * skeleton * 4;
            float h = k <= 12 ? 12.f + k : 24 - 8 * ease((k - 12.f) / 12);
            harvestFrame(row, unsigned(h));
            if (h > unsigned(h)) {
                harvestFrame(v.data(), unsigned(h) + 1);
                for (unsigned j = 0; j < skeleton * 4; ++j)
                    row[j] += (v[j] - row[j]) * (h - unsigned(h));
            }
            support(v.data(), row);
            float amount = ease(k / 18.f);
            for (int side : {0, 1}) {
                const auto &arm = side ? fit->right : fit->left;
                auto off = (side ? 14 : 9) * 16;
                if (amount == 1)
                    std::memcpy(row + off, v.data() + off, 4 * 64);
                else if (amount > 0 && !joinArm(row + off, row + off, v.data() + off, arm, amount))
                    return false;
                // The straight path to the box cuts through the side knot.
                // Keep both the initial reach and the closed grasp unchanged.
                if (!side && model == "olderFemale" && amount > 0 && amount < 1)
                    stride::passOutside(row + off, point(row + off, arm.shoulder),
                                        .22f * amount * (1.f - amount));
            }
        }
        for (unsigned k = 0; k <= riseSteps; k++) {
            harvestFrame(v.data(), 16 - k);
            support(stands + k * loaded * 4, v.data());
        }
        // Return the empty hands to Idle after releasing the box. Only
        // skeletal matrices are sampled once the carry clip is gone.
        float *putting = stands + (riseSteps + 1) * loaded * 4;
        std::array<float, skeleton * 4> home{};
        std::memcpy(home.data(), source.matrices.slices[idle].data, sizeof home);
        const auto *hold = stands + riseSteps * loaded * 4;
        for (unsigned k = 0; k <= releaseSteps; ++k) {
            float *row = putting + k * skeleton * 4;
            if (k == 0 || k == releaseSteps) {
                std::memcpy(row, k ? home.data() : hold, sizeof home);
                continue;
            }
            float t = ease(float(k) / releaseSteps);
            for (unsigned j = 0; j < skeleton * 4; ++j)
                row[j] = hold[j] + (home[j] - hold[j]) * t;
            for (int side : {0, 1}) {
                const auto &arm = side ? fit->right : fit->left;
                auto off = (side ? 14 : 9) * 16;
                if (!joinArm(row + off, hold + off, home.data() + off, arm, t))
                    return false;
            }
        }
        // Mid-stride clearance without a second arm swing. Keep the hips,
        // shoulders and feet from the passing pose, then place each relaxed
        // arm as a rigid chain at its own live shoulder.
        auto passing = putting + (releaseSteps + 1) * skeleton * 4;
        for (unsigned side = 0; side < 2; ++side) {
            const unsigned frame = side ? 24 : 4;
            const float *step = storage.data() + (2 * wc.frames + frame) * skeleton * 4;
            float *row = passing + side * skeleton * 4;
            std::memcpy(row, step, skeleton * 16);
            for (unsigned first : {9u, 14u}) {
                const auto pivot = first == 9 ? fit->left.shoulder : fit->right.shoulder;
                const auto delta = point(step + first * 16, pivot) - point(home.data() + first * 16, pivot);
                for (unsigned j = first; j < first + 4; ++j) {
                    auto m = row + j * 16;
                    std::memcpy(m, home.data() + j * 16, 64);
                    m[12] += delta.x;
                    m[13] += delta.y;
                    m[14] += delta.z;
                }
            }
        }
        rollback.rest = nullptr;
        const auto &box = asset.clips[carry];
        carryBase = box.baseFloat4;
        carryEnd = box.loop && box.duration == 2.875 && box.times.size() == 88 &&
                   box.times.back() > 86./30 && box.times.back() <= box.duration ? box.times.back() : 0.;
        for (unsigned i = 0; carryEnd && i < 87; ++i)
            if (box.times[i] != double(i)/30) carryEnd = 0;
        harvestBase = asset.clips[harvest].baseFloat4;
        rest = wc.baseFloat4 + 352 * skeleton;
        reach = rest + skeleton;
        rise = reach + (reachSteps + 1) * skeleton;
        dst.data = reinterpret_cast<const uint8_t *>(storage.data());
        size_t run = count, alert = count, plant = count, water = count;
        for (size_t i = 0; i < count; ++i) {
            if (asset.clips[i].name == "Plant")
                plant = i;
            if (asset.clips[i].name == "Water")
                water = i;
            if (asset.clips[i].name == "Run")
                run = i;
            if (asset.clips[i].name == "Alert")
                alert = i;
        }
        if (plant < count && water < count && valid(plant, plantFrames, 1, skeleton) && valid(water, 104, 1, 34 * 4))
            canReady = prepareCan(passing + 2 * skeleton * 4, source.matrices.slices[plant].data,
                                  source.matrices.slices[water].data, *fit);
        // Three unused rows between the can reach and the seed handoff.
        // Swing back to the relaxed elbows before starting the next step.
        if (canReady)
            returnReady = prepareCan(passing + (3 + canSteps) * skeleton * 4, last,
                                     source.matrices.slices[water].data + 103 * 34 * 64, *fit, true);
        if (run < count && alert < count && valid(run, 21, 5, skeleton) && valid(alert, 123, 1, skeleton)) {
            harvestIndex = unsigned(harvest);
            if (returnReady)
                waterIndex = unsigned(water);
            stepIndex = {unsigned(idle), unsigned(walk), unsigned(run), unsigned(alert), unsigned(carry)};
            stepReady = std::all_of(stepIndex.begin(), stepIndex.end(), [&](unsigned i) {
                const auto &c = asset.clips[i];
                return c.loop && c.times.size() == c.frames && c.times.front() == 0;
            });
        }
        return true;
    }
};
} // namespace wild::acting
