#pragma once
#include "village-acting.h"
#include <json.hpp>
#include <stdexcept>

namespace wild::acting {
// A confirmed publication drives both renderers. Only the current observer,
// gesture clocks and contact ownership persist between publications.
class VillageScene {
    using Json = nlohmann::json;
    std::string observer, shownSpeaker, shownListener;
    double restSince = -1;
    bool casting = false;
    double lastGesture = -1, nextGlance = 0;
    double noticedAt = -10, shownExchange = -1, quietAt = -1;
    float noticeResponse = 1, castWait = 0;
    float handoverEnd = 0, shownAffinity = 0;
    wild::acting::ContactOwners contactOwners;
    wild::acting::Notice noticed = wild::acting::Notice::arrival;
    float noticedX = 0, noticedZ = 0;
    // When one partner leaves for work, the other still has a visible
    // expression. Release only that idle worker, never the incoming task.
    struct Parting {
        double at = -1;
        bool speaker = false;
        uint32_t face = 0;
        float glance, lift, gazeX, gazeY, turn, tilt, smile, restTurn, restTilt;
    } parting{};
    // A summon can take over during a local reaction. Keep only the
    // displayed channels of that witness, not a second selection.
    static constexpr float WorldActor::*noticeChannels[] = {
        &WorldActor::glance, &WorldActor::lift, &WorldActor::gazeX, &WorldActor::gazeY,
        &WorldActor::torsoTurn, &WorldActor::torsoTilt, &WorldActor::mouth, &WorldActor::smile};
    struct NoticeExit {
        std::string id;
        double at = -1;
        uint32_t face = 0;
        float start[std::size(noticeChannels)]{};
        float castSpan = 0; // A cut between spells only releases the first six channels.
    } exitNotice;
    // The field overlay is published in defense on SDL and hud.defense on WebGPU.
    // Take one witness on onset. Later arrivals cannot inherit a half-finished look.
    struct FieldLook {
        double at = -10;
        std::string id, ticket;
        float x = 0, z = 0;
        bool swarm = false;
    } field;
    void inspectField(const Json &j, double now, bool free, bool paused,
                      std::vector<WorldActor> &people) {
        if (!free || now < field.at) {
            field.id.clear();
            field.at = now;
            return;
        }
        auto available = [](const WorldActor &p) {
            return (p.clip == "idle" || p.clip == "alert") && worker(p) &&
                   !p.load.release && !p.glance && !p.lift && !p.gazeX && !p.gazeY &&
                   !p.torsoTurn && !p.torsoTilt && !p.restTurn && !p.restTilt;
        };
        if (!paused && now >= field.at + 1.2) {
            const auto hud = j.find("hud");
            const auto &root = hud == j.end() ? j : *hud;
            const auto d = root.find("defense");
            if (d == root.end()) return;
            const auto m = d->find("microevent");
            if (m == d->end() || !m->is_object() || !d->value("fieldGestures",false)) return;
            // Derive onset from the granted lifetime, including first-use
            // grace. Older seven-second publications did not carry a duration.
            const auto life = m->find("remainingMicros"), granted=m->find("durationMicros");
            const auto type = m->find("type"), target = m->find("targetId");
            if (life == m->end() || !life->is_number_integer() ||
                type == m->end() || (*type != "butterflies" && *type != "locusts") ||
                target == m->end() || !target->is_string()) return;
            std::int64_t duration=7000000;
            const auto id=m->find("id");
            if(granted!=m->end()){
                if(!granted->is_number_integer() || *granted<=0 || *granted>60000000 ||
                   id==m->end() || !id->is_string() || id->get_ref<const std::string &>().empty() ||
                   *id==field.ticket)return;
                duration=granted->get<std::int64_t>();
            }
            if(*life<=0 || *life>duration || *life<duration-200000)return;
            const auto crops = d->find("crops");
            if (crops == d->end() || !crops->is_array()) return;
            // A repeated initial frame after a pause or observer interruption
            // cannot restart the same look. Preserve elapsed age on resume.
            if(granted!=m->end())field.ticket=id->get_ref<const std::string &>();
            field.at = now - (duration-life->get<std::int64_t>())*1e-6;
            field.id.clear();
            for (const auto &row : *crops) {
                if (!row.is_array() || row.size()<3 || row[0]!=*target ||
                    !row[1].is_number() || !row[2].is_number()) continue;
                field.x = row[1];
                field.z = row[2];
                field.swarm = *type=="locusts";
                float best = 100;
                for (const auto &p : people) {
                    if (!available(p)) continue;
                    const float x=field.x-p.x, z=field.z-p.z, r=x*x+z*z;
                    if (!(r>.64f && r<16.f)) continue;
                    const float facing=(x*std::sin(p.yaw)+z*std::cos(p.yaw))/std::sqrt(r);
                    const float score=r*(2-facing);
                    if (facing>.66f && (score<best || (score==best && p.id<field.id))) {
                        field.id=p.id;
                        best=score;
                    }
                }
                break;
            }
        }
        if (field.id.empty()) return;
        const float t=float(now-field.at);
        if (t<1.2f) for (auto &p : people) {
            if (p.id!=field.id || !available(p)) continue;
            const float age=t*(field.swarm ? 1.85f : 1.42f);
            // Locusts cluster at the stalk. Butterflies rise above it.
            const float rise=field.swarm ? 0.f : .115f*beat(t,.24f,.56f,.71f,1.08f);
            // Alert already animates the neck. Only the eyes are available
            // there, so they must acquire the full angle by themselves.
            lookAt(p,field.x,field.z,age,rise-.17f,p.clip=="alert");
            return;
        }
        field.id.clear();
    }
    static float lookAt(WorldActor &p, float x, float z, float age, float elevation, bool eyesOnly=false) {
        const auto smooth = [](float t) { t = std::clamp(t, 0.f, 1.f); return t*t*(3.f-2.f*t); };
        const float look = smooth((age-.17f)/(.42f-.20f*p.energy()))*smooth((1.65f-age)/.55f);
        const float angle = std::atan2(x-p.x, z-p.z);
        const float bearing = std::remainder(angle-p.yaw, 6.2831853f);
        p.glance = eyesOnly ? 0.f : look * std::clamp(bearing, -.56f, .56f);
        // Eyes acquire the target before the head, then relax as it catches up.
        const float focus = smooth((age-.025f)/.115f)*smooth((1.56f-age)/.38f);
        p.gazeX = focus * std::clamp((bearing-p.glance*.82f)*2.8f,-1.f,1.f);
        if (eyesOnly) {
            p.lift = p.torsoTurn = p.torsoTilt = 0;
            p.gazeY = focus * elevation * 4.f;
            return focus;
        }
        p.lift = look * elevation;
        p.gazeY = focus * (elevation-.65f*p.lift)*4.f;
        if (elevation > .15f) p.mouth = (.18f+.34f*p.curiosity())*look*smooth((1.18f-age)/.55f);
        // Shoulders follow the head rather than starting on the same frame.
        const float follow = smooth((age-.31f)/.44f)*smooth((1.65f-age)/.46f);
        p.torsoTurn = follow * std::clamp(bearing*.28f, -.16f, .16f)*(.58f+.42f*p.energy());
        p.torsoTilt = follow * elevation * .23f;
        return focus;
    }

