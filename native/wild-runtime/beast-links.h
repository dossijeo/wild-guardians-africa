#pragma once
#include "motion/animal-draw.h"
#include <memory>
#include <optional>
#include <variant>

namespace wild::acting {
// Render-only. The canonical batch stays untouched for hits and physical owners.
// Replace its upload only during a link, a bend or an active waiting pose.
class BeastLinks {
    using Joint = motion::JointMatrix;
    using Batch = motion::PaletteBatch;
    enum class Clip : unsigned char { none, walk, run, slash, charge, combo, second };
    static constexpr std::string_view names[]{"",
                                              "Walking",
                                              "Running",
                                              "Right_Hand_Sword_Slash",
                                              "Charged_Upward_Slash",
                                              "Weapon_Combo",
                                              "Weapon_Combo_2"};
    static Clip identify(std::string_view name) noexcept {
        name = motion::actionName(name);
        for (unsigned i = 1; i < 7; i++)
            if (names[i] == name)
                return Clip(i);
        return Clip::none;
    }
    static bool attack(Clip c) noexcept { return c >= Clip::slash; }
    struct Key {
        Clip clip{};
        float phase = 0;
        Inclination head{}, chest{};
        float relax = 0, brace = 0, settle = 0, heading = 0, close = 0, lead = 0, drag = 0;
        bool step = false, wrapped = false, paw = false, half = false;
    };
    struct Slot {
        uint64_t id = 0;
        unsigned species = 0;
        State stance = State::none;
        Key last{}, from{};
        unsigned cached = 0;
        float pending = 0;
        float lookTurn = 0, turn = 0, corner = 0, x = 0, z = 0;
        double stalled = -1, arrivalUntil = -1, at = 0, since = 0, still = -1, start = 0, span = 0;
        unsigned seen = 0;
        bool clothOnly = false, pivot = false, rising = false;
    };
    std::array<Slot, 128> slots{};
    // Joint indices and inverse-bind pivot are immutable for this resident
    // asset. A weak owner cannot keep a motion pack loaded after eviction.
    using Resident = std::shared_ptr<const motion::AnimalMotion>;
    // Only the bind-space pivot and membership survive across frames.
    // The world-space pivot still comes from the displayed joint below.
    struct Turn {
        std::array<uint8_t, 80> indices{};
        size_t index = 0, size = 0;
        double px = 0, py = 0, pz = 0;
        bool prepare(const animation::MotionAsset &asset, bool horns) noexcept {
            const auto &names = asset.jointNames;
            const auto it = std::find(names.begin(), names.end(), horns ? "Head" : "Spine1");
            if (it == names.end() || names.size() > indices.size() || names.size() != asset.rig.jointCount())
                return false;
            const auto &rig = asset.rig;
            const int pivot = int(rig.joints()[it - names.begin()].node);
            index = size_t(it - names.begin());
            const auto &b = rig.joints()[index].inverseBind.v;
            auto det = [](double a, double b, double c, double d, double e, double f, double g, double h,
                          double i) {
                return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
            };
            const auto denom = det(b[0], b[1], b[2], b[4], b[5], b[6], b[8], b[9], b[10]);
            if (!(std::abs(denom) > 1.e-14))
                return false;
            px = -det(b[12], b[13], b[14], b[4], b[5], b[6], b[8], b[9], b[10]) / denom;
            py = -det(b[0], b[1], b[2], b[12], b[13], b[14], b[8], b[9], b[10]) / denom;
            pz = -det(b[0], b[1], b[2], b[4], b[5], b[6], b[12], b[13], b[14]) / denom;
            if (horns) {
                const auto top = std::find(names.begin(), names.end(), "Head_top");
                if (top == names.end()) return false;
                indices[0] = uint8_t(index);
                indices[1] = uint8_t(top - names.begin());
                size = 2;
            } else {
                for (size_t j = 0; j < names.size(); ++j) {
                    int n = int(rig.joints()[j].node);
                    while (n >= 0 && n != pivot)
                        n = rig.nodes()[n].parent;
                    if (n >= 0) indices[size++] = uint8_t(j);
                }
            }
            return size != 0;
        }
    };
    struct RigCache {
        std::array<Turn, 2> turns{};
        std::weak_ptr<const motion::AnimalMotion> owner;
        std::optional<HeadChain> chain;
        bool legsReady = false, upperReady = false;
        std::array<size_t, 2> offsets{};
        const HeadChain &get(const Resident &resident) noexcept {
            if (!chain || owner.lock() != resident) {
                owner = resident;
                chain.emplace(resident->asset);
                turns[0].size = turns[1].size = 0;
                legsReady = upperReady = false;
                offsets = {};
            }
            return *chain;
        }
    };
    std::array<RigCache, 5> rigs{};
    // Two locomotion seams across 257 bones in the current five rigs.
    // Store only local differences. Keep world poses and support per actor.
    using Delta = std::array<double, 10>;
    std::array<Delta, 544> seams{};
    size_t used = 0;
    // A frozen local source per slot, independent of world position and terrain.
    // Keep it outside Slot so that retiring an id only invalidates its count.
    using Packed = std::array<float, 10>;
    using Anchor = std::array<Packed, 96>;
    // A waiting or stranded warthog holds a stable lower body. Reuse
    // the supported body only while all foot heights still match. Head
    // and chest reactions continue to use their normal clocks.
    struct HeldBody {
        std::weak_ptr<const motion::AnimalMotion> owner;
        std::array<Joint, 21> body;
        std::array<double, 3> origin{};
        struct Probe { float x, z; double height; };
        std::array<Probe, 17> probes;
        float x = 0, z = 0;
        float yaw = 0, phase = 0, brace = 0, close = 0;
        bool walking = false;
    };
    // A settled body and an interrupted blend are mutually exclusive.
    // Reuse the slot's frozen-source storage instead of limiting the herd.
    static_assert(sizeof(HeldBody) <= sizeof(Anchor));
    std::array<std::variant<Anchor, HeldBody>, 128> poses{};
    unsigned generation = 0;
    Batch staging{128, 128 * 80, 0};
    std::array<motion::Transform, 96> local{}, target{};
    std::array<motion::Matrix, 96> world{}, lion{};
    std::array<Joint, 80> joints{};
    static unsigned species(std::string_view m) noexcept {
        return m == "lion"      ? 1
               : m == "hyena"   ? 2
               : m == "warthog" ? 3
               : m == "buffalo" ? 4
               : m == "rhino"   ? 5
                                : 0;
    }
    static double duration(Clip clip, unsigned kind) noexcept {
        // Short slash first, long preparation on a combo. Heavy animals
        // take a little longer to transfer weight to the next support.
        const double extra = kind == 5 ? .035 : kind == 4 ? .024 : kind == 1 ? .013 : 0.;
        return (clip == Clip::slash ? .115 : clip == Clip::charge ? .155 : attack(clip) ? .175 : .16) + extra;
    }
    static Inclination inclination(Slot &s, const WorldActor &actor, double now) {
        if (actor.stance != s.stance) {
            s.since = now;
            s.stance = actor.stance;
        }
        const bool still = s.stance == State::pause && actor.clip == "walk" && actor.time == 0;
        if (!still)
            s.still = -1;
        else if (s.still < 0)
            s.still = now;
        if (now - s.since < 2.5)
            return reaction(s.stance, actor.model, s.id, now - s.since);
        return still ? watch(actor.model, s.id, now - s.still) : Inclination{};
    }
    static double progress(const Slot &s) noexcept {
        if (!s.span) return 1.;
        const double elapsed =
            attack(s.last.clip) ? std::max(s.at - s.start, double(s.last.phase)) : s.at - s.start;
        const double u = std::clamp(elapsed / s.span, 0., 1.);
        return u * u * (3 - 2 * u);
    }
    static bool turningRetreat(const Slot &s) noexcept {
        return s.span && s.last.clip==Clip::run && s.turn!=0 &&
               (s.from.clip==Clip::walk || attack(s.from.clip));
    }
    static double bearing(const Slot &s, double w) noexcept {
        if (s.last.clip==Clip::slash && s.turn && s.span && s.species==4 && s.from.clip==Clip::walk) {
            // Complete the turn before the swinging hoof lands.
            const double left=std::max(0.,1.-std::max(s.at-s.start,double(s.last.phase))/.045);
            return 1.-left*left;
        }
        if (turningRetreat(s) && !s.last.half && s.from.clip==Clip::walk && std::abs(s.turn)>.72f) {
            // Distribute a wide turn across the stride instead of putting
            // peak angular speed at the same instant as peak leg swing.
            const double t=std::clamp((s.at-s.start)/s.span,0.,1.);
            return w + .75 * std::min(1., (std::abs(s.turn)-.72f)*1.25) * (t-w);
        }
        return w;
    }
    static float retreatLook(const Slot &s, double w) noexcept {
        if (!s.span || !s.lookTurn) return 0;
        // The neck anticipates the reversal, then absorbs the fastest
        // part of the hip turn. Both endpoints retain the authored aim.
        const double t=std::clamp((s.at-s.start)/s.span,0.,1.);
        return float((w-t)*s.lookTurn);
    }
    static void hold(Slot &s, float w, float orientation, float look) noexcept {
        if (w >= 1.f) {
            s.from = s.last;
            s.cached = 0;
            s.pending = 0;
            return;
        }
        // Fold the previous target into the frozen source once, even if a
        // new interruption arrives every other frame.
        s.pending = w;
        auto blend = [w](Inclination a, Inclination b) {
            return Inclination{a.pitch+w*(b.pitch-a.pitch), a.yaw+w*(b.yaw-a.yaw), a.roll+w*(b.roll-a.roll)};
        };
        auto key = w > 0 ? s.last : s.from;
        key.head = blend(s.from.head,s.last.head);
        key.head.yaw += look;
        key.chest = blend(s.from.chest,s.last.chest);
        key.lead = s.from.lead + w*(s.last.lead-s.from.lead);
        key.drag = s.from.drag + w*(s.last.drag-s.from.drag);
        key.heading = s.last.heading + (1-orientation)*s.turn;
        s.from = key;
    }
    static constexpr float runWindow = .0625f;
    static constexpr float walkWindow = .084f;
    static float gaitLead(float t, float cap, bool running=false) noexcept {
        // The pad ends at 1/48 s. Ease in more gently under the loaded
        // running foot and release by the third half-key.
        const float u=std::max(0.f,1.f-t/(running ? .032f : .018f));
        const float v=std::max(0.f,1.f-t/(running ? runWindow : walkWindow));
        return cap*(1-u*u*u*u)*v*v;
    }
    template <class Frame>
    bool observe(Slot &s, const WorldActor &actor, double now, const Frame &frame, double ground) noexcept {
        const Clip clip = identify(actor.clip);
        const auto kind = species(actor.model);
        if (!kind || clip == Clip::none) {
            s = {};
            return false;
        }
        // Three 40 ms publications can subtract to slightly more than
        // 120 ms at a later clock origin. Retain the inclusive boundary.
        if (!s.id || s.species != kind || now < s.at || now - s.at > .1200001) {
            // A missed frame invalidates velocity and links. A continuous
            // stationary wait still shares its two clocks with AnimalDraw.
            const bool waiting = s.id == actor.sampleId && s.species == kind && now > s.at &&
                                 s.still >= 0 && s.stance == State::pause && actor.stance == State::pause &&
                                 clip == Clip::walk && actor.time == 0;
            // A missed draw can also span an unchanged retreat. Keep only
            // the stall clock, never an old blend or motion derivative.
            const bool heldExit = s.id == actor.sampleId && s.species == kind && now > s.at &&
                                  s.stalled >= 0 && clip == Clip::run && s.last.clip == clip &&
                                  actor.stance == State::leave && s.stance == actor.stance &&
                                  actor.x == s.x && actor.z == s.z && actor.yaw == s.last.heading &&
                                  (actor.gaitSample >= 0 ? actor.gaitSample : actor.time) == s.last.phase;
            const double stalled = heldExit ? s.stalled : -1.;
            const double since = waiting || heldExit ? s.since : now;
            const double still = waiting ? s.still : -1.;
            s = {};
            s.id = actor.sampleId;
            s.species = kind;
            s.since = since;
            s.stalled = stalled;
            if (heldExit) s.stance = State::leave;
            if (waiting) {
                s.stance = State::pause;
                s.still = still;
            }
        }
        const bool wasStill = s.still >= 0;
        const bool paused = wasStill && (s.at - s.still >= .19 || (s.start > 0 && s.start == s.still));
        const auto previousStance = s.stance;
        const bool arriving = s.stance == State::enter && actor.stance == State::pause;
        const bool travelling = s.stance == State::none && actor.stance == State::none;
        Key key{clip, actor.time, inclination(s, actor, now)};
        key.heading = actor.yaw;
        if (s.last.half && s.span && clip==Clip::run && s.last.clip==clip && actor.stance==State::leave) {
            if (actor.halfExit) key.heading=s.last.heading;
            key.half=true;
        }
        if (arriving && s.last.clip == Clip::run && clip == Clip::walk)
            s.arrivalUntil = now + .18;
        const bool cyclic = !attack(clip) && !(actor.stance == State::pause && now < s.arrivalUntil);
        if (cyclic && actor.gaitSample >= 0)
            key.phase = actor.gaitSample;
        // Half a 24 Hz key is held near the seam on these three rigs.
        // Leave the published phase intact for attack and stop decisions.
        const bool steady = travelling || (clip==Clip::run && actor.stance==previousStance &&
                                             (actor.stance==State::enter || actor.stance==State::leave));
        const bool padded = (kind==1 || kind>=4) && steady && cyclic;
        const float window=clip==Clip::run ? runWindow : walkWindow;
        if (padded && s.last.clip==clip && key.phase<window) {
            if (s.last.phase<window) key.wrapped=s.last.wrapped && key.phase>=s.last.phase;
            else if (s.last.phase>.55f) {
                const double dt=now-s.at;
                const double advance=animation::actionDuration(actor.model,names[unsigned(clip)])-s.last.phase+key.phase;
                key.wrapped=dt>0 && advance>=0 && advance<=dt+.0001;
            }
        }
        if (cyclic && key.phase > .55f) {
            const double end = animation::actionDuration(actor.model, names[unsigned(clip)]);
            key.wrapped=padded && clip==Clip::walk && end>key.phase && end-key.phase<walkWindow;
            const double remaining=end-key.phase+(key.wrapped ? gaitLead(float(end-key.phase),.009f) : 0.f);
            const double width = clip == Clip::walk ? .15 : .088;
            const double u =
                std::clamp(1. - (remaining - (clip == Clip::run ? .025 : 0.)) / width, 0., 1.);
            key.close = float(u * u * (3 - 2 * u));
        }
        // Carry the left paw through zero only on a continuing lion stride.
        // An isolated Walking 0 is also the neutral pose used by a stopped animal.
        if (kind==1 && travelling && cyclic && clip==Clip::walk && s.last.clip==clip) {
            if (key.phase<.140f && s.last.paw) {
                const double step=key.phase-s.last.phase;
                key.paw=step<0 ? key.wrapped : step<=now-s.at+.0001;
            }
            else if (key.close>0 && key.phase>.55f) {
                const double dt=now-s.at;
                const double advance=key.phase-s.last.phase;
                key.paw=(advance==0 && s.last.paw) || (advance>0 && advance<=dt+.0001);
            }
        }
        if (s.still >= 0) {
            const double age = now - s.still;
            // Keep the arrival stop intact. Stagger the two leg adjustments by identity.
            if (kind == 3) {
                // Adjacent arrivals otherwise move only 13 ms apart. Permute
                // the same 13 delays so neighbours separate by at least 65 ms.
                const auto beat = (5 * (s.id % 13) + 2) % 13;
                const double t = std::clamp((age - .25 - .013 * beat) / .58, 0., 1.);
                key.settle = float(t);
                // Choose once per stop. On a mild bank the first landing
                // must be uphill to support the second step.
                if (t > 0 && t < 1) {
                    if (s.last.settle > 0) {
                        key.step = s.last.step;
                    } else {
                        try {
                            const double x = frame.heightAt(actor.x + .25f, actor.z) - ground;
                            const double z = frame.heightAt(actor.x, actor.z + .25f) - ground;
                            const double rise2 = x*x + z*z;
                            key.step = rise2 <= .00625*.00625 ||
                                       (rise2 <= .015*.015 &&
                                        x*std::cos(actor.yaw) - z*std::sin(actor.yaw) <= 0);
                        } catch (...) {
                            // Optional samples can fall outside the visible tile.
                        }
                    }
                }
            }
            const double lag = kind == 2 ? .09 : kind >= 4 ? .19 : .14;
            const auto glance = watch(actor.model, s.id, age - lag);
            key.chest = {.31f * glance.pitch, .32f * glance.yaw, .22f * glance.roll};
        }
        const auto prev = s.last.clip;
        // A new route can reverse the heading on its first moving frame.
        // Leave the origin, stationary turns and attack aim authoritative.
        const float dx = actor.x - s.x, dz = actor.z - s.z;
        const float distance2 = dx*dx + dz*dz;
        // A retreat can sit on one Running sample for seconds. Fold only
        // the airborne chain towards rest after a sustained route stall.
        if (kind == 3 && clip == Clip::run && actor.stance == State::leave &&
            ((prev == clip && previousStance == actor.stance) || (prev == Clip::none && s.stalled >= 0))) {
            const bool held = prev == Clip::none || (distance2 == 0 && key.phase == s.last.phase &&
                                                      key.heading == s.last.heading);
            if (!held) s.stalled = -1;
            else if (s.stalled < 0) s.stalled = s.at;
            const double age = s.stalled < 0 ? 0 : now - s.stalled;
            if (age > .2400001) {
                // Running has asymmetric swing arcs. Taper before either
                // crossing so the supporting leg keeps its authored weight.
                const bool right = key.phase < .36f;
                const float begin = right ? .18f : .415f, end = right ? .34f : .665f;
                const float ramp = std::clamp(std::min(key.phase-begin,end-key.phase)/.05f,0.f,1.f);
                const float t = float(std::min(1., (age-.24)/.42));
                key.brace = right ? ramp*t : -ramp*t;
                key.relax = t;
                // Once the retreat duck has finished, let the snout test
                // the air on an individual rhythm, even on a cached body.
                if (age > 1.1) key.head = watch(actor.model, s.id, age + 1.55);
            } else if (s.last.brace || s.last.relax) {
                // Let the hands catch up after the hoof has left the ground.
                key.relax = std::max(0.f,s.last.relax-float((now-s.at)/.24));
                if (key.relax < .000001f) key.relax = 0;
                if (key.relax && s.at - s.since > 1.1 && s.last.relax > 0) {
                    const float f = key.relax / s.last.relax;
                    key.head = {s.last.head.pitch*f, s.last.head.yaw*f, s.last.head.roll*f};
                }
                const float release = float((now-s.at)/.08);
                key.brace = std::copysign(std::max(0.f,std::abs(s.last.brace)-release),s.last.brace);
            }
        } else s.stalled = -1;
        s.x = actor.x;
        s.z = actor.z;
        const double dt = now - s.at;
        const float residual = s.corner;
        // A coalesced publication can omit the stationary walk key between
        // a strike and the next route. Spend just one walking step of yaw.
        const bool retarget = travelling && attack(prev) && clip == Clip::walk && distance2 > .000001f;
        if ((retarget || (clip == prev && !attack(clip) && previousStance == actor.stance)) &&
            distance2 < 1.f && (s.corner || distance2 > .000001f) && dt > 0) {
            // Limit the adjustment to boar and buffalo retreat strides.
            // Share the excess yaw between the first two moving samples.
            // Resume the original arc on the next advancing sample, even
            // if the new route bends again. Paused draws keep the pose.
            const bool exit = clip == Clip::run && actor.stance == State::leave && !s.span &&
                              (kind == 3 || kind == 4);
            if (exit) s.corner = std::clamp(s.corner, -2.2f, 2.2f);
            const float arc = std::remainder(s.last.heading + s.corner - key.heading, 6.2831853f);
            const float limit = float(dt * (clip == Clip::run ? 15. : 11.));
            // Preserve a near half-turn until it decays below the normal cap.
            // A boar may enter Running stationary after striking. Preserve
            // the full reversal when the first stride arrives one tick later.
            const bool delayed = kind == 3 && clip == Clip::run && actor.stance == State::leave &&
                                 s.span && s.at == s.start && !s.turn && !s.corner && attack(s.from.clip) &&
                                 dt <= .05 && std::abs(arc) > 2.6f &&
                                 dx*std::sin(key.heading)+dz*std::cos(key.heading) > .996f*std::sqrt(distance2);
            const float cap = (retarget || delayed) ? 3.141593f : std::max(2.2f, std::abs(s.corner));
            const float remaining = arc - std::clamp(arc, -limit, limit);
            s.corner = std::clamp(remaining, -cap, cap);
            if (exit && remaining != s.corner) {
                // Ease in only above half a radian of excess.
                const float extra = std::abs(remaining) - cap;
                if (extra > .5f)
                    s.corner += std::copysign(std::min(extra * .5f, 2.f * (extra - .5f)), remaining);
            }
        } else if (dt != 0 || clip != prev || previousStance != actor.stance ||
                   distance2 != 0 || key.heading != s.last.heading) {
            s.corner = 0;
        }
        // Follow a sustained bend with the neck, leaving the feet on their sampled path.
        // Never infer a curve from an attack, a scripted glance or a discontinuous heading.
        if (travelling && prev == clip && !attack(clip)) {
            const double dt = now - s.at;
            const float arc = std::remainder(key.heading - s.last.heading, 6.2831853f);
            if (dt == 0 && arc == 0) {
                key.lead = s.last.lead;
                key.drag = s.last.drag;
            } else if (dt > 0 && std::abs(arc) < .48f && (arc || s.last.lead)) {
                constexpr float limit[]{0, .145f, .185f, .115f, .10f, .078f};
                // Two animals taking the same bend can lead with different
                // urgency. Keep the original bounds and release time.
                const uint32_t style = uint32_t(s.id ^ (s.id >> 32)) * 2654435761u;
                const float reach = .70f + .30f * float(style >> 24) / 255.f;
                const double lag = (kind == 2 ? .075 : kind >= 4 ? .145 : .10) *
                                   (.76 + .24 * double((style >> 8) & 255) / 255.);
                const float speed = std::clamp(float(arc / dt), -2.f, 2.f);
                const float target = std::abs(speed) < .025f ? 0.f : speed * .5f * limit[kind] * reach;
                const float t = float(1 - std::exp(-dt / lag));
                key.lead = s.last.lead + t * (target - s.last.lead);
                if (!target && std::abs(key.lead) < .0004f)
                    key.lead = 0;
                // The horns follow the neck through a second first-order
                // response. Integrate both over the same display interval.
                if (kind >= 4 && (target || key.lead))
                    key.drag = (1.f-t)*(s.last.drag + float(dt/lag)*(s.last.lead-target));
            }
        }
        // Waiting without a route freezes Walking at key zero. A waiting
        // animal can also lose its path without changing stance. Leave
        // natural loop closures and the native entry stop alone.
        const bool stopping = !wasStill && s.still >= 0 && prev == Clip::walk &&
                              now >= s.arrivalUntil && (s.last.phase > 0 || s.last.paw) &&
                              (previousStance == State::none ||
                               (previousStance == State::pause &&
                                s.last.phase + (now - s.at) + .001 <
                                    animation::actionDuration(actor.model, "Walking")));
        const bool departing = paused && s.still < 0;
        // A routed wait shares Walking with travel. Fade just the outgoing
        // glance or bend. A stationary stop/departure has its own body link.
        if (clip == Clip::walk && prev == clip && !stopping && !departing && !s.span) {
            auto release = [&](double window) {
                const double age = now - s.since;
                if (age >= window) return 0.f;
                auto remaining = [window](double t) {
                    const double u = std::clamp(1. - t / window, 0., 1.);
                    return u*u*(3. - 2.*u);
                };
                return float(remaining(age) / remaining(s.at - s.since));
            };
            if (actor.stance == State::none && (previousStance == State::pause || travelling) &&
                (s.last.head.pitch || s.last.head.yaw || s.last.head.roll)) {
                const float f = release(kind >= 4 ? .22 : .18);
                key.head = {s.last.head.pitch*f, s.last.head.yaw*f, s.last.head.roll*f};
            } else if (actor.stance == State::pause && s.still < 0 && (s.last.lead || s.last.drag) &&
                       std::abs(std::remainder(key.heading - s.last.heading, 6.2831853f)) < .48f) {
                const float f = release(kind >= 4 ? .16 : .12);
                key.lead = s.last.lead*f;
                key.drag = s.last.drag*f;
            }
        }
        const bool gait = !arriving && !attack(prev) && !attack(clip) && prev != clip;
        const bool change = stopping || departing || prev != clip || (attack(clip) && actor.time + .025f < s.last.phase);
        if (change) {
            // Both rhino combos end with the rear cloth still swinging.
            // Bridge a confirmed wrap only, never scrub or extend a single hit.
            const bool repeat = kind == 5 && prev == clip && (clip == Clip::combo || clip == Clip::second) &&
                                now > s.at && s.last.phase + .125 >=
                                    animation::actionDuration(actor.model, names[unsigned(clip)]);
            s.clothOnly = repeat;
            const bool settledWalk = prev==Clip::walk && !s.span;
            const bool cancelPivot = s.pivot && s.span && s.turn && !attack(clip) && distance2 < 1.f;
            // A boar can arrive facing away from its crop. Only a fresh
            // combo from settled walking may spend its preparation turning.
            s.pivot = kind == 3 && travelling && prev == Clip::walk && clip == Clip::combo &&
                      actor.time == 0 && !s.span && !residual && distance2 < .01f &&
                      s.last.phase >= .65f && s.last.phase <= .95f;
            // Carry the last walk bearing through the opening of a fresh upward strike.
            if ((kind==2 || kind==3) && travelling && prev==Clip::walk && clip==Clip::charge &&
                actor.time<=.040001f && !s.span && !residual && distance2<.01f) {
                // Both clips plant the right foot while the left swings.
                const double cycle=animation::actionDuration(actor.model,"Walking");
                s.pivot=s.last.phase>cycle*.10 && s.last.phase<cycle*(kind==3 ? .29 : .26);
            }
            const auto &sourceKey=(prev==Clip::walk && s.span && now-s.start<=.050001) ? s.from : s.last;
            const bool unwind=kind==5 && clip==Clip::run && actor.stance==State::leave &&
                sourceKey.clip==Clip::slash && sourceKey.phase+.05>=animation::actionDuration(actor.model,names[unsigned(Clip::slash)]);
            const float previous = float(progress(s));
            const float orientation = float(bearing(s, previous));
            const float look = retreatLook(s, previous);
            s.span = 0;
            s.lookTurn = 0;
            if (prev != Clip::none &&
                (stopping || departing || gait || repeat || (prev != clip && (attack(clip) || attack(prev))))) {
                const auto window = duration(clip, kind);
                // A missing first publication should reveal the same preparation
                // as an uninterrupted attack. Backdate the blend below and
                // keep its absolute deadline, even on a delayed first sample.
                if (!attack(clip) || actor.time < window) {
                    hold(s, previous, orientation, look);
                    // Late strikes and interruptions use the published aim immediately.
                    s.turn = (gait || stopping || departing) && !attack(clip)
                                 ? std::clamp(std::remainder(s.from.heading - key.heading, 6.2831853f), -.72f,
                                              .72f)
                                 : 0;
                    // A lateral wind-up shifts support early. Carry a fraction
                    // of a sudden clockwise turn only over the airborne step.
                    if (kind==4 && travelling && settledWalk && clip==Clip::slash &&
                        actor.time<.045 && dt>0 && !residual && distance2<.01f) {
                        const float arc=std::remainder(s.from.heading-key.heading,6.2831853f);
                        const float phase=s.from.phase/float(animation::actionDuration(actor.model,"Walking"));
                        const float swing=std::clamp(std::min(phase-.17f,.35f-phase)/.05f,0.f,1.f);
                        const float recent=std::clamp(float((.030-dt+actor.time)/.012),0.f,1.f);
                        s.turn=swing*recent*std::clamp(std::min(4*(arc-.72f),1.22f-arc),0.f,.36f);
                    }
                    // A retreat may reverse a walk or a strike on its first
                    // moving frame. Carry the bearing over the running link
                    // without delaying the root or changing an attack's aim.
                    if ((prev == Clip::walk || attack(prev)) && clip == Clip::run &&
                        (actor.stance == State::leave || s.rising) && dt > 0 && distance2 > .000001f && distance2 < 1.f) {
                        s.turn = std::remainder(s.from.heading - key.heading, 6.2831853f);
                        // A reversal should not finish a bend the body never showed.
                        // Retire only the part that shortens the new turn, without
                        // adding a full revolution or reversing past its destination.
                        if (prev == Clip::walk && residual * s.turn < 0.f)
                            s.turn += std::clamp(residual, -std::abs(s.turn), std::abs(s.turn));
                    }
                    // hold() retained the drawn pivot. The route limiter used
                    // the published attack aim, so do not add that turn twice.
                    if (cancelPivot) {
                        s.corner = 0;
                        s.turn = std::remainder(s.from.heading - key.heading, 6.2831853f);
                    }
                    // An exact reversal has two equivalent exits. Unwind the completed
                    // right slash only on the middle support of the running cycle.
                    if (unwind && dt>0 && distance2>.000001f && distance2<1.f &&
                        (actor.halfExit || std::abs(std::abs(s.turn)-3.14159265f)<.00001f)) {
                        const double cycle=animation::actionDuration(actor.model,"Running");
                        const float target=s.from.heading-3.14159265f;
                        if (std::abs(key.phase-cycle*.5)<=cycle/12. &&
                            dx*std::sin(target)+dz*std::cos(target)>.99999f*std::sqrt(distance2)) {
                            if (actor.halfExit) key.heading=target;
                            key.half=true;
                            s.turn=3.14159265f;
                        }
                    }
                    // A partially interpolated yaw already spreads the turn.
                    // Engage only when the first stride agrees with the exit.
                    if ((key.half || attack(s.from.clip)) && clip==Clip::run && actor.stance==State::leave &&
                        std::abs(s.turn)>1.95f && distance2>.000001f) {
                        const float dot = (dx*std::sin(key.heading)+dz*std::cos(key.heading))/std::sqrt(distance2);
                        const float aligned = std::clamp((dot-.996f)/.003f,0.f,1.f);
                        s.lookTurn = .42f*aligned*std::min(1.f,(std::abs(s.turn)-1.95f)*1.25f)*s.turn;
                    }
                    s.span = window;
                    s.start = now - (attack(clip) ? actor.time : 0);
                }
            }
        }
        // The view can still be interpolating yaw after phase zero. Track
        // the continuous arc from the held walk across the +/-pi seam.
        // The existing attack blend retires it at the original deadline.
        if (s.pivot && s.span && (change || key.heading != s.last.heading)) {
            // The authored boar combo already turns the hips about -76 degrees.
            // Only counter that turn on the trailing step. Adding to it drags
            // the planted hoof. Decide on the first nonzero heading sample.
            const float delta=std::remainder(s.from.heading-key.heading-s.turn,6.2831853f);
            if (!s.turn && delta>0) s.pivot=false;
            else if (clip==Clip::charge) {
                // Ease in and out of the support and leave larger changes of
                // aim with the attack. Recompute from the held walk at each yaw.
                const float phase=s.from.phase/float(animation::actionDuration(actor.model,"Walking"));
                const float release=kind==3 ? (.29f-phase)/.04f : (.26f-phase)/.03f;
                const float w=std::clamp(std::min((phase-.10f)/.05f,release),0.f,1.f);
                const float arc=std::clamp(s.turn+delta,-.85f,0.f);
                const float a=std::clamp((-arc-.0174533f)/.0349066f,0.f,1.f);
                // Fade the correction as the approach becomes a reversal.
                const float v=std::clamp((3.14159265f+s.turn+delta)/.78539816f,0.f,1.f);
                s.turn=arc*w*w*(3-2*w)*a*a*(3-2*a)*v*v*(3-2*v);
            } else s.turn+=delta;
        }
        s.at = now;
        s.last = key;
        s.seen = generation;
        if (now - s.start >= s.span || (attack(clip) && actor.time >= s.span))
            s.span = 0;
        return s.span > 0 || s.corner || key.phase != actor.time || key.paw || (key.wrapped && key.phase>0) || key.close || key.settle || key.brace || key.relax || key.lead || key.drag ||
               (actor.stance == State::none && (key.head.pitch || key.head.yaw || key.head.roll)) ||
               key.chest.pitch ||
               key.chest.yaw || key.chest.roll;
    }
    static bool mix(motion::Transform &out, const motion::Transform &goal, double w) noexcept {
        auto &a = out.v;
        const auto &b = goal.v;
        const bool flip = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0;
        double norm = 0;
        for (int j = 0; j < 10; j++) {
            const bool rot = j >= 3 && j <= 6;
            a[j] += ((flip && rot ? -b[j] : b[j]) - a[j]) * w;
            if (rot)
                norm += a[j] * a[j];
        }
        if (!(norm > 1.e-12))
            return false;
        const auto scale = 1. / std::sqrt(norm);
        for (int j = 3; j <= 6; j++)
            a[j] *= scale;
        return true;
    }
    static bool prepareSeam(const animation::MotionAsset &asset, const animation::Clip &clip,
                            Delta *seam) noexcept {
        std::array<motion::Transform, 96> first, last;
        if (asset.rest.size() > first.size() ||
            !clip.sample(0., asset.rest.data(), first.data(), asset.rest.size()) ||
            !clip.sample(clip.duration(), asset.rest.data(), last.data(), asset.rest.size()))
            return false;
        for (size_t j = 0; j < asset.rest.size(); ++j) {
            const auto &a = first[j].v, &b = last[j].v;
            auto &d = seam[j];
            for (int k : {0, 1, 2, 7, 8, 9})
                d[k] = a[k] - b[k];
            d[3] = a[3] * b[6] - a[6] * b[3] - a[4] * b[5] + a[5] * b[4];
            d[4] = a[4] * b[6] - a[6] * b[4] - a[5] * b[3] + a[3] * b[5];
            d[5] = a[5] * b[6] - a[6] * b[5] - a[3] * b[4] + a[4] * b[3];
            d[6] = a[6] * b[6] + a[3] * b[3] + a[4] * b[4] + a[5] * b[5];
        }
        return true;
    }
    std::array<size_t, 6> leg{};
    std::array<motion::Transform, 6> hoofRest{};
    // The leg chains also descend from Spine. Only use the Spine1
    // subtree of the waiting pose, with the original hip and leg keys.
    struct RestJoint { size_t bone; double weight; motion::Transform local; };
    std::array<RestJoint, 13> restUpper{};
    bool prepareUpper(const animation::MotionAsset &asset, RigCache &rig) noexcept {
        auto &upper = rig.turns[0];
        if (!upper.size && !upper.prepare(asset, false)) return false;
        const auto &list = asset.clipNames;
        const auto i = std::find(list.begin(),list.end(),"Walking") - list.begin();
        std::array<motion::Transform,96> wait;
        if (upper.size != restUpper.size() || size_t(i) >= asset.clips.size() ||
            asset.rest.size() > wait.size() ||
            !asset.clips[i].sample(0,asset.rest.data(),wait.data(),asset.rest.size())) return false;
        const auto &nodes = asset.rig.nodes();
        for (size_t j=0; j<upper.size; ++j) {
            const auto idx = upper.indices[j];
            const auto node = asset.rig.joints()[idx].node;
            size_t k = 0;
            for (size_t n=0; n<node; ++n) k += nodes[n].bone;
            if (!nodes[node].bone || k >= asset.rest.size()) return false;
            const auto &name = asset.jointNames[idx];
            const bool arm = name.find("Left")==0 || name.find("Right")==0;
            restUpper[j] = {k, arm ? .68 : .52, wait[k]};
        }
        return true;
    }
    bool prepareLegs(const animation::MotionAsset &asset) noexcept {
        const auto &list = asset.clipNames;
        const auto rest = std::find(list.begin(), list.end(), "restpose") - list.begin();
        std::array<motion::Transform, 96> neutral;
        if (size_t(rest) >= asset.clips.size() ||
            !asset.clips[rest].sample(0, asset.rest.data(), neutral.data(), asset.rest.size()))
            return false;
        const auto &nodes = asset.rig.nodes();
        // The reference has raised arms. Borrow only the hip-to-hoof chains.
        constexpr std::string_view legs[]{"LeftUpLeg",  "LeftLeg",  "LeftFoot",
                                          "RightUpLeg", "RightLeg", "RightFoot"};
        for (unsigned n = 0; n < 6; n++) {
            auto it = std::find(asset.jointNames.begin(), asset.jointNames.end(), legs[n]);
            if (it == asset.jointNames.end())
                return false;
            const auto node = asset.rig.joints()[it - asset.jointNames.begin()].node;
            size_t k = 0;
            for (size_t j = 0; j < node; ++j)
                k += nodes[j].bone;
            if (!nodes[node].bone || k >= asset.rest.size())
                return false;
            leg[n] = k;
            hoofRest[n] = neutral[k];
        }
        return true;
    }
    bool sample(const animation::MotionAsset &asset, unsigned speciesIndex, Key key,
                motion::Transform *out) noexcept {
        const auto &list = asset.clipNames;
        size_t i = std::find(list.begin(), list.end(), names[unsigned(key.clip)]) - list.begin();
        if (i >= asset.clips.size())
            return false;
        const auto &clip = asset.clips[i];
        float time=key.phase;
        if (key.wrapped)
            time+=time<walkWindow ? gaitLead(time,.021f,key.clip==Clip::run) : -gaitLead(float(std::max(0.,clip.duration()-time)),.009f);
        if (!clip.sample(std::min(double(time), clip.duration()), asset.rest.data(), out,
                         asset.rest.size()))
            return false;
        // The last locomotion keys do not meet frame zero. Close the local
        // rotations before solving the lion spine and the actual ground lift.
        if (key.close > 0) {
            // One-based offsets allow a cold cache to be zero-initialized.
            // If replacement packs outgrow the pool, recycle the offsets.
            auto &offset = rigs[speciesIndex].offsets[key.clip == Clip::run];
            if (!offset) {
                if (asset.rest.size() > seams.size() - used) {
                    for (auto &rig : rigs) rig.offsets = {};
                    used = 0;
                }
                if (!prepareSeam(asset, clip, seams.data() + used)) return false;
                offset = used + 1;
                used += asset.rest.size();
            }
            const auto *seam = seams.data() + (offset - 1);
            for (size_t j = 0; j < asset.rest.size(); ++j) {
                const auto &d = seam[j];
                auto &v = out[j].v;
                motion::Transform goal = out[j];
                auto &g = goal.v;
                for (int k : {0, 1, 2, 7, 8, 9})
                    g[k] += d[k];
                const double x = d[3], y = d[4], z = d[5], w = d[6];
                g[3] = w * v[3] + x * v[6] + y * v[5] - z * v[4];
                g[4] = w * v[4] + y * v[6] + z * v[3] - x * v[5];
                g[5] = w * v[5] + z * v[6] + x * v[4] - y * v[3];
                g[6] = w * v[6] - x * v[3] - y * v[4] - z * v[5];
                if (!mix(out[j], goal, key.close))
                    return false;
            }
        }
        if (key.settle > 0 || key.brace != 0) {
            // Only the warthog settles onto the rest pose. Keep its six
            // immutable local references, never the pose on this terrain.
            auto &rig = rigs[speciesIndex];
            if (!rig.legsReady) {
                if (!prepareLegs(asset)) return false;
                rig.legsReady = true;
            }
            // The right hoof starts higher. Move it first, then transfer
            // weight before advancing the left hoof. Preserve the final pose.
            for (unsigned side : {3u, 0u}) {
                if (key.brace != 0) {
                    if (bool(side) == (key.brace > 0)) {
                        const double limit = key.brace > 0 ? .53 : .25;
                        const double t = std::abs(key.brace);
                        for (unsigned j = side; j < side + 3; ++j)
                            if (!mix(out[leg[j]], hoofRest[j], limit*t*t*(3-2*t))) return false;
                    }
                    continue;
                }
                const float t = std::clamp((key.settle - (side ? 0.f : .42f)) / .58f, 0.f, 1.f);
                const float f = side ? std::min(1.f, 1.3f * t) : std::max(0.f, 1.f - 1.3f * (1.f - t));
                const float base = std::clamp((key.settle - (side ? .39f : 0.f)) / .61f, 0.f, 1.f);
                const float travel = key.step ? f : base;
                for (unsigned j = side; j < side + 3; ++j) {
                    const auto k = leg[j];
                    if (!mix(out[k], hoofRest[j], .84 * travel * travel * (3 - 2 * travel)))
                        return false;
                }
                if (!key.step || t <= 0 || t >= 1) continue;
                // Lift the swinging hoof by bending at the knee. Cancel
                // each local X rotation in the child to keep the sole level.
                const double peak = 4. * t * (1. - t);
                const double half = (side ? .286 * (1.3 - .6*t) : .075) * peak;
                const double c = std::cos(half), s = std::sin(half);
                auto bend = [c](motion::Transform &joint, double x, bool parent) {
                    auto &v = joint.v;
                    const double a = v[3], b = v[4], d = v[5], w = v[6];
                    v[3] = a*c + w*x;
                    v[4] = b*c + (parent ? -d : d)*x;
                    v[5] = d*c + (parent ? b : -b)*x;
                    v[6] = w*c - a*x;
                };
                bend(out[leg[side]], -s, false);
                bend(out[leg[side+1]], s, true);
                bend(out[leg[side+1]], s, false);
                bend(out[leg[side+2]], -s, true);
            }
        }
        if (key.relax > 0) {
            auto &rig = rigs[speciesIndex];
            if (!rig.upperReady) rig.upperReady = prepareUpper(asset, rig);
            if (rig.upperReady) {
                const double t = key.relax;
                for (const auto &j : restUpper)
                    if (!mix(out[j.bone], j.local, j.weight*t*t*(3-2*t))) return false;
            }
        }
        const auto lionChain=[&]() {
            const auto &nodes=asset.rig.nodes();
            const auto &joints=asset.rig.joints();
            if (joints.size()<=16) return false;
            const size_t hip=joints[14].node;
            if (hip+2>=nodes.size() || joints[15].node!=hip+1 || joints[16].node!=hip+2 ||
                nodes[hip+1].parent!=int(hip) || nodes[hip+2].parent!=int(hip+1) ||
                !nodes[hip].bone || !nodes[hip+1].bone || !nodes[hip+2].bone) return false;
            size_t k=0;
            for (size_t n=0;n<hip;n++) k+=nodes[n].bone;
            return k==14;
        };
        if (key.paw && asset.species=="lion" && asset.rest.size()>16 && lionChain() &&
            asset.jointNames.size()>16 && asset.jointNames[14]=="LeftUpLeg" &&
            asset.jointNames[15]=="LeftLeg" && asset.jointNames[16]=="LeftFoot") {
            // Rotate the femur and shin in opposite directions and undo each
            // rotation in the child frame to retain the authored paw angle.
            const double remain=key.phase<.140f ? key.phase/.140 :
                                (clip.duration()-key.phase)/.140;
            const double u=std::clamp(1.-remain,0.,1.);
            const double half=.080*u*u*(3.-2.*u);
            const auto fold=[](motion::Transform &a, motion::Transform &b, double angle) {
                const double c=std::cos(angle), s=std::sin(angle);
                const auto x=a.v, y=b.v;
                a.v[3]=x[3]*c+x[6]*s; a.v[4]=x[4]*c+x[5]*s;
                a.v[5]=x[5]*c-x[4]*s; a.v[6]=x[6]*c-x[3]*s;
                b.v[3]=y[3]*c-y[6]*s; b.v[4]=y[4]*c+y[5]*s;
                b.v[5]=y[5]*c-y[4]*s; b.v[6]=y[6]*c+y[3]*s;
            };
            fold(out[14],out[15],-half);
            fold(out[15],out[16],1.16*half);
        }
        if (key.clip == Clip::walk && asset.species == "lion") {
            constexpr auto spine = animation::lionSpine;
            animation::WalkCorrection walk{lion.data(), lion.size(), spine, nullptr};
            const auto &nodes = asset.rig.nodes();
            if (spine >= nodes.size() || !nodes[spine].bone ||
                !asset.rig.evaluate({{}, {}, out, asset.rest.size()}, world.data(), world.size(),
                                    joints.data(), asset.rig.jointCount(), &walk))
                return false;
            size_t k = 0;
            for (size_t n = 0; n < spine; n++)
                k += nodes[n].bone;
            physics::Quaternion q{};
            if (k >= asset.rest.size() || !motion::localRotation(lion[spine], q))
                return false;
            std::copy_n(q.begin(), 4, out[k].v.begin() + 3);
        }
        return true;
    }
    template <class Frame>
    bool draw(const Resident &resident, const WorldActor &actor, Slot &s,
              const std::array<double, 3> &origin, size_t count, const Frame &frame,
              const Joint *existing) noexcept {
        const auto &motionData = *resident;
        const auto &asset = motionData.asset;
        if (!s.species || s.species > rigs.size()) return false;
        const auto &chain = rigs[s.species - 1].get(resident);
        if (asset.rig.jointCount() != count || count > joints.size() || asset.jointNames.size() != count)
            return false;
        if (!s.span && !s.corner && s.last.phase == actor.time && !s.last.paw && !(s.last.wrapped && s.last.phase>0) && !s.last.close && !s.last.settle && !s.last.brace && !s.last.relax) {
            std::copy_n(existing, count, joints.data());
            const auto &h = s.last.head;
            if (actor.stance == State::none && (h.pitch || h.yaw || h.roll) &&
                !chain.apply(joints.data(), count, actor.yaw, h))
                return false;
            return follow(asset, chain, s, count, actor.yaw, 1.);
        }
        if (asset.rig.nodeCount() > world.size() || asset.rest.size() > local.size() ||
            asset.rest.size() != asset.rig.boneCount())
            return false;
        auto &pose = poses[size_t(&s - slots.data())];
        HeldBody *reuse = nullptr;
        const bool settled = s.last.settle == 1 && s.last.clip == Clip::walk && !s.last.step;
        const bool stopped = s.last.relax == 1 && s.last.clip == Clip::run && s.stalled >= 0;
        if ((settled || stopped) && !s.span && !s.corner &&
            count == 21 && motionData.support.feet.size() == 17) {
            reuse = std::get_if<HeldBody>(&pose);
            if (!reuse) reuse = &pose.emplace<HeldBody>();
            if (reuse->walking == settled && reuse->phase == s.last.phase && reuse->brace == s.last.brace && reuse->close == s.last.close &&
                reuse->yaw == actor.yaw && reuse->x == actor.x && reuse->z == actor.z && reuse->origin == origin &&
                reuse->owner.lock() == resident) {
                bool same = true;
                try {
                    for (const auto &p : reuse->probes)
                        if (frame.heightAt(p.x, p.z) != p.height) { same = false; break; }
                } catch (...) { return false; }
                if (same) {
                    std::copy_n(reuse->body.data(), count, joints.data());
                    return finish(asset, chain, s, count, actor.yaw, 1.);
                }
            }
        }
        Anchor *source = nullptr;
        if (s.span) {
            source = std::get_if<Anchor>(&pose);
            if (!source) {
                if (s.cached) return false;
                source = &pose.emplace<Anchor>();
            }
            auto &anchor = *source;
            const size_t n = asset.rest.size();
            if (s.cached) {
                if (s.cached != n)
                    return false;
                for (size_t j = 0; j < n; ++j)
                    for (int k = 0; k < 10; ++k)
                        local[j].v[k] = anchor[j][k];
                if (s.pending > 0) {
                    if (!sample(asset, s.species - 1, s.from, target.data()))
                        return false;
                    for (size_t j = 0; j < n; ++j)
                        if (!mix(local[j], target[j], s.pending))
                            return false;
                }
            } else if (!sample(asset, s.species - 1, s.from, local.data())) {
                return false;
            }
            if (!s.cached || s.pending > 0) {
                for (size_t j = 0; j < n; ++j)
                    for (int k = 0; k < 10; ++k)
                        anchor[j][k] = float(local[j].v[k]);
                // Match the precision of a repeated draw at the same clock.
                if (turningRetreat(s) || s.last.clip==Clip::charge ||
                    (s.last.clip==Clip::slash && s.species==4 && s.turn) ||
                    (s.last.clip == Clip::walk && s.from.clip == Clip::combo && s.turn))
                    for (size_t j = 0; j < n; ++j)
                        for (int k = 0; k < 10; ++k)
                            local[j].v[k] = anchor[j][k];
                s.cached = unsigned(n);
                s.pending = 0;
            }
        } else if (!sample(asset, s.species - 1, s.last, local.data())) {
            return false;
        }
        const double w = progress(s);
        const bool repeat = s.span && s.clothOnly;
        // The first pose of a full link is entirely the source. Keep
        // quaternion normalization, but skip sampling an unused target.
        // Cloth-only repeats still need the destination body immediately.
        const bool sourceOnly = s.span && !repeat && w == 0.;
        if (s.span && !sourceOnly && !sample(asset, s.species - 1, s.last, target.data())) return false;
        std::array<bool, 96> cloth;
        if (repeat) {
            cloth.fill(false);
            // Reuse the canonical support and all body channels. Only the rear
            // cloth chains have a discontinuity across the two combo endpoints.
            const auto &nodes = asset.rig.nodes();
            for (size_t j = 0; j < count; ++j) {
                if (asset.jointNames[j].compare(0, 10, "ClothRear_") != 0) continue;
                const auto node = asset.rig.joints()[j].node;
                if (node >= nodes.size() || !nodes[node].bone) return false;
                size_t k = 0;
                for (size_t n = 0; n < node; ++n) k += nodes[n].bone;
                if (k >= asset.rest.size()) return false;
                cloth[k] = true;
            }
        }
        if (s.span)
            for (size_t i = 0; i < asset.rest.size(); i++) {
                if (repeat && !cloth[i]) {
                    local[i] = target[i];
                    // If interrupted, the next link must inherit the displayed body.
                    auto &anchor = (*source)[i];
                    for (int k = 0; k < 10; ++k) anchor[k] = float(local[i].v[k]);
                    continue;
                }
                if (!mix(local[i], sourceOnly ? local[i] : target[i], w))
                    return false;
            }
        motion::AnimalState state{};
        state.x = actor.x;
        state.z = actor.z;
        state.heading = s.last.heading + double(s.corner) + (1 - bearing(s,w)) * s.turn;
        motion::Transform root{};
        if (!motion::placeAnimal(state, origin[1], root) ||
            !asset.rig.evaluate({root, {}, local.data(), asset.rest.size()}, world.data(), world.size(),
                                joints.data(), count))
            return false;
        if (repeat) {
            const auto hip = std::find(asset.jointNames.begin(), asset.jointNames.end(), "Hips");
            if (hip == asset.jointNames.end()) return false;
            const size_t h = hip - asset.jointNames.begin();
            const float lift = existing[h].v[13] - joints[h].v[13];
            for (size_t j = 0; j < count; ++j) {
                if (asset.jointNames[j].compare(0, 10, "ClothRear_") == 0)
                    joints[j].v[13] += lift;
                else
                    joints[j] = existing[j];
            }
            return true;
        }
        struct Sampling { const Frame &frame; HeldBody *dest; size_t n; } context{frame, reuse, 0};
        auto surface = [](void *ctx, double x, double z) -> double {
            auto &q = *static_cast<Sampling *>(ctx);
            const double height = q.frame.heightAt(float(x), float(z));
            if (q.dest) {
                if (q.n < q.dest->probes.size()) q.dest->probes[q.n] = {float(x), float(z), height};
                ++q.n;
            }
            return height;
        };
        if (reuse) reuse->owner.reset();
        animation::Lift lift{};
        if (!animation::measureLift(motionData.support, joints.data(), count, origin, surface, &context, lift))
            return false;
        for (size_t i = 0; i < count; i++)
            joints[i].v[13] = float(joints[i].v[13] + lift.ground + lift.terrain);
        if (reuse && context.n == reuse->probes.size()) {
            reuse->owner = resident;
            reuse->origin = origin;
            reuse->x = actor.x;
            reuse->z = actor.z;
            reuse->yaw = actor.yaw;
            reuse->walking = settled;
            reuse->phase = s.last.phase;
            reuse->brace = s.last.brace;
            reuse->close = s.last.close;
            std::copy_n(joints.data(), count, reuse->body.data());
        }
        return finish(asset, chain, s, count, state.heading, w);
    }
    bool finish(const animation::MotionAsset &asset, const HeadChain &chain, const Slot &s,
                size_t count, double heading, double w) noexcept {
        const auto &a = s.span ? s.from.head : s.last.head, &b = s.last.head;
        Inclination head{a.pitch + float(w) * (b.pitch - a.pitch), a.yaw + float(w) * (b.yaw - a.yaw),
                         a.roll + float(w) * (b.roll - a.roll)};
        head.yaw += retreatLook(s,w);
        if (head.pitch || head.yaw || head.roll) {
            if (!chain.apply(joints.data(), count, float(heading), head))
                return false;
        }
        return follow(asset, chain, s, count, heading, w);
    }
    bool follow(const animation::MotionAsset &asset, const HeadChain &chain, const Slot &s, size_t count, double heading,
                double w) noexcept {
        const float lead = s.span ? s.from.lead + float(w) * (s.last.lead - s.from.lead) : s.last.lead;
        if (lead && !chain.apply(joints.data(), count, float(heading), {0, lead, -.18f * lead}))
            return false;
        auto turn = [&](bool horns, float pitch, float yaw, float roll) {
            auto &part = rigs[s.species - 1].turns[horns ? 1 : 0];
            if (!part.size && !part.prepare(asset, horns)) return false;
            const auto idx = part.index;
            const auto px = part.px, py = part.py, pz = part.pz;
            const auto &v0 = joints[idx].v;
            double base[3]{};
            for (int i = 0; i < 3; i++)
                base[i] = v0[i] * px + v0[i + 4] * py + v0[i + 8] * pz + v0[i + 12];
            if (horns) {
                // HeadChain has validated the single child. Keep both
                // matrices rigid about the skull, without touching the feet.
                const double c = std::cos(yaw), s = std::sin(yaw);
                for (auto j : {part.indices[0], part.indices[1]}) {
                    auto &m = joints[j].v;
                    for (int k=0; k<16; k+=4) {
                        const double x = k==12 ? base[0] : 0, z = k==12 ? base[2] : 0;
                        const double dx = m[k]-x, dz = m[k+2]-z;
                        m[k] = float(x + c*dx + s*dz);
                        m[k+2] = float(z - s*dx + c*dz);
                        if (!std::isfinite(m[k]) || !std::isfinite(m[k+2])) return false;
                    }
                }
                return true;
            }
            const double h = heading, ca = std::cos(h), sa = std::sin(h);
            const double cy = std::cos(h + yaw), sy = std::sin(h + yaw);
            const double cp = std::cos(pitch), sp = std::sin(pitch), cr = std::cos(roll), sr = std::sin(roll);
            for (size_t i = 0; i < part.size; ++i) {
                const auto j = part.indices[i];
                auto &m = joints[j].v;
                for (int k = 0; k < 16; k += 4) {
                    double x = k == 12 ? base[0] : 0, y = k == 12 ? base[1] : 0, z = k == 12 ? base[2] : 0;
                    double dx = m[k] - x, dy = m[k + 1] - y, dz = m[k + 2] - z;
                    double u = dx * ca - dz * sa, v = dx * sa + dz * ca;
                    double r = u * cr - dy * sr, t = u * sr + dy * cr, q = t * sp + v * cp;
                    m[k] = float(x + r * cy + q * sy);
                    m[k + 1] = float(y + t * cp - v * sp);
                    m[k + 2] = float(z - r * sy + q * cy);
                    if (!std::isfinite(m[k]) || !std::isfinite(m[k + 1]) || !std::isfinite(m[k + 2]))
                        return false;
                }
            }
            return true;
        };
        const float drag = s.span ? s.from.drag + float(w)*(s.last.drag-s.from.drag) : s.last.drag;
        if (drag) {
            if (!lead && !chain.ready()) return false;
            if (!turn(true,0,std::clamp(.74f*drag,-.055f,.055f),0)) return false;
        }
        const auto &c = s.span ? s.from.chest : s.last.chest, &d = s.last.chest;
        const float pitch = c.pitch + float(w) * (d.pitch - c.pitch);
        const float yaw = c.yaw + float(w) * (d.yaw - c.yaw);
        const float roll = c.roll + float(w) * (d.roll - c.roll);
        return !(pitch || yaw || roll) || turn(false,pitch,yaw,roll);
    }