    void finishPair(const std::vector<WorldActor> &before, std::vector<WorldActor> &after,
                    double now, double gap, bool first) {
        WorldActor *a=nullptr, *b=nullptr;
        for (auto &row : after) {
            if (row.id==shownSpeaker) a=&row;
            if (row.id==shownListener) b=&row;
        }
        if (first) {
            parting.at = -1;
            if (!a || !b || !worker(*a) || !worker(*b) || (a->clip=="idle") == (b->clip=="idle"))
                return;
            const bool speaker = a->clip=="idle";
            const auto &idle = speaker ? *a : *b;
            for (const auto &old : before) {
                if (old.id!=idle.id || old.faceTraits!=idle.faceTraits || old.model!=idle.model ||
                    old.clip!="idle" || !worker(old)) continue;
                parting = {now-gap, speaker, idle.faceTraits, old.glance, old.lift, old.gazeX, old.gazeY,
                           old.torsoTurn, old.torsoTilt, old.smile, old.restTurn, old.restTilt};
                break;
            }
        }
        if (parting.at < 0) return;
        auto *p = parting.speaker ? a : b;
        const float u = float((now-parting.at)/.20);
        if (!p || p->clip!="idle" || !worker(*p) || p->faceTraits!=parting.face || !(u>=0 && u<1)) {
            parting.at = -1;
            return;
        }
        const float w = 1-u*u*(3-2*u);
        p->glance = w*parting.glance;
        p->lift = w*parting.lift;
        p->torsoTurn = w*parting.turn;
        p->torsoTilt = w*parting.tilt;
        p->gazeX += w*(parting.gazeX-p->gazeX);
        p->gazeY += w*(parting.gazeY-p->gazeY);
        p->smile += w*(parting.smile-p->smile);
        // Eye contact suppresses the underlying rest pose. Recover it
        // over the same interval, only while the producer still sends it.
        if (p->restTurn || p->restTilt) {
            p->restTurn += w*(parting.restTurn-p->restTurn);
            p->restTilt += w*(parting.restTilt-p->restTilt);
        }
    }