  public:
    void clear() noexcept {
        for (auto &pose : poses)
            if (auto *item = std::get_if<HeldBody>(&pose)) item->owner.reset();
        rigs = {};
        used = 0;
        for (auto &s : slots)
            s.id = 0;
    }
    template <class Bank, class Frame>
    const Batch *present(const Bank &bank, const Frame &frame,
                         const std::vector<WorldActor> &actors, const Batch *input,
                         const std::vector<motion::LiveHit> &hits, const motion::ActorPalette *physical,
                         size_t count, double now, bool enabled) {
        if (!input || !enabled || !std::isfinite(now) || now < 0 || (count && !physical) ||
            input->size() > 128) {
            clear();
            return input;
        }
        ++generation;
        std::array<const WorldActor *, 128> source{};
        std::array<Slot *, 128> active{};
        size_t next = 0;
        bool any = false;
        for (size_t i = 0; i < input->size(); i++) {
            const auto id = input->id(i);
            while (next < actors.size() && actors[next].sampleId != id)
                ++next;
            if (next == actors.size()) {
                clear();
                return input;
            }
            const auto &actor = actors[next++];
            bool blocked = actor.motionId || !actor.bones.empty();
            for (size_t j = 0; j < count; j++)
                blocked |= physical[j].id == id;
            if (blocked)
                continue;
            bool ending = false, resumed = false;
            for (const auto &hit : hits) {
                if (hit.id != id) continue;
#if defined(WILD_CAMPAIGN_FRAMES) && (defined(WILD_CPP_HOST) || defined(__EMSCRIPTEN__))
                const double left = hit.hit.at + motion::knockdown::seconds - now;
                if (actor.clip == "run" && left <= .1200001) {
                    ending = hit.knockdown && left >= -1e-6 && bool(bank.impact(actor.model));
                    // At most one publication gap plus the longest run link.
                    resumed = !hit.knockdown && left <= 1e-6 && left >= -.315001;
                }
#endif
                blocked = !ending && !resumed;
                break;
            }
            if (blocked) continue;
            Slot *free = nullptr;
            for (auto &s : slots) {
                if (s.id == id) {
                    free = &s;
                    break;
                }
                if (!s.id && !free)
                    free = &s;
            }
            if (!free) continue;
            if (ending) {
                // GuardianFall finishes at Walking 0. Remember only that
                // anchor, never replace a sample owned by the fall.
                *free = {};
                free->id = id;
                free->species = species(actor.model);
                free->seen = generation;
                free->at = free->since = now;
                free->last.clip = Clip::walk;
                free->last.heading = actor.yaw;
                free->x = actor.x;
                free->z = actor.z;
                free->rising = true;
                continue;
            }
            // A stale event alone must never start a link on restore.
            if (resumed && (!free->rising || (free->last.clip == Clip::run && !free->span) ||
                            free->id != id || free->species != species(actor.model) ||
                            now < free->at || now - free->at > .1200001))
                continue;
            if (free->rising && !resumed) *free = {};
            if (!observe(*free, actor, now, frame, input->origin(i)[1]))
                continue;
            source[i] = &actor;
            active[i] = free;
            any = true;
        }
        for (auto &s : slots)
            if (s.seen != generation)
                s.id = 0;
        if (!any)
            return input;
        staging.reset();
        for (size_t i = 0; i < input->size(); i++) {
            auto data = input->data() + input->offset(i);
            if (source[i]) {
                auto resident = bank.share(source[i]->model);
                if (resident &&
                    draw(resident, *source[i], *active[i], input->origin(i), input->count(i), frame, data))
                    data = joints.data();
                else
                    active[i]->span = 0;
            }
            if (!staging.appendPalette(input->id(i), input->origin(i), data, input->count(i), input->contact(i)))
                return input;
        }
        return &staging;
    }
};
} // namespace wild::acting