  public:
    struct Options {
        bool raid, hiring, paused, enabled;
        int speed;
    };
    // The host supplies the interval between confirmed frames, and the time
    // left in the previously displayed pose. Neither depends on the draw API.
    struct Interval {
        double gap;
        float remaining;
        bool previousShown;
    };
    static float poseSpan(const Interval &window, int speed) {
        // A duplicate publication may finish an in-flight pose (e.g. pause).
        // Once it is fully displayed, remaining is zero and nothing advances.
        return window.previousShown && window.gap >= 0 && window.gap <= .25 && speed < 5
            ? std::min(.25f, float(window.gap) + window.remaining) : 0.f;
    }
    // Walk_Skip has two strides in 2.875 s, Run one in 2/3 s. Only swap
    // support in the common interior of the four rigs' opposing strides.
    // Keep that choice across the loop without changing the route clock.
    static bool otherFoot(const WorldActor &p,const WorldActor &a,bool start) noexcept {
        if (a.id.empty() || a.id!=p.id || a.model!=p.model || a.faceTraits!=p.faceTraits ||
            !worker(p) || p.step.from!=WorldActor::Step::none || a.step.from!=WorldActor::Step::none)
            return false;
        if (p.clip=="run") return p.step.otherFoot;
        if (!start || p.clip!="walk" || p.time<0 || p.time>2.875f ||
            std::abs(std::remainder(a.yaw-p.yaw,6.2831853f))>.08f ||
            std::abs(a.x-p.x)>.25f || std::abs(a.z-p.z)>.25f)
            return false;
        const float foot=p.time>=1.4375f ? p.time-1.4375f : p.time;
        return (foot>=.215f && foot<=.54f && a.time>=0 && a.time<=.20f) ||
               (foot>=.88f && foot<=1.17f && a.time>=.43f && a.time<=.51f);
    }
    static void workers(const Json &j, double elapsed, Options h, Interval window,
                        const std::vector<WorldActor> &before, std::vector<WorldActor> &after) {
        // A speed or accessibility change must not swap the legs of a
        // runner already on screen. Never start an alternate stride here.
        const bool adjacent = !h.hiring && window.previousShown && window.gap >= 0 && window.gap <= .25;
        const bool keepStride = adjacent && h.raid;
        if (h.speed >= 5 && (!keepStride || std::none_of(before.begin(), before.end(),
                [](const auto &row) { return row.step.otherFoot; }))) return;
        const bool active = h.enabled && !h.hiring;
        const bool continuous = h.speed < 5 && h.enabled && adjacent;
        const bool bridge = continuous && !h.raid;
        // The prop disappears immediately. Carry the last visible
        // arm pose into the escape, never ordinary raid work.
        const bool escape = continuous && h.raid && (!h.paused || window.gap==0) &&
            std::any_of(before.begin(),before.end(),[&](const WorldActor &p) {
                return p.step.pickupDash || (!h.paused && p.load.carry);
            });
        const float span = poseSpan(window, h.speed);
        const auto emotions = j.find("emotions");
        for (auto &row : after) {
            if (!worker(row)) continue;
            if (h.speed < 5) row.blink = blinkAt(row.faceTraits, elapsed);
            if (bridge) projectWorkerTransition(row, before, span, !h.paused || window.gap==0);
            else if (escape && (row.clip=="run" || row.clip=="idle"))
                projectWorkerTransition(row,before,span,false,true,h.paused);
            if (keepStride && row.clip=="run") {
                const auto slot=size_t(&row-after.data());
                const auto *prior=slot<before.size() ? &before[slot] : nullptr;
                if (!prior || prior->id!=row.id) {
                    const auto i=std::find_if(before.begin(),before.end(),[&](const auto &p){return p.id==row.id;});
                    prior=i==before.end() ? nullptr : &*i;
                }
                if (prior) row.step.otherFoot=otherFoot(*prior,row,continuous && !h.paused && span<=.125f);
            }
            if (h.speed >= 5) continue;
            // Only idle observers follow a cast. Keep route and crop
            // focus continuous for workers already on task.
            row.load.field = active && !h.raid && fieldTask(row);
            expressWork(row, h.raid, active ? elapsed : -1.);
            if (emotions == j.end()) continue;
            const auto mood = emotions->find(row.id);
            if (mood == emotions->end()) continue;
            if (!mood->is_array() || mood->size() != 4)
                throw std::runtime_error("Invalid worker emotion channels");
            float value[4];
            for (int i = 0; i < 4; ++i) {
                const auto &unit = mood->at(i);
                if (!unit.is_number_integer() || unit < 0 || unit > 255)
                    throw std::runtime_error("Invalid worker emotion value");
                value[i] = unit.get<float>() / 255.f;
            }
            applyMood(row, value[0], value[1], value[2], value[3], h.raid, elapsed, active);
        }
    }
    template <class Height>
    void present(const Json &j, double elapsed, Options h, Interval window,
                 const std::vector<WorldActor> &before, std::vector<WorldActor> &after,
                 std::vector<WorldEffect> &effects, Height heightAt) {
        // Select at most one listener while projecting the existing rows. A cast
        // never changes listeners if work or flight takes over mid-gesture.
        const Json none;
        // Both views append the summon after the villagers. Its validated
        // lifetime can end before the last gesture leaves the publication.
        const bool presentCast = !after.empty() && after.back().id == "summoned-guardian";
        const auto request = j.find("gesture");
        const auto &gesture = presentCast && request != j.end() ? *request : none;
        workers(j, elapsed, h, window, before, after);
        const bool continuousActing = h.enabled && poseSpan(window, h.speed) > 0 && !h.hiring && !h.paused;
        const auto *spell = gesture.is_null() ? nullptr : gesture.at("kind").get_ptr<const std::string *>();
        const bool agricultural = !h.hiring && h.speed < 5 && !h.raid && spell &&
                                  (*spell == "growth" || *spell == "multiply" || *spell == "awakening");
        const double started = agricultural ? gesture.at("at").get<double>() : -1;
        const double age = elapsed - started;
        const bool castLook = !h.paused && agricultural && started != lastGesture && started >= nextGlance && age >= 0 && age < .25;
        const auto *spirit = agricultural ? &after.back() : nullptr;
        // A neighbour can notice an arrival or a completed job, never the request.
        // Keep the point after the flecks expire so the head can settle naturally.
        auto neighbour = [](const WorldActor &a, float dx, float dz, float d) {
            return d > .64f && d < 25.f && dx*std::sin(a.yaw)+dz*std::cos(a.yaw) < 0;
        };
        const bool canNotice = elapsed >= nextGlance && elapsed >= noticedAt+3.5;
        bool localLook = false, noticePublished = false;
        if (gesture.is_null() && !h.raid && !h.hiring && !h.paused && h.speed<5 &&
            (canNotice || (h.enabled && shownExchange >= 0)) && j.contains("village")) {
            for (const auto &row : j.at("village")) {
                const auto &key = row.at(0).get_ref<const std::string &>();
                if (key != "arrival" && key != "repair" && key != "bless") continue;
                const double delay = row.at(3);
                if (delay < 0 || delay >= .25) continue;
                noticePublished = true;
                if (!canNotice) break;
                using namespace wild::acting;
                const auto kind = key=="repair" ? Notice::repair :
                                  key=="bless" ? Notice::blessing : Notice::arrival;
                const float x=row.at(1), z=row.at(2);
                if (localLook && !preferNotice(kind,elapsed-delay,x,z,noticed,noticedAt,noticedX,noticedZ))
                    continue;
                // Only a visible notice can select an observer or
                // reserve the cooldown. Skip candidates behind all workers.
                if (std::none_of(after.begin(), after.end(), [&](const WorldActor &a) {
                        if (a.clip != "idle" || !worker(a)) return false;
                        const float dx=a.x-x, dz=a.z-z;
                        return neighbour(a, dx, dz, dx*dx+dz*dz);
                    }))
                    continue;
                noticed=kind;
                noticedAt=elapsed-delay;
                noticedX=x;
                noticedZ=z;
                localLook=true;
            }
        }
        const bool local = gesture.is_null() && !h.raid && h.speed<5 && !h.hiring && elapsed >= noticedAt && elapsed < noticedAt+1.1;
        const bool bridgeNotice = agricultural && h.enabled && window.previousShown &&
            window.gap >= 0 && window.gap <= .25 && (!h.paused || window.gap == 0);
        // Two crops may be enchanted in succession. Do not recruit a new
        // witness during cooldown or redirect the old gaze to the new site.
        const bool repeat = bridgeNotice && lastGesture >= 0 && started > lastGesture &&
            started < nextGlance && age >= 0 && age < .25 && elapsed - window.gap < lastGesture + 1.65;
        if (!bridgeNotice || (started != lastGesture && !(repeat && exitNotice.castSpan > 0)))
            exitNotice.at = -1;
        if (bridgeNotice && !observer.empty() && shownExchange < 0 &&
            (repeat || (!h.paused && lastGesture < 0 && elapsed - window.gap < noticedAt + 1.1))) {
            for (const auto &old : before) {
                if (old.id != observer || old.clip != "idle" || !worker(old)) continue;
                exitNotice.id.swap(observer);
                exitNotice.at = elapsed - window.gap;
                exitNotice.face = old.faceTraits;
                exitNotice.castSpan = repeat ? float(std::min(.16, lastGesture + 1.65 - exitNotice.at)) : 0.f;
                for (size_t k=0; k<std::size(noticeChannels); ++k)
                    exitNotice.start[k] = old.*noticeChannels[k];
                break;
            }
        }
        if (localLook || (!local && (!agricultural || age >= 1.65)) || started != lastGesture) observer.clear();
        const bool choose = castLook || localLook;
        // A command issued at frozen time zero has not had a chance to
        // select a witness. Keep the existing age and cooldown checks.
        if (!h.paused || !agricultural || age != 0 || started < nextGlance)
            lastGesture = started;
        const float tx = castLook ? gesture.at("contact").at("x").get<float>() : noticedX;
        const float tz = castLook ? gesture.at("contact").at("z").get<float>() : noticedZ;
        const float rangeSq = localLook ? 25.f : 49.f;
        float best = castLook ? 3.f*rangeSq : rangeSq;
        size_t observerIndex = after.size();
        const auto exchange = j.find("exchange");
        const auto rests = j.find("rests");
        // The producer suspends every idle rhythm during a spell, even for
        // bystanders. Follow the published gesture, including its last frame
        // after the guardian has left the view.
        const bool spellVisible = request != j.end() && !request->is_null();
        if (!h.enabled || h.raid || h.hiring || h.speed >= 5 || !window.previousShown ||
            !(window.gap >= 0 && window.gap <= .25) || (h.paused && window.gap != 0)) {
            restSince = -1;
        } else if (casting != spellVisible) {
            restSince = elapsed - window.gap;
        }
        casting = spellVisible;
        float holdRest = 0;
        if (restSince >= 0) {
            const double age = elapsed - restSince;
            if (age >= 0 && age < .24) {
                auto remaining = [](double t) {
                    const double u = std::clamp(1. - t/.24, 0., 1.);
                    return u*u*(3. - 2.*u);
                };
                holdRest = float(remaining(age) / remaining(age - window.gap));
            } else restSince = -1;
        }
        // Yield an ongoing greeting once. An expired notice must not
        // restart the second half of an interrupted answer.
        constexpr float settle = .22f, release = .16f;
        const bool canFollow = exchange == j.end() && h.enabled &&
                                    !h.raid && !h.hiring && h.speed < 5 &&
                                    window.previousShown && window.gap >= 0 && window.gap <= .25 &&
                                    (!h.paused || window.gap == 0);
        const bool continuousPair = canFollow && shownExchange >= 0;
        // A summon or distant marker cancels the exchange at its source. Settle
        // the pair without reserving an observer or a village cooldown.
        if (!continuousPair) quietAt = -1;
        if (!local && (noticePublished || !gesture.is_null()) && continuousPair && quietAt < 0 && elapsed - shownExchange < 2.1)
            quietAt = elapsed;
        const bool quiet = quietAt >= 0 && !local;
        const float noticeAge = float(elapsed - (quiet ? quietAt : noticedAt));
        if (quiet) handoverEnd = release;
        const bool yielding = quiet ? noticeAge < release :
            local && h.enabled && (localLook || noticeAge < settle || noticeAge < handoverEnd);
        // A paused republication can retain an already projected pair, never start one.
        const bool eligible = exchange != j.end() && gesture.is_null() && !h.raid &&
                              !h.hiring && h.speed < 5 &&
                              (!h.paused || (shownExchange >= 0 && window.previousShown && window.gap == 0));
        // Release only the displayed pair, inside the existing handover.
        const bool interrupted = yielding && continuousPair &&
            (quietAt >= 0 ? elapsed - quietAt < release :
             shownExchange < noticedAt && noticedAt - shownExchange < 2.1);
        const double exchangeStart = interrupted ? shownExchange : eligible ? exchange->at("at").get<double>() : -1;
        const bool candidate = eligible && (local ? yielding && exchangeStart < noticedAt : exchangeStart > noticedAt);
        const auto *from = interrupted ? &shownSpeaker : candidate ? &exchange->at("from").get_ref<const std::string &>() : nullptr;
        const auto *to = interrupted ? &shownListener : candidate ? &exchange->at("to").get_ref<const std::string &>() : nullptr;
        // A timestamp alone cannot identify a pair or the direction of a reply.
        // On a notice, only ease out a greeting the player has already seen.
        const bool samePair = interrupted || (candidate && shownExchange >= 0 && exchangeStart == shownExchange &&
                                              shownSpeaker == *from && shownListener == *to);
        const bool social = samePair || (candidate && !h.paused && !local);
        shownExchange = -1;
        const size_t absent = observerIndex;
        size_t speaker = absent, listener = absent, departing = absent;
        for (size_t i = 0; i < after.size(); ++i) {
            auto &actor = after[i];
            // Match the local +Z aim baked into the sow and pour poses.
            // Fade with existing eye travel, including the handoff to Water.
            if (actor.load.field && actor.gazeY < 0 && (actor.clip=="plant" || actor.clip=="water")) {
                const float ground=heightAt(actor.x+.9f*std::sin(actor.yaw),actor.z+.9f*std::cos(actor.yaw));
                const float rise=ground-(actor.y-.025f);
                if (std::isfinite(rise) && std::abs(rise)>.025f) {
                    const float slope=std::copysign(std::min(std::abs(rise)-.025f,.18f),rise);
                    actor.gazeY=std::max(-1.f,actor.gazeY*(1.f-1.25f*slope));
                }
            }
            if (!worker(actor) || actor.clip != "idle")
                continue;
            if (exitNotice.at >= 0 && actor.faceTraits == exitNotice.face && actor.id == exitNotice.id)
                departing = i;
            if (h.enabled && rests != j.end() && h.speed < 5 && !h.raid && gesture.is_null()) {
                const auto pose = rests->find(actor.id);
                if (pose != rests->end()) {
                    actor.restTurn = pose->at(0);
                    actor.restTilt = pose->at(1);
                }
            }
            if (h.enabled && holdRest > 0) {
                const auto *old = i<before.size() && before[i].id==actor.id ? &before[i] : nullptr;
                if (!old) {
                    for (const auto &row : before)
                        if (row.id==actor.id) { old=&row; break; }
                }
                if (old && old->clip=="idle" && old->model==actor.model && old->faceTraits==actor.faceTraits &&
                    worker(*old)) {
                    actor.restTurn += holdRest*(old->restTurn-actor.restTurn);
                    actor.restTilt += holdRest*(old->restTilt-actor.restTilt);
                }
            }
            if (social) {
                if (actor.id == *from) speaker = i;
                if (actor.id == *to) listener = i;
            }
            if (choose || !observer.empty()) {
                if (choose) {
                    const float dx = actor.x - tx, dz = actor.z - tz, d = dx*dx + dz*dz;
                    const float interest = localLook ? actor.sociability() : actor.curiosity();
                    float score = d/(1.f+.55f*interest);
                    if (castLook) {
                        // The spell originates beside the crop. Only select a
                        // neighbour facing the actual performer, not the crop.
                        if (!spirit || !(d < rangeSq)) continue;
                        const float x = spirit->x - actor.x, z = spirit->z - actor.z;
                        const float forward = x*std::sin(actor.yaw) + z*std::cos(actor.yaw);
                        const float range = x*x+z*z;
                        if (!(forward > 0 && range > .01f && std::isfinite(range))) continue;
                        const float facing = forward/std::sqrt(range);
                        score *= 1.f + 1.5f*(1.f-facing);
                    }
                    if (d < rangeSq && (!localLook || neighbour(actor, dx, dz, d)) &&
                        (score < best || (score==best && actor.id<observer))) {
                        best = score;
                        observer = actor.id;
                    }
                }
                if (actor.id == observer) observerIndex = i;
            }
        }
        if (parting.at >= 0 || continuousPair) {
            if (canFollow && gesture.is_null() && !local && !quiet)
                finishPair(before, after, elapsed, window.gap, continuousPair);
            else
                parting.at = -1;
        }
        const bool fieldContacts = h.enabled && !h.raid && h.speed<5 && !h.hiring &&
                                   (gesture.is_null() || agricultural);
        const bool acting = fieldContacts && gesture.is_null();
        if (localLook) {
            const bool third = yielding && samePair && speaker < after.size() && listener < after.size() &&
                               speaker != listener && speaker != observerIndex && listener != observerIndex;
            // A visible notice may arrive halfway through a quiet release.
            // Keep its original cutoff and never turn back to the speaker.
            handoverEnd = interrupted && quietAt >= 0 ? float(quietAt + release - noticedAt) :
                          third ? noticeAge + release : 0.f;
            quietAt = -1;
        }
        if (localLook && observerIndex<after.size()) {
            const auto &p=after[observerIndex];
            noticeResponse=1.f;
            if (noticed==wild::acting::Notice::blessing) {
                // Capture intensity once. Repeating the same snapshot keeps the same reaction.
                const auto beat=uint32_t(std::fmod(std::max(0.,noticedAt)*10.,65536.));
                const auto variation=(beat*2654435761u ^ p.faceTraits)>>24;
                noticeResponse=.76f+.24f*float(variation)/255.f;
            } else if (noticed==wild::acting::Notice::arrival && continuousActing) {
                // Keep the welcome quiet while the hands are lowering.
                // Evaluate the release at the event, even on a delayed notice.
                float recovery = 1.f;
                if (p.load.release > 0 && p.load.release < 1.f)
                    recovery = (p.load.release - noticeAge / .35f) / .70f;
                else if (p.step.from == Step::water || p.step.from == Step::harvest)
                    recovery = (p.step.age - noticeAge) / workRelease(p.step.from, Step::rest);
                else {
                    for (const auto &prev:before) {
                        if (prev.id!=p.id || prev.faceTraits!=p.faceTraits || prev.model!=p.model) continue;
                        if (worker(prev) && (prev.load.field || prev.clip=="carry")) recovery = 0.f;
                        break;
                    }
                }
                const float u = std::clamp(recovery,0.f,1.f);
                noticeResponse = 1.f - (.28f-.18f*p.energy())*(1.f-u*u*(3.f-2.f*u));
            }
        }
        // A third neighbour takes over only once both speakers have relaxed.
        // Fit the response inside the original notice and keep two active faces at most.
        const bool stagger = quiet || (local && h.enabled && handoverEnd > 0);
        const float responseAge = stagger ? (noticeAge-handoverEnd)*(1.1f/(1.1f-handoverEnd)) : noticeAge;
        if (observerIndex >= after.size()) observer.clear();
        else if (local && responseAge >= 0) {
            // Inspect a repair directly, without the upward greeting first.
            const float elevation = noticed == Notice::repair ? 0.f : .04f;
            auto &p = after[observerIndex];
            // Keep the crate in sight until the new focus takes over.
            const float down = p.gazeY;
            const float focus = lookAt(p, noticedX, noticedZ, responseAge*1.5f, elevation, !h.enabled);
            if (!h.enabled && noticed == Notice::repair)
                p.gazeY -= wild::acting::repairGaze(responseAge-.055f*(1-p.energy()));
            if (p.load.release > 0) p.gazeY += down*(1-focus);
            if (acting) wild::acting::acknowledge(p, noticed, responseAge, noticeResponse);
        }
        // A speaker who sees the guardian eases straight into tracking it.
        // Compute that endpoint before blending away the greeting.
        if (observerIndex < after.size() && spirit) {
            if (castLook) {
                nextGlance = started + 3.5;
                // Delay only a third observer. Catch up before the head settles.
                const bool third = quiet && interrupted && speaker < after.size() && listener < after.size() &&
                                   observerIndex != speaker && observerIndex != listener;
                castWait = third ? spirit->time + release - noticeAge : 0.f;
            }
            auto &p = after[observerIndex];
            const float t = castWait > 0 && spirit->time < .70f
                ? std::max(0.f,spirit->time-castWait)*(.70f/(.70f-castWait)) : spirit->time;
            const float breath = p.mouth;
            const float down = p.gazeY;
            const float focus = lookAt(p, spirit->x, spirit->z, t, .22f, !h.enabled);
            if (socialEyeHeight(p) > 0) {
                // Keep the surprised mouth. Share vertical tracking between
                // the chin and pupils, including casts lower down a slope.
                const float dx = spirit->x-p.x, dz = spirit->z-p.z;
                const float dy = spirit->y + .28f*spirit->scale - p.y - socialEyeHeight(p);
                const float elevation = std::clamp(std::atan2(dy,std::sqrt(dx*dx+dz*dz)), -.22f,.31f);
                p.mouth = std::max(p.mouth,breath);
                const float follow = p.lift/.22f;
                p.lift = follow*.72f*elevation;
                p.torsoTilt *= .72f*elevation/.22f;
                p.gazeY = beat(t,.025f,.14f,1.18f,1.56f) *
                          std::clamp(3.2f*(elevation-p.lift),-.52f,.28f);
                p.restTilt *= 1-follow;
                p.restTurn *= 1-follow;
            }
            if (p.load.release > 0) p.gazeY += down*(1-focus);
        }
        if (speaker < after.size() && listener < after.size() && speaker != listener &&
            (!yielding || (stagger ? samePair && noticeAge < handoverEnd
                                  : noticeAge < settle && (speaker == observerIndex || listener == observerIndex)))) {
            auto &a = after[speaker], &b = after[listener];
            if (!samePair) {
                shownSpeaker = a.id;
                shownListener = b.id;
            }
            shownExchange = exchangeStart;
            const double cutoff = quiet ? quietAt : noticedAt + (stagger ? handoverEnd-release : 0.f);
            const float t = float((yielding ? cutoff : elapsed)-exchangeStart);
            // Keep the new target as the endpoint. Save only the channels
            // the greeting can write, never copy either actor or its bones.
            constexpr float WorldActor::*channels[] = {
                &WorldActor::glance, &WorldActor::lift, &WorldActor::gazeX, &WorldActor::gazeY,
                &WorldActor::restTurn, &WorldActor::restTilt, &WorldActor::torsoTurn, &WorldActor::torsoTilt,
                &WorldActor::mouth, &WorldActor::smile, &WorldActor::blink};
            float endA[std::size(channels)], endB[std::size(channels)];
            if (yielding) {
                for (size_t n=0; n<std::size(channels); ++n) {
                    endA[n]=a.*channels[n];
                    endB[n]=b.*channels[n];
                }
            }
            if (!interrupted) shownAffinity = std::clamp(exchange->value("affinity",0.f),0.f,1.f);
            const float familiarity = shownAffinity;
            const float lead=lookAt(a, b.x, b.z, t, .055f, !h.enabled);
            const float delay = std::max(.26f,.60f-.30f*b.sociability()-.15f*familiarity);
            // Fit even a hesitant reply inside the reserved 2.1 seconds.
            const float answerAge=(t-delay)*(1.65f/(2.05f-delay));
            const float answerFocus=lookAt(b, a.x, a.z, answerAge, -.07f, !h.enabled);
            auto warmth = [familiarity](const WorldActor &p) {
                const float base = .32f+.66f*p.sociability();
                return base + (1-base)*.76f*familiarity;
            };
            const float moodA=a.smile, moodB=b.smile;
            a.smile = std::clamp(a.lift/.055f,0.f,1.f)*warmth(a);
            b.smile = std::clamp(-b.lift/.07f,0.f,1.f)*warmth(b);
            // Brief recognition nod, after the eyes have met. Never alter the root.
            const float phase = std::clamp((t-delay-.33f)/.52f,0.f,1.f);
            const float nod = std::sin(3.14159265f*phase);
            if (!h.enabled) {
                // Keep the familiar smile timing without using a head turn or nod.
                auto hello=[](const WorldActor &p,float t) {
                    return wild::acting::beat(t,.17f,.59f-.20f*p.energy(),1.1f,1.65f);
                };
                a.smile=hello(a,t)*warmth(a);
                b.smile=hello(b,answerAge)*warmth(b);
                float target=0;
                wild::acting::eyeTarget(a,b,target);
                a.gazeY=lead*std::clamp(3.2f*target,-.52f,.28f);
                b.gazeY=answerFocus*std::clamp(-3.2f*target,-.52f,.28f);
            } else b.lift -= .13f*familiarity*nod*nod;
            if (!acting) {
                a.mouth = std::max(a.mouth,.18f*a.smile);
                b.mouth = std::max(b.mouth,.12f*b.smile);
            } else {
                // Yield to a nearby spontaneous blink. Compare centres once in
                // exchange time so the weight stays fixed through the gesture.
                float room = 1.f;
                if (familiarity>.35f && t-delay>.49f && t-delay<.72f) {
                    const double centre = exchangeStart + delay + .575;
                    const float gap = float(wild::acting::blinkPhase(a.faceTraits,centre-.100,true));
                    room -= wild::acting::beat(gap,-.72f,-.48f,.48f,.72f);
                }
                wild::acting::reply(a,b,t,delay,familiarity,room);
            }
            // Speech follows the exchange, independently of the resting smile.
            a.smile=wild::acting::greetingSmile(moodA,a.smile);
            b.smile=wild::acting::greetingSmile(moodB,b.smile);
            if (yielding) {
                const float u = stagger ? std::clamp(1.f-(handoverEnd-noticeAge)/release,0.f,1.f) : noticeAge/settle;
                const float mix=u*u*(3.f-2.f*u);
                for (size_t n=0; n<std::size(channels); ++n) {
                    const auto member=channels[n];
                    a.*member += mix*(endA[n]-a.*member);
                    b.*member += mix*(endB[n]-b.*member);
                }
            }
        }
        if (exitNotice.at >= 0) {
            const bool cut = exitNotice.castSpan > 0;
            const float u = float((elapsed-exitNotice.at)/(cut ? exitNotice.castSpan : release));
            if (departing == absent || !(u >= 0 && u < 1)) exitNotice.at = -1;
            else {
                const float weight = 1-u*u*(3-2*u);
                // Leave mouth and smile with the current mood on a repeated spell.
                const size_t count = cut ? 6 : std::size(noticeChannels);
                for (size_t k=0; k<count; ++k) {
                    auto &value = after[departing].*noticeChannels[k];
                    value += weight*(exitNotice.start[k]-value);
                }
            }
        }
        inspectField(j, elapsed, h.enabled && !h.raid && !h.hiring && h.speed<5 && !local &&
                     !social && !yielding && gesture.is_null() && parting.at<0 && exitNotice.at<0,
                     h.paused, after);
        // Put optional contacts after gameplay overlays and casts in the bounded draw list.
        if (j.contains("village")) {
            std::array<unsigned,24> lifts;
            unsigned count=0;
            for (const auto &row : j.at("village")) {
                if (effects.size() >= 128) break;
                WorldEffect e;
                e.kind = "village-" + row.at(0).get<std::string>();
                e.x = row.at(1); e.z = row.at(2);
                e.age = row.at(3); e.duration = row.at(4);
                e.y = heightAt(e.x, e.z);
                // Only idle neighbours follow a farm spell. Workers keep
                // the same owner and reaction until their marker expires.
                if (fieldContacts && std::isfinite(e.y) && e.age >= 0 && e.age < e.duration) {
                    const bool onset=window.previousShown && window.gap>0 && window.gap<=.25 &&
                                     e.age<=window.gap+.00001;
                    const auto &kind=row.at(0).get_ref<const std::string &>();
                    if (onset && kind=="lift" && e.age<.55f && count<lifts.size())
                        lifts[count++]=unsigned(effects.size());
                    else
                        wild::acting::contact(after,kind,e.x,e.z,e.age,elapsed-e.age,&contactOwners,nullptr,&e);
                }
                if (std::isfinite(e.y) && e.age >= 0 && e.age < e.duration)
                    effects.push_back(std::move(e));
            }
            if (count>1) shareLifts(after,before,effects,lifts.data(),count,elapsed,contactOwners);
            for (unsigned i=0;i<count;++i) {
                const auto &e=effects[lifts[i]];
                wild::acting::contact(after,"lift",e.x,e.z,e.age,elapsed-e.age,&contactOwners,&before);
            }
        }
    }
};
} // namespace wild::acting
