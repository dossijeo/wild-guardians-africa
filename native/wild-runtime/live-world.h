#pragma once
#include "world-controls.h"
#include "gameplay-music-inbox.h"
#include "village-acting.h"
#include "world-items-json.h"
#include "live-pipe.h"
#include "async-start.h"
#include "session-sound.h"
#include "paused-campaign.h"
#include "session-clock-selection.h"
#include "field-audio-dispatch.h"
#include "tutorial-flow.h"
#include "tutorial-profile.h"
#include "tutorial-pause.h"
#include "guide-query.h"
#include "session-command-adapter.h"
#include "visual-publication.h"
#ifdef WILD_NATIVE_ANIMALS
#include "motion/live-animal.h"
#include "motion/live-hit.h"
#ifdef WILD_NATIVE_IMPACTS
#include "motion/impact-playback.h"
#endif
#endif
#include <cstdlib>
#include <json.hpp>
#include <optional>

// Rendering samples two consecutive publications. Never advance the local
// presentation past the last state the authority actually committed.
class LiveWorld {
    using Json = nlohmann::json;
    std::unique_ptr<LivePipe> pipe = std::make_unique<LivePipe>();
    AsyncStart<LivePipe> starter;
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    bool threadedFrames_ = false;
    std::shared_ptr<const wild::campaign::FrameBody> projectedBody_;
    std::vector<wild::campaign::ExitView> projectedExits_;
    void acceptBody(std::shared_ptr<const wild::campaign::FrameBody> body) {
        // A short recovery tail can span several publications. Consume
        // each immutable exit once, even when intermediate views were skipped.
        projectedExits_.clear();
        if (body) {
            for (const auto &exit : body->exits) {
                if (projectedBody_ && std::find(projectedBody_->exits.begin(),
                        projectedBody_->exits.end(), exit) != projectedBody_->exits.end())
                    continue;
                projectedExits_.push_back(*exit);
            }
        }
        projectedBody_ = std::move(body);
    }
#endif
    bool startingPipe = false, applicationSuspended = false;
    Json startRequest;
    Uint64 requestNs = 0, dispatchNs = 0;
    DefenseSound sounds;
    std::optional<WaterSound> water;
    SessionSound sound{sounds, water};
    void applyWater(const Json &events, const WorldCamera &camera) {
        try {
            dispatchFieldAudio(events, camera.x, camera.z,
                               [&](const auto &kind, const auto &worker, const auto &task, const auto &target,
                                   float factor) { sound.field(kind, worker, task, target, factor); });
        } catch (const std::exception &error) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Field audio: %s", error.what());
            sound.closeField();
        }
    }
    std::vector<WorldEffect> effects;
    std::string observer;
    double lastGesture = -1, nextGlance = 0;
    double noticedAt = -10;
    wild::acting::Notice noticed = wild::acting::Notice::arrival;
    float noticedX = 0, noticedZ = 0;
    Profile profile;
    uint64_t sessionSerial = 0;
    int pendingMovie = 0;
    bool moviePlaying = false;
    GameplayMusicInbox score;
    std::unique_ptr<PausedCampaign> testing, retiring;
    bool pendingFocus = false;
    void detach() {
        if (!testing)
            return;
        testing->retire();
        retiring = std::move(testing);
        pendingFocus = false;
    }
    std::vector<WorldActor> before, after, visible;
    std::string sent;
    Json queued;
    double elapsed = 0, accumulated = 0;
    float workerSpan = 0;
    float blend = 1, period = .05f, notice = 0;
    bool english = false, stopped = false;
#ifdef WILD_NATIVE_ANIMALS
    bool nativeAnimals = false;
#ifdef WILD_NATIVE_IMPACTS
    wild::motion::ImpactPlayback *impactPlayback = nullptr;
#endif
    std::vector<wild::motion::LiveHit> animalHits_;
    double animalBefore_ = 0;
    bool animalClockReady_ = false;
#endif
    bool tutorialEnabled = false, authorityPaused = false, guidePaused = false;
    TutorialFlow tutorialFlow;
    GuideQuery guide;
    std::optional<GuideRequest> issuedGuide;
    bool guideYield = false;
    std::optional<TutorialDismiss> pendingDismiss;
    bool profileAvailable = true;
    size_t units = 0;
    uint64_t projectedSession = 0, projectedSequence = 0;
    void message(LiveHud &h, const char *es, const char *en, float duration = 3) {
        h.message = english ? en : es;
        h.saveConfirmation = false;
        notice = duration;
    }
    void send(Json request) {
        sent = request.at("action").get<std::string>();
#ifdef WILD_NATIVE_IMPACTS
        if (impactPlayback && impactPlayback->needsPalettes() && sent == "advance")
            request["restoreImpactPalettes"] = 1;
#endif
        pipe->send(request.dump());
    }
    void applyTutorial(const Json &j) {
        if (!tutorialEnabled)
            return;
        const auto &tutorial = j.at("tutorial");
        const auto records = tutorial.at("profileRecords").get<std::vector<std::string>>();
        if (profileAvailable && !records.empty()) {
            try {
                TutorialProfileStore(profile.root).add(records);
            } catch (const std::exception &e) {
                profileAvailable = false;
                SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Tutorial profile: %s", e.what());
            }
        }
        if ((sent == "tutorialDismiss" || sent == "tutorialSkip") && !tutorialFlow.resolve(reading))
            throw std::runtime_error("Tutorial ticket mismatch");
        const auto &p = j.at("hiring") == true ? tutorial.at("hiringNarration") : tutorial.at("presentation");
        std::optional<TutorialView> next;
        if (!p.is_null()) {
            TutorialView value;
            value.id = p.at("id").get<std::string>();
            if (p.contains("variant") && !p.at("variant").is_null())
                value.variant = p.at("variant").get<std::string>();
            value.language = english ? "en" : "es";
            value.text = p.at("text").get<std::string>();
            value.reading = p.value("reading", false);
            value.canSkip = p.value("canSkip", false);
            if (value.id.empty() || value.text.size() > 65536)
                throw std::runtime_error("Invalid tutorial presentation");
            next = std::move(value);
        }
        if (SDL_getenv("WG_FRAME_TRACE") && next && (!reading.view() || reading.view()->id != next->id))
            SDL_Log("WG_TUTORIAL confirmed=%s lang=%s", next->id.c_str(), next->language.c_str());
        tutorialFlow.apply(reading, std::move(next));
    }
    void defense(LiveHud &h, const WorldFrame &frame, const Json &d) {
        d.at("unlocked").get_to(h.unlocked);
        d.at("enabled").get_to(h.enabled);
        d.at("capacity").get_to(h.capacity);
        d.at("cost").get_to(h.cost);
        h.canCenter = d.at("canCenter");
        h.canWall = d.at("canWall");
        h.canBless = d.at("canBless");
        h.cooldown = d.at("cooldown");
        auto targets = [&](const char *name, std::vector<LiveTarget> &list) {
            list.clear();
            for (const auto &row : d.at(name)) {
                LiveTarget t;
                t.id = row.at(0);
                t.x = row.at(1);
                t.z = row.at(2);
                t.y = frame.heightAt(t.x, t.z);
                t.radius = row.at(3);
                t.eligible = row.at(4);
                if (std::isfinite(t.y))
                    list.push_back(std::move(t));
            }
        };
        targets("beasts", h.beasts);
        targets("crops", h.crops);
        targets("blessings", h.blessings);
        // Older producers lack both fields; never retain a prior repair target.
        h.canRepair = false;
        h.repairs.clear();
        if (d.contains("canRepair") && d.contains("repairs")) {
            h.canRepair = d.at("canRepair");
            targets("repairs", h.repairs);
        }
        effects.clear();
        for (const auto &v : d.at("effects")) {
            WorldEffect e;
            e.kind = v.at(0);
            e.x = v.at(1);
            e.z = v.at(2);
            e.y = frame.heightAt(e.x, e.z);
            e.radius = v.at(3);
            e.age = v.at(4);
            e.duration = v.at(5);
            if (std::isfinite(e.y))
                effects.push_back(std::move(e));
        }
    }
    static uint32_t faceTraits(const std::string &person) {
        // Mix the persistent person ID, not the daily contract or drawing order.
        uint32_t h = 2166136261u;
        for (unsigned char c : person) h = (h ^ c) * 16777619u;
        h = (h ^ (h >> 16)) * 0x7feb352du;
        h = (h ^ (h >> 15)) * 0x846ca68bu;
        return std::max(1u,h ^ (h >> 16));
    }
    static double blinkPhase(uint32_t seed, double clock, bool centred) {
        // Stagger neighbours with stable offsets, without consuming simulation RNG.
        const double period = 3.2 + 2.1 * (seed & 255) / 255.;
        const double t = std::fmod(clock + period * (seed >> 8) / 16777216., period);
        return centred && t > period*.5 ? t-period : t;
    }
    static float blinkAt(uint32_t seed, double clock) {
        const double t = blinkPhase(seed,clock,false);
        const float u = float(std::clamp(std::min(t/.085, (.235-t)/.12),0.,1.));
        return u*u*(3-2*u);
    }
    static void lookAt(WorldActor &p, float x, float z, float age, float elevation) {
        const auto smooth = [](float t) { t = std::clamp(t, 0.f, 1.f); return t*t*(3.f-2.f*t); };
        const float look = smooth((age-.17f)/(.42f-.20f*p.energy()))*smooth((1.65f-age)/.55f);
        const float angle = std::atan2(x-p.x, z-p.z);
        const float bearing = std::remainder(angle-p.yaw, 6.2831853f);
        p.glance = look * std::clamp(bearing, -.56f, .56f);
        // Eyes acquire the target before the head, then relax as it catches up.
        const float focus = smooth((age-.025f)/.115f)*smooth((1.56f-age)/.38f);
        p.gazeX = focus * std::clamp((bearing-p.glance*.82f)*2.8f,-1.f,1.f);
        p.lift = look * elevation;
        p.gazeY = focus * (elevation-.65f*p.lift)*4.f;
        if (elevation > .15f) p.mouth = (.18f+.34f*p.curiosity())*look*smooth((1.18f-age)/.55f);
        // Shoulders follow the head rather than starting on the same frame.
        const float follow = smooth((age-.31f)/.44f)*smooth((1.65f-age)/.46f);
        p.torsoTurn = follow * std::clamp(bearing*.28f, -.16f, .16f)*(.58f+.42f*p.energy());
        p.torsoTilt = follow * elevation * .23f;
    }
    void summon(const Json &gesture, const WorldFrame &frame, size_t observerIndex, bool castActing) {
        if (gesture.is_null())
            return;
        // Match the producer's clock before rounding shader/clip time to float.
        const double since = elapsed - gesture.at("at").get<double>();
        if (since < 0 || since >= 2.2)
            return;
        const float age = float(since);
        const auto &contact = gesture.at("contact");
        const auto &origin = gesture.at("origin");
        const auto kind = gesture.at("kind").get<std::string>();
        WorldActor spirit;
        spirit.id = "summoned-guardian";
        spirit.model = "guardian";
        spirit.clip = kind == "shield"     ? "Spell_Shield"
                      : kind == "growth"   ? "Spell_Grow"
                      : kind == "multiply" ? "Spell_Multiply"
                                           : "Spell_Attack";
        const float tx = contact.at("x"), tz = contact.at("z"), ty = contact.at("y");
        // The attack carries its exact origin. A ground cast without a pointer
        // witness places the presentation beside the confirmed contact.
        spirit.x = origin.is_null() ? tx - 2.f : origin.at("x").get<float>();
        spirit.z = origin.is_null() ? tz + 2.f : origin.at("z").get<float>();
        spirit.y =
            origin.is_null() ? frame.heightAt(spirit.x, spirit.z) + 2.25f : origin.at("y").get<float>();
        if (!std::isfinite(spirit.y))
            return;
        spirit.yaw = std::atan2(tx - spirit.x, tz - spirit.z);
        spirit.time = age;
        spirit.castActing = castActing;
        spirit.scale = 2.4f;
        if (observerIndex < after.size())
            lookAt(after[observerIndex], spirit.x, spirit.z, age, .22f);
        after.push_back(spirit);
        effects.push_back({"cast-" + kind, spirit.x, spirit.y, spirit.z, 1.f, age, 2.2f, tx, ty, tz});
    }
    void applyAudioEffects(const Json &j, const WorldCamera &camera) {
        if (j.contains("cues"))
            for (const auto &cue : j.at("cues")) {
                const auto &name = cue.get_ref<const std::string &>();
                if (!score.defer(name)) sound.cue(name);
            }
        if (j.contains("waterAudio"))
            applyWater(j.at("waterAudio"), camera);
        if (j.contains("sowAudio"))
            applyWater(j.at("sowAudio"), camera);
        if (j.contains("harvestAudio"))
            applyWater(j.at("harvestAudio"), camera);
    }
    void applyResultEffects(WorldControls &controls, const Json &j, const std::string &note) {
        auto &h = controls.live;
        if (sent != "advance" && (!tutorialEnabled || queued.is_null()))
            h.busy = false;
        feedback(controls, sent, note);
        if (j.contains("save")) {
            try {
                profile.saveCopy(j.at("save").get<std::string>());
                message(h, "Copia guardada en Continuar", "Copy saved in Continue");
                h.saveConfirmation = true;
                SDL_Log("Campaign saved to a new slot");
            } catch (const std::exception &error) {
                SDL_Log("Save: %s", error.what());
                message(h, "No se pudo guardar la copia", "Could not save this copy");
            }
        }
        finishReply(h, j.at("pauses"), j.at("result"));
        // Campaign movies use the authority's own boundary. A gallery playback
        // never goes through this session and cannot award a result.
        if (j.contains("music")) {
            if (sent == "cinematicStart") {
                if (note.empty()) moviePlaying = true;
                else pendingMovie = 0;
            } else if (sent == "cinematicFinish") {
                pendingMovie = 0;
            } else if (!pendingMovie && score.frame.dueCinematicAct) {
                pendingMovie = score.frame.dueCinematicAct;
                h.busy = true;
                send({{"action","cinematicStart"},{"act",pendingMovie}});
            }
        }
    }
    void feedback(WorldControls &controls, const std::string &sent, const std::string &note) {
        auto &h = controls.live;
        if (sent == "extra" && note.empty())
            controls.extraAccepted();
        if (!note.empty()) {
            if (sent == "save")
                message(h, "No se puede guardar en este instante", "Cannot save at this moment");
            else if (sent == "hire" || sent == "extra")
                message(h, "Revisa el equipo y el presupuesto", "Check your crew and budget");
            else if (sent == "attack")
                message(h, "Elige una bestia activa en pie", "Select an active standing beast");
            else if (note == "target-unavailable")
                message(h, "Objetivo ya no disponible", "Target no longer available");
            else if (sent == "shield")
                message(h, "Elige un área despejada para el escudo", "Choose a clear area for the shield");
            else if (sent == "repair") {
                const char *reason = "This target cannot be repaired";
                if (note == "No necesita reparación")
                    reason = "No repair needed";
                else if (note == "Fondos insuficientes")
                    reason = "Insufficient funds";
                else if (note == "Esta acción no está disponible ahora")
                    reason = "Repair is unavailable right now";
                else if (note.rfind("Mañana necesita manos", 0) == 0)
                    reason = "Keep the last 30 coins for hiring tomorrow";
                message(h, note == "rejected" ? "No se puede reparar este objetivo" : note.c_str(), reason);
            } else if (sent == "growth" || sent == "multiply" || sent == "bless")
                message(h, note == "rejected" ? "Ese objetivo no admite esta magia" : note.c_str(),
                        "This target cannot receive that power");
            else if (sent == "wall")
                message(h, "Revisa el trazado del muro y el saldo", "Check the wall path and your budget");
            else if (note.find("saldo") != std::string::npos || note.find("dinero") != std::string::npos)
                message(h, "Saldo insuficiente", "Insufficient funds");
            else
                message(h, "Ese lugar no está disponible", "That spot is unavailable");
        } else if (sent == "wall")
            message(h, "Muralla construida", "Wall built");
        else if (sent == "bless")
            message(h, "Bendición aplicada", "Blessing applied");
        else if (sent == "repair")
            message(h, "Reparación solicitada", "Repair requested");
    }
    void finishReply(LiveHud &h, const Json &pauseList, const Json &result) {
        if (tutorialEnabled) {
            const auto pauses =
                tutorialPauseState(pauseList.get<std::vector<std::string>>(), !result.is_null());
            authorityPaused = pauses.blocksAdvance();
            guidePaused = pauses.guide;
        }
        if (!result.is_null() || (!tutorialEnabled && !pauseList.empty() && !h.hiring && !pendingMovie)) {
            stopped = true;
            h.paused = true;
            message(h, "Campaña detenida. Consulta Información", "Campaign stopped. Open Information", 60);
        }
    }
    void receiveImpl(Campaign &game, WorldFrame &frame, WorldControls &controls, const Json &j,
                     bool visualOnly) {
        auto &h = controls.live;
        if (!visualOnly && j.contains("error"))
            throw std::runtime_error(j.at("error").get<std::string>());
        if (!visualOnly)
            applyTutorial(j);
        const auto note = visualOnly ? std::string{} : j.value("note", "");
        if (!visualOnly && (sent != "advance" || !note.empty()))
            SDL_Log("Campaign %s day=%d time=%.2f actors=%zu note=%s", sent.c_str(), j.at("day").get<int>(),
                    j.at("time").get<double>(), j.at("actors").size(), note.c_str());
        game.day = j.at("day");
        game.time = j.at("time");
        game.nights = j.at("nights");
        game.money = int(j.at("money").get<double>());
        h.energy = j.at("energy");
        game.workers = j.at("workers");
        h.youngWage = j.at("wages").at(0);
        h.olderWage = j.at("wages").at(1);
        h.hiring = j.at("hiring");
        h.center = j.at("center");
        h.extra = j.at("extra");
        const bool previousRaid = h.raid;
        h.raid = j.at("raid");
        defense(h, frame, j.at("defense"));
        if (!visualOnly && previousRaid != h.raid && SDL_getenv("WG_FRAME_TRACE"))
            SDL_Log("WG_RAID active=%d day=%d time=%.3f beasts=%zu speed=%d at_ns=%llu", int(h.raid),
                    game.day, game.time, h.beasts.size(), h.speed,
                    static_cast<unsigned long long>(SDL_GetTicksNS()));
        if (!visualOnly) {
            if (j.contains("music")) {
                score.accept(j.at("music"), sessionSerial);
                h.outcome = j.at("result") == "victory" ? 1 : j.at("result") == "defeat" ? -1 : 0;
                if (sent == "continuePostgame" && !h.outcome) {
                    stopped = h.paused = false;
                    h.message.clear();
                }
            }
            applyAudioEffects(j, controls.camera);
        }
        const auto at = j.at("elapsed").get<double>();
#ifdef WILD_NATIVE_ANIMALS
        if (nativeAnimals) {
            const double previousAnimalTime = animalClockReady_ ? animalElapsed() : at;
            if (!std::isfinite(at) || at < 0 || (animalClockReady_ && at < previousAnimalTime))
                throw std::runtime_error("Invalid animal clock");
            animalBefore_ = previousAnimalTime;
            animalClockReady_ = true;
            animalHits_.clear();
        }
#endif
        // before is the last displayed pose, possibly partway through a publication.
        const float gap = float(at - elapsed);
        workerSpan = gap > 0 && gap <= .25f && h.speed < 5
            ? std::min(.25f, gap + (1-blend)*workerSpan) : 0.f;
        period = std::clamp(gap / h.speed, .016f, .25f);
        elapsed = at;
        h.active = true;
        if (!visualOnly)
            applyResultEffects(controls, j, note);
#ifdef WILD_NATIVE_ANIMALS
        if (nativeAnimals ? (!j.contains("nativeAnimals") || j.at("nativeAnimals") != 1)
                          : j.contains("nativeAnimals"))
            throw std::runtime_error("Invalid native animal marker");
#endif
        before = visible;
        after.clear();
        // Select at most one listener while projecting the existing rows. A cast
        // never changes listeners if work or flight takes over mid-gesture.
        const auto &gesture = j.at("gesture");
        const bool agricultural = !h.raid && !gesture.is_null() &&
                                  (gesture.at("kind") == "growth" || gesture.at("kind") == "multiply");
        const double started = agricultural ? gesture.at("at").get<double>() : -1;
        const double age = elapsed - started;
        const bool castLook = agricultural && started != lastGesture && started >= nextGlance && age >= 0 && age < .25;
        if (castLook) nextGlance = started + 3.5;
        // A neighbour can notice an arrival or a completed job, never the request.
        // Keep the point after the flecks expire so the head can settle naturally.
        bool localLook = false;
        if (gesture.is_null() && !h.raid && elapsed >= nextGlance && elapsed >= noticedAt+3.5 && j.contains("village")) {
            for (const auto &row : j.at("village")) {
                if (row.at(0) != "arrival" && row.at(0) != "repair" && row.at(0) != "bless") continue;
                const double delay = row.at(3);
                if (delay < 0 || delay >= .25) continue;
                noticed = row.at(0) == "repair" ? wild::acting::Notice::repair :
                          row.at(0) == "bless" ? wild::acting::Notice::blessing : wild::acting::Notice::arrival;
                noticedAt = elapsed-delay;
                noticedX = row.at(1); noticedZ = row.at(2);
                localLook = true;
                break;
            }
        }
        const bool local = gesture.is_null() && !h.raid && elapsed >= noticedAt && elapsed < noticedAt+1.1;
        if (localLook || (!local && (!agricultural || age >= 1.65)) || started != lastGesture) observer.clear();
        const bool choose = castLook || localLook;
        lastGesture = started;
        const float tx = castLook ? gesture.at("contact").at("x").get<float>() : noticedX;
        const float tz = castLook ? gesture.at("contact").at("z").get<float>() : noticedZ;
        const float rangeSq = localLook ? 25.f : 49.f;
        float best = rangeSq;
        size_t observerIndex = j.at("actors").size();
        const auto exchange = j.find("exchange");
        const auto rests = j.find("rests");
        const auto emotions = j.find("emotions");
        const bool social = exchange != j.end() && gesture.is_null() && !h.raid && !local &&
                            !h.hiring && !h.paused && h.speed < 5;
        const size_t absent = observerIndex;
        size_t speaker = absent, listener = absent;
        for (const auto &a : j.at("actors")) {
            WorldActor actor;
#ifdef WILD_NATIVE_ANIMALS
            if (a.is_object()) {
                if (!nativeAnimals || !wild::motion::decodeLiveAnimal(a, at, actor))
                    throw std::runtime_error("Invalid native animal row");
                if (a.contains("magicImpact")) {
                    wild::motion::LiveHit hit{};
                    if (!wild::motion::readLiveHit(a, actor.sampleId, hit) ||
                        std::any_of(animalHits_.begin(), animalHits_.end(),
                                    [&](const auto &prior) { return prior.id == hit.id; }))
                        throw std::runtime_error("Invalid or duplicate animal impact");
                    animalHits_.push_back(hit);
                } else if (controls.allowsActing() && h.raid && h.speed<5) {
                    const auto &state=a.at("status").get_ref<const std::string &>();
                    if (state=="entering") actor.stance=WorldActor::Stance::enter;
                    else if (state=="waiting") actor.stance=WorldActor::Stance::pause;
                    else if (state=="retreating") actor.stance=WorldActor::Stance::leave;
                }
            } else
#endif
            {
                actor.id = a.at(0);
                actor.model = a.at(1);
                actor.clip = a.at(2);
                actor.x = a.at(3);
                actor.z = a.at(4);
                actor.yaw = a.at(5);
                actor.time = a.at(6);
                if (a.size() > 7)
                    actor.recoveryExit = a.at(7);
                if (actor.id.rfind("worker-",0) == 0) {
                    actor.faceTraits = faceTraits(a.size() > 8 && a.at(8).is_string() ?
                        a.at(8).get_ref<const std::string &>() : actor.id);
                    if (a.size() > 9) actor.temperament = a.at(9).get<uint32_t>();
                }
            }
            actor.y = frame.heightAt(actor.x, actor.z) + .025f;
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
            // The navigation owner may shorten a physical displacement. Use
            // the accepted XZ and only the vertical origin from the solver.
            if (!actor.sampleId && actor.id.rfind("animal-", 0) == 0) {
                if (threadedFrames_) {
                    const auto *pose = projectedBody_ ? projectedBody_->find(actor.id) : nullptr;
                    if (!pose)
                        continue;
                    actor.y = static_cast<float>(pose->origin[1]);
                    actor.yaw = 0;
                    actor.bones = pose->bones;
                } else if (pipe->framed()) {
                    auto *pose = pipe->frames.find(actor.id);
                    if (!pose)
                        continue;
                    actor.y = static_cast<float>(pose->origin[1]);
                    actor.yaw = 0;
                    actor.bones = std::move(pose->bones);
                }
            }
#endif
            for (const auto &pose : j.at("palettes")) {
                if (pose.at(0) != actor.id)
                    continue;
                if (actor.sampleId)
                    throw std::runtime_error("Conflicting animal pose sources");
                actor.x = pose.at(1);
                actor.y = pose.at(2);
                actor.z = pose.at(3);
                actor.yaw = 0;
                pose.at(4).get_to(actor.bones);
                break;
            }
            if (std::isfinite(actor.y)) {
                if (h.speed < 5 && actor.id.rfind("worker-",0) == 0 && actor.bones.empty() &&
                    actor.clip != "fall" && actor.clip != "getup" && actor.recoveryExit == 0)
                    actor.blink = blinkAt(actor.faceTraits,elapsed);
                if (actor.faceTraits && h.speed < 5 && actor.recoveryExit == 0) {
                    const float effort = wild::acting::workEffort(actor);
                    if (h.raid && actor.clip == "run") {
                        actor.mouth = .36f+.20f*effort;
                        actor.smile = -.55f;
                    } else if (actor.clip == "carry" || actor.clip == "Dig" || actor.clip == "harvest") {
                        actor.mouth = (.24f-.12f*actor.energy())*effort;
                        actor.smile = wild::acting::effortSmile(actor,effort);
                    }
                }
                if (rests != j.end() && h.speed < 5 && !h.raid && gesture.is_null() &&
                    actor.clip == "idle" && actor.recoveryExit == 0 && actor.bones.empty()) {
                    const auto pose = rests->find(actor.id);
                    if (pose != rests->end()) {
                        actor.restTurn = pose->at(0);
                        actor.restTilt = pose->at(1);
                    }
                }
                if (emotions != j.end() && actor.faceTraits && h.speed < 5 && actor.recoveryExit == 0 &&
                    actor.bones.empty() && actor.clip != "fall" && actor.clip != "getup") {
                    const auto mood = emotions->find(actor.id);
                    if (mood != emotions->end())
                        actor.expressMood(mood->at(0).get<float>()/255.f,mood->at(1).get<float>()/255.f,
                                          mood->at(2).get<float>()/255.f,mood->at(3).get<float>()/255.f,h.raid);
                }
                if (social && actor.clip == "idle" && actor.recoveryExit == 0 && actor.bones.empty()) {
                    if (actor.id == exchange->at("from")) speaker = after.size();
                    if (actor.id == exchange->at("to")) listener = after.size();
                }
                if ((choose || !observer.empty()) && actor.clip == "idle" && actor.recoveryExit == 0 &&
                    actor.bones.empty() && actor.id.rfind("worker-", 0) == 0) {
                    if (choose) {
                        const float dx = actor.x - tx, dz = actor.z - tz, d = dx*dx + dz*dz;
                        const bool neighbour = d > .64f && dx*std::sin(actor.yaw)+dz*std::cos(actor.yaw) < 0;
                        const float interest = localLook ? actor.sociability() : actor.curiosity();
                        const float score = d/(1.f+.55f*interest);
                        if (d < rangeSq && score < best && (!localLook || neighbour)) {
                            best = score;
                            observer = actor.id;
                        }
                    }
                    if (actor.id == observer) observerIndex = after.size();
                }
                after.push_back(std::move(actor));
            }
        }
#ifdef WILD_NATIVE_IMPACTS
        if (impactPlayback)
            impactPlayback->accept(j, animalHits_, frame);
#endif
        const bool acting = controls.allowsActing() && !h.raid && h.speed<5 && !h.hiring && gesture.is_null();
        if (observerIndex >= after.size()) observer.clear();
        else if (local) lookAt(after[observerIndex], noticedX, noticedZ, float(elapsed-noticedAt)*1.5f, .04f);
        if (local && acting && observerIndex < after.size())
            wild::acting::acknowledge(after[observerIndex], noticed, float(elapsed-noticedAt));
        if (speaker < after.size() && listener < after.size() && speaker != listener) {
            auto &a = after[speaker], &b = after[listener];
            const double exchangeStart = exchange->at("at").get<double>();
            const float t = float(elapsed-exchangeStart);
            const float familiarity = std::clamp(exchange->value("affinity",0.f),0.f,1.f);
            lookAt(a, b.x, b.z, t, .055f);
            const float delay = std::max(.26f,.60f-.30f*b.sociability()-.15f*familiarity);
            // Fit even a hesitant reply inside the reserved 2.1 seconds.
            lookAt(b, a.x, a.z, (t-delay)*(1.65f/(2.05f-delay)), -.07f);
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
            b.lift -= .13f*familiarity*nod*nod;
            if (!acting) {
                a.mouth = std::max(a.mouth,.18f*a.smile);
                b.mouth = std::max(b.mouth,.12f*b.smile);
            } else {
                // Yield to a nearby spontaneous blink. Compare centres once in
                // exchange time so the weight stays fixed through the gesture.
                float room = 1.f;
                if (familiarity>.35f && t-delay>.49f && t-delay<.72f) {
                    const double centre = exchangeStart + delay + .575;
                    const float gap = float(blinkPhase(a.faceTraits,centre-.100,true));
                    room -= wild::acting::beat(gap,-.72f,-.48f,.48f,.72f);
                }
                wild::acting::reply(a,b,t,delay,familiarity,room);
            }
            // Speech follows the exchange, independently of the resting smile.
            a.smile=wild::acting::greetingSmile(moodA,a.smile);
            b.smile=wild::acting::greetingSmile(moodB,b.smile);
        }
        summon(gesture, frame, observerIndex, controls.allowsActing() && h.speed<5);
        // Put optional contacts after gameplay overlays and casts in the bounded draw list.
        if (j.contains("village")) {
            for (const auto &row : j.at("village")) {
                if (effects.size() >= 128) break;
                WorldEffect e;
                e.kind = "village-" + row.at(0).get<std::string>();
                e.x = row.at(1); e.z = row.at(2);
                e.age = row.at(3); e.duration = row.at(4);
                e.y = frame.heightAt(e.x, e.z);
                if (acting && std::isfinite(e.y) && e.age >= 0 && e.age < e.duration)
                    wild::acting::contact(after,row.at(0).get_ref<const std::string &>(),e.x,e.z,e.age,elapsed-e.age);
                if (std::isfinite(e.y) && e.age >= 0 && e.age < e.duration)
                    effects.push_back(std::move(e));
            }
        }
        blend = (h.hiring || h.paused) ? 1 : 0;
        // The buildings of the village remain static. Only the player's
        // structures and living plants change between consecutive commands.
        const auto &placed = j.at("placed");
        if (!visualOnly && (sent == "recommended" || sent == "center") && note.empty()) {
            for (const auto &s : placed.at("structures"))
                if (s.at("kind") == "center" && s.at("status") == "intact") {
                    controls.focusCenter(s.at("x").get<float>(), s.at("z").get<float>());
                    break;
                }
        }
        game.buildings = int(placed.at("structures").size());
        game.plants = int(placed.at("plants").size());
        frame.items.resize(units);
        populatePlacedWorld(frame, placed);
        const double t = game.time;
        frame.night = t >= 300       ? float(1 - std::exp(-(t - 300) * 2.4))
                      : game.day > 1 ? float(std::exp(-t * 2.4))
                                     : 0;
        if (frame.night < .0001f)
            frame.night = 0;
        if (frame.night > .9999f)
            frame.night = 1;
    }
    void receive(Campaign &game, WorldFrame &frame, WorldControls &controls, const Json &j) {
        receiveImpl(game, frame, controls, j, false);
    }
    void countVillageUnits(const WorldFrame &frame) {
        units = 0;
        while (units < frame.items.size() && frame.items[units].mesh.rfind("unit:", 0) == 0)
            ++units;
    }
    void interpolate(const WorldFrame &frame, float dt) {
        blend = std::min(1.f, blend + dt / period);
        visible = after;
        if (blend >= 1)
            return;
        for (auto &a : visible) {
            auto prev =
                std::find_if(before.begin(), before.end(), [&](const auto &b) { return a.id == b.id; });
#ifdef WILD_NATIVE_ANIMALS
            if (prev != before.end() && a.sampleId != prev->sampleId)
                continue;
#endif
            if (prev == before.end() || a.model == "guardian" || !a.bones.empty() || !prev->bones.empty() ||
                std::hypot(a.x - prev->x, a.z - prev->z) > 4)
                continue;
            const float tail = 1 - blend;
            if (prev->clip == a.clip && a.recoveryExit == 0) a.blink += (prev->blink-a.blink)*tail;
            if (prev->clip == a.clip && a.recoveryExit == 0) {
                a.gazeX += (prev->gazeX-a.gazeX)*tail;
                a.gazeY += (prev->gazeY-a.gazeY)*tail;
                a.smile += (prev->smile-a.smile)*tail;
                a.mouth += (prev->mouth-a.mouth)*tail;
            }
            a.x += (prev->x - a.x) * tail;
            a.z += (prev->z - a.z) * tail;
            a.yaw += std::remainder(prev->yaw - a.yaw, 6.2831853f) * tail;
            if (a.clip == prev->clip) {
                if (a.time >= prev->time)
                    a.time += (prev->time - a.time) * tail;
                else if (a.faceTraits)
                    a.time = wild::acting::wrapWorkerTime(*prev, a, workerSpan, blend);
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
                a.y = y + .025f;
        }
    }
    bool pollPaused(Campaign &game, WorldFrame &frame, WorldControls &controls, bool info, float dt) {
        auto &h = controls.live;
        auto &s = *testing;
        // Handle the music baseline before its alert/retreat cues. The mixer
        // decides at the end of the frame whether those effects are still needed.
        struct Sink {
            SessionSound &sound;
            GameplayMusicInbox &score;
            void cue(const std::string &name) {
                if (!score.defer(name))
                    sound.cue(name);
            }
            void field(const std::string &kind, const std::string &worker, const std::string &task,
                       const std::string &target, float gain) {
                sound.field(kind, worker, task, target, gain);
            }
            void close() { sound.close(); }
        } sink{sound, score};
        s.poll(sink, controls.camera.x, controls.camera.z);
        bool changed = projectPublished(game, frame, controls, s.views, s.views.read(s.id), s.id);
        if (!s.clockEnabled())
            h.paused = true;
        if (s.notice) {
            const auto &n = *s.notice;
            if (n.action == "cinematicStart") {
                if (n.note.empty())
                    moviePlaying = true;
                else
                    pendingMovie = 0;
            } else if (n.action == "cinematicFinish") {
                pendingMovie = 0;
            } else if (n.action == "continuePostgame" && n.note.empty() && s.results().result().is_null()) {
                stopped = h.paused = false;
                h.message.clear();
            } else if (n.action == "save") {
                using R = SessionResults::SaveResult;
                if (n.save == R::written) {
                    message(h, "Copia guardada en Continuar", "Copy saved in Continue");
                    h.saveConfirmation = true;
                } else if (n.save == R::rejected)
                    message(h, "No se puede guardar en este instante", "Cannot save at this moment");
                else
                    message(h, "No se pudo confirmar la copia", "Could not confirm the copy");
            } else if (n.action.rfind("tutorial", 0) != 0)
                feedback(controls, n.action, n.note);
            if ((n.action == "center" || n.action == "recommended") && n.note.empty())
                pendingFocus = true;
        }
        if (pendingFocus && h.center) {
            for (auto &item : frame.items)
                if (item.mesh.rfind("house:", 0) == 0) {
                    controls.focusCenter(item.x, item.z);
                    break;
                }
            pendingFocus = false;
        }
        if (h.active) {
            h.busy = s.busy() || s.waitingView(projectedSequence);
            h.hiring = s.results().hiring();
            const auto &result = s.results().result();
            h.outcome = result == "victory" ? 1 : result == "defeat" ? -1 : 0;
            finishReply(h, s.results().pauses(), result);
            if (!pendingMovie && !h.busy && score.frame.dueCinematicAct &&
                (!s.notice || s.notice->action != "cinematicStart")) {
                pendingMovie = score.frame.dueCinematicAct;
                s.queue({{"action", "cinematicStart"}, {"act", pendingMovie}});
                h.busy = true;
            }
            const auto tool = controls.guideTool();
            const bool eligible = tutorialEnabled && !h.hiring && !h.raid && game.day == 1 &&
                                  (tool == "center" ? !h.center : h.center);
            s.tutorial.tool(eligible ? tool : "");
            if (!stopped || s.busy())
                s.dispatch();
        }
        // Narration can continue over gameplay. Only actual pause reasons block the clock.
        s.syncClock(applicationSuspended || !h.active || stopped || pendingMovie || h.paused || info || h.hiring ||
                        authorityPaused || controls.bloqueaReloj(),
                    h.speed);
        interpolatePublished(frame, info || h.paused || authorityPaused ? 0 : dt);
        return changed;
    }
    void fail(LiveHud &h, const std::exception &e) {
        detach();
        SDL_Log("Campaign stopped: %s", e.what());
        starter.cancel();
        startingPipe = false;
        startRequest = nullptr;
        pipe->close();
        guide.reset();
        issuedGuide.reset();
        if (tutorialEnabled) {
            tutorialFlow.resolve(reading);
            pendingDismiss.reset();
            reading.apply(std::nullopt);
        }
        stopped = true;
        h.paused = true;
        h.hiring = false;
        h.busy = false;
        h.available = false;
        message(h, "No se pudo continuar. Se conserva el original",
                "Cannot continue. The original slot is safe", 10);
    }

  public:
#ifdef WILD_NATIVE_ANIMALS
#ifdef WILD_NATIVE_IMPACTS
    void enableImpacts(wild::motion::ImpactPlayback &preview) { impactPlayback = &preview; }
#endif
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    std::vector<wild::campaign::ExitView> takeCampaignExits() {
        if (threadedFrames_)
            return std::exchange(projectedExits_, {});
        if (!pipe || !pipe->framed())
            return {};
        return pipe->frames.takeExits();
    }
#endif
    void enableNativeAnimals(bool enabled) noexcept { nativeAnimals = enabled; }
    const std::vector<wild::motion::LiveHit> &animalHits() const noexcept { return animalHits_; }
    double animalElapsed() const noexcept {
        return animalClockReady_ ? animalBefore_ + (elapsed - animalBefore_) * std::clamp(double(blend), 0.0, 1.0) : 0;
    }
#endif
    GameplayMusicFrame &musicFrame() { return score.frame; }
    void finishMusic(bool alert, bool retreat) {
        score.finish(alert, retreat, [&](const char *name) { sound.cue(name); });
    }
    int movie() const { return moviePlaying ? pendingMovie : 0; }
    bool moviePending() const { return pendingMovie != 0; }
    void endMovie(LiveHud &h) {
        if (!moviePlaying) return;
        moviePlaying = false;
        h.busy = true;
        try {
            Json command = {{"action","cinematicFinish"},{"act",pendingMovie}};
            if (testing)
                testing->queue(std::move(command));
            else
                send(std::move(command));
        }
        catch (const std::exception &e) { pendingMovie = 0; fail(h, e); }
    }
    TutorialPresentation reading;
    // View identity must come from the same publication/session selected by the
    // caller. This consumes no ordered effects and ignores duplicate/older views.
    bool projectPublished(Campaign &game, WorldFrame &frame, WorldControls &controls,
                          const VisualPublication &source, const VisualPublication::View &view,
                          uint64_t session) {
        if (!view || !view->latest || !session || view->session != session ||
            view->latest->session != session || !source.isCurrent(view) || !view->latest->sequence ||
            session < projectedSession ||
            (session == projectedSession && view->latest->sequence <= projectedSequence))
            return false;
        const auto json = Json::parse(view->latest->payload);
        if (session != projectedSession) {
            // Actor ids restart with each campaign. Never interpolate from an old world.
            observer.clear(); lastGesture = -1; nextGlance = 0; noticedAt = -10;
            visible.clear();
#ifdef WILD_NATIVE_ANIMALS
            animalHits_.clear();
            animalBefore_ = 0;
            animalClockReady_ = false;
#endif
            elapsed = 0;
            workerSpan = 0;
            countVillageUnits(frame);
        }
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        if (threadedFrames_) {
            if (session != projectedSession)
                projectedBody_.reset();
            acceptBody(view->latest->body);
        }
#endif
        receiveImpl(game, frame, controls, json, true);
        projectedSession = session;
        projectedSequence = view->latest->sequence;
        return true;
    }
    void interpolatePublished(const WorldFrame &frame, float dt) { interpolate(frame, dt); }
    std::optional<GuideTarget> guideTarget() const {
        return testing ? testing->tutorial.guideTarget() : guide.target();
    }
    bool sessionStopped() const { return stopped; }
#ifdef WILD_VALIDATE_THREAD_CLOCK
    std::optional<SessionThread<LivePipe>::Status> validationStatus() const {
        return testing ? std::optional<SessionThread<LivePipe>::Status>(testing->validationStatus()) : std::nullopt;
    }
#endif
    bool sessionPaused() const { return authorityPaused; }
    bool tutorialGuidePaused() const { return guidePaused; }
    bool requestTutorial(const TutorialDismiss &d) {
        if (testing)
            return testing->tutorial.queueDismiss(d);
        if (pendingDismiss)
            return false;
        if (!tutorialEnabled || stopped || !pipe->running()) {
            reading.resolved(d.ticket);
            return false;
        }
        // Queue one gesture while an advance is in flight. Validate identity again at dispatch.
        pendingDismiss = d;
        guide.invalidate();
        return true;
    }
    void suspend(bool paused) {
        applicationSuspended = paused;
        sound.suspend(paused);
        if (paused && testing)
            testing->requestPause();
    }
    WaterSound::Stats waterStats() const { return water ? water->stats() : WaterSound::Stats{}; }
    void pumpSounds() { sound.pump(); }
    bool collectRetired() {
        if (retiring && retiring->collect())
            retiring.reset();
        return !retiring;
    }
    void shutdown() {
        detach();
        while (!collectRetired())
            SDL_Delay(1);
        starter.shutdown();
        sound.close();
        observer.clear(); lastGesture = -1; nextGlance = 0; noticedAt = -10;
        sounds.shutdown();
        water.reset();
    }
    void close() {
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        threadedFrames_ = false;
        projectedBody_.reset();
        projectedExits_.clear();
#endif
        score.reset();
        pendingMovie = 0;
        moviePlaying = false;
#ifdef WILD_NATIVE_ANIMALS
        nativeAnimals = false;
#ifdef WILD_NATIVE_IMPACTS
        impactPlayback = nullptr;
#endif
        animalHits_.clear();
        animalBefore_ = 0;
        animalClockReady_ = false;
#endif
        detach();
        starter.cancel();
        startingPipe = false;
        startRequest = nullptr;
        if (SDL_getenv("WG_FRAME_TRACE")) {
            auto stats = sounds.stats();
            if (stats.played || stats.expired)
                SDL_Log("WG_EFFECTS played=%zu expired=%zu cached=%zu last=%s", stats.played, stats.expired,
                        stats.cacheBytes, stats.recent.empty() ? "-" : stats.recent.back().c_str());
        }
        sound.close();
        effects.clear();
        pipe->close();
        before.clear();
        after.clear();
        visible.clear();
        queued = nullptr;
        sent.clear();
        tutorialFlow.reset();
        guide.reset();
        issuedGuide.reset();
        guideYield = false;
        reading = TutorialPresentation{};
        pendingDismiss.reset();
        profileAvailable = true;
        tutorialEnabled = authorityPaused = guidePaused = false;
        elapsed = accumulated = 0;
        workerSpan = 0;
        blend = 1;
        stopped = false;
        notice = 0;
    }
    void open(Campaign &game, WorldFrame &frame, Profile storage, bool en, float gain, LiveHud &h, bool fresh=false) {
        close();
        sound.open(gain);
        english = en;
        profile = std::move(storage);
        auto s = Json::parse(game.snapshot);
        bool savedTutorial = false;
        if (const auto it = s.find("tutorial"); it != s.end() && it->is_object()) {
            const auto &t = *it;
            const auto reading = t.find("reading");
            const auto pending = t.find("pending");
            const auto seen = t.find("seen");
            const auto step = t.find("step");
            savedTutorial = (reading != t.end() && reading->is_string() &&
                             !reading->get_ref<const std::string &>().empty()) ||
                            (pending != t.end() && pending->is_array() && !pending->empty()) ||
                            (seen != t.end() && seen->is_array() && !seen->empty()) ||
                            (step != t.end() && step->is_string() && *step != "intro" && *step != "done");
        }
        const char *tutorialFlag = std::getenv("WG_NATIVE_TUTORIAL");
        tutorialEnabled = tutorialFlag ? std::string(tutorialFlag) == "1" : fresh || savedTutorial;
        countVillageUnits(frame);
        h = {};
        h.available = units > 0 && s.at("result").is_null() && s["workerPhysicsCheckpoint"].is_null() &&
                      (!s["workerNativeAuthorityCheckpoint"].is_null() || s.at("elapsed") == 0);
        // Initial static preview. Actual pose clocks come with the first publication.
        auto add = [&](const auto &a, bool animal) {
            if (a.at("status") == "home" || a.at("status") == "gone")
                return;
            WorldActor actor;
            actor.id = a.at("id");
            actor.model = a.at(animal ? "species" : "profile");
            actor.clip = animal ? "walk" : "idle";
            actor.x = a.at("x");
            actor.z = a.at("z");
            actor.yaw = a.value("heading", 0.f);
            actor.y = frame.heightAt(actor.x, actor.z) + .025f;
            if (std::isfinite(actor.y))
                after.push_back(actor);
        };
        for (auto &w : s.at("workers"))
            add(w, false);
        if (s.at("raid").is_object())
            for (auto &a : s.at("raid").at("animals"))
                add(a, true);
    }
    void command(WorldControls &controls, const Campaign &game) {
        auto &h = controls.live;
        const auto action = std::exchange(controls.action, {});
        if (action.empty() || h.busy || pendingMovie)
            return;
        try {
            if (stopped) {
                if (action == "continuePostgame" && h.outcome == 1 && !pipe->busy()) {
                    h.busy = true;
                    if (testing)
                        testing->queue({{"action", "continuePostgame"}});
                    else
                        send({{"action", "continuePostgame"}});
                }
                return;
            }
            if (action == "play" && h.available && !testing && !pipe->running()) {
                if (!collectRetired()) {
                    message(h, "El inicio anterior aún se está cerrando. Reinténtalo",
                            "Previous start is still closing. Please retry");
                    return;
                }
                h.busy = true;
                const auto started = SDL_GetTicksNS();
                Json request = {{"action", "start"}, {"snapshot", game.snapshot}};
#ifdef WILD_NATIVE_ANIMALS
                if (nativeAnimals) request["nativeAnimals"] = 1;
#endif
                if (tutorialEnabled) {
                    std::vector<std::string> seen;
                    try {
                        seen = TutorialProfileStore(profile.root).read();
                    } catch (const std::exception &e) {
                        profileAvailable = false;
                        SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Tutorial profile: %s", e.what());
                    }
                    request["tutorial"] = {
                        {"enabled", true}, {"seen", seen}, {"language", english ? "en" : "es"}};
                }
#if defined(WILD_VALIDATION_PROFILE_ONLY) || defined(WILD_CAMPAIGN_FRAMES)
                constexpr bool privateProfile = true;
#else
                constexpr bool privateProfile = false;
#endif
#ifdef WILD_VALIDATE_THREAD_CLOCK
                constexpr bool clockTest = true;
#else
                constexpr bool clockTest = false;
#endif
#ifdef WILD_SESSION_THREAD_CLOCK
                constexpr bool productionClock = true;
#else
                constexpr bool productionClock = false;
#endif
                const auto selection = selectValidationClock(privateProfile, clockTest,
                    privateProfile ? nullptr : std::getenv("WG_NATIVE_THREAD_PAUSED"),
                    (!privateProfile && clockTest) ? std::getenv("WG_NATIVE_THREAD_CLOCK") : nullptr,
                    productionClock, productionClock ? std::getenv("WG_SESSION_THREAD_CLOCK") : nullptr);
#ifdef WILD_NATIVE_IMPACTS
                // The latest-only clock can coalesce the pre-contact publication.
                // Keep its ordinary transport until it carries a launch history.
                if (impactPlayback && selection.threaded) {
                    impactPlayback->close();
                    impactPlayback = nullptr;
                    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Threaded clock uses session impact palettes");
                }
                if (impactPlayback) {
                    request["traceImpact"] = 1;
                    request["impactMetadataOnly"] = 1;
                }
#endif
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
                if (LivePipe::useCampaignFrames()) {
                    threadedFrames_ = selection.threaded;
                    if (!nativeAnimals
#ifdef WILD_NATIVE_IMPACTS
                        || impactPlayback
#endif
                    )
                        throw std::runtime_error("Campaign frames require one simulation owner");
                    request["traceImpact"] = 1;
                    request["impactMetadataOnly"] = 1;
                }
#endif
#ifdef WILD_GAMEPLAY_MUSIC
                request["musicEvents"] = 1;
#endif
                if (selection.threaded) {
                    testing = std::make_unique<PausedCampaign>(++sessionSerial, profile, reading, english,
                                                               std::move(request), selection.timed);
#ifdef WILD_GAMEPLAY_MUSIC
                    testing->musicSink([this](const Json &publication, uint64_t session) {
                        if (session == sessionSerial)
                            score.accept(publication, session);
                    });
#endif
                    // The owner starts paused until the first confirmed view and pause reasons arrive.
#ifndef WILD_CAMPAIGN_FRAMES
                    h.paused = true;
#endif
                    return;
                }
#ifdef WILD_GAMEPLAY_MUSIC
                ++sessionSerial;
#endif
                const auto dispatch = SDL_GetTicksNS();
                requestNs = dispatch - started;
                if (!starter.start([] {
                        auto created = std::make_unique<LivePipe>();
                        created->open();
                        return created;
                    })) {
                    h.busy = false;
                    message(h, "El inicio anterior aún se está cerrando. Reinténtalo",
                            "Previous start is still closing. Please retry");
                    return;
                }
                startRequest = std::move(request);
                startingPipe = true;
                dispatchNs = SDL_GetTicksNS() - dispatch;
            } else if (h.active) {
                if (testing && !testing->clockEnabled() && (action == "pause" || action == "speed"))
                    return;
                if (action == "pause") {
                    h.paused = !h.paused;
                    if (h.paused && testing)
                        testing->requestPause();
                    accumulated = 0;
                    return;
                }
                if (action == "speed") {
                    h.speed = h.speed == 1 ? 2 : h.speed == 2 ? 5 : 1;
                    if (SDL_getenv("WG_FRAME_TRACE"))
                        SDL_Log("WG_SPEED speed=%d at_ns=%llu day=%d time=%.3f", h.speed,
                                static_cast<unsigned long long>(SDL_GetTicksNS()), game.day, game.time);
                    return;
                }
                if (!queued.is_null()) {
                    message(h, "Ya hay una orden pendiente", "Another command is pending");
                    return;
                }
                auto prepared = SessionCommandAdapter::controlPayload(action, controls);
                if (prepared.error != SessionCommandAdapter::Error::none) {
                    message(h, "Revisa la acción e inténtalo de nuevo", "Check the action and try again");
                    return;
                }
                if (testing) {
                    testing->queue(std::move(prepared.value));
                    h.busy = true;
                    return;
                }
                queued = std::move(prepared.value);
                h.busy = true;
                if (tutorialEnabled && action != "save")
                    guide.invalidate();
                if (action == "wall")
                    SDL_Log("Wall material=%d from=(%.2f,%.2f) to=(%.2f,%.2f)", controls.material,
                            controls.startX, controls.startZ, controls.pointX, controls.pointZ);
            }
        } catch (const std::exception &e) {
            fail(h, e);
        }
    }
    const std::vector<WorldActor> &actors() const { return visible; }
    const std::vector<WorldEffect> &worldEffects() const { return effects; }

    // True means a fresh publication was received. Simulation commands and
    // interpolation never query the renderer or wait for a model.
    bool advance(Campaign &game, WorldFrame &frame, WorldControls &controls, bool info, float dt) {
        auto &h = controls.live;
        bool changed = false;
        sound.fieldPause(info || h.paused || h.hiring || authorityPaused || controls.bloqueaReloj());
        if (notice > 0 && (notice -= dt) <= 0) {
            h.message.clear();
            h.saveConfirmation = false;
        }
        try {

            if (testing)
                return pollPaused(game, frame, controls, info, dt);
            // No process handle is visible here until the worker publishes it.
            auto opened = starter.poll();
            if (startingPipe && opened.state == AsyncStart<LivePipe>::State::ready) {
                pipe = std::move(opened.value);
                startingPipe = false;
                const auto beforeSend = SDL_GetTicksNS();
                send(std::move(startRequest));
                startRequest = nullptr;
                if (SDL_getenv("WG_FRAME_TRACE"))
                    SDL_Log(
                        "WG_SESSION_START open_worker_ms=%.3f request_ms=%.3f dispatch_ms=%.3f send_ms=%.3f",
                        double(pipe->openNanoseconds()) / 1e6, double(requestNs) / 1e6,
                        double(dispatchNs) / 1e6, double(SDL_GetTicksNS() - beforeSend) / 1e6);
            } else if (startingPipe && opened.state == AsyncStart<LivePipe>::State::failed) {
                SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Campaign start: %s", opened.error.c_str());
                startingPipe = false;
                startRequest = nullptr;
                h.busy = false;
                message(h, "No se pudo iniciar. Inténtalo de nuevo", "Could not start. Please retry", 10);
            }
            const auto tool = controls.guideTool();
            const bool eligible = tutorialEnabled && h.active && !stopped && !h.hiring && !h.raid &&
                                  game.day == 1 && (tool == "center" ? !h.center : h.center);
            guide.setTool(eligible ? tool : "");
            std::string response;
            if (pipe->poll(response)) {
                const auto reply = Json::parse(response);
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
                pipe->decodeFrame(reply);
#endif
                if (sent == "tutorialGuide" && issuedGuide) {
                    // An observation cannot reset interpolation, advance the clock or replay events.
                    if (reply.contains("error"))
                        throw std::runtime_error(reply.at("error").get<std::string>());
                    guide.complete(*issuedGuide, reply.value("guide", Json{}));
                    issuedGuide.reset();
                } else {
                    receive(game, frame, controls, reply);
                    if (game.day != 1 || h.hiring || h.raid || stopped)
                        guide.setTool({});
                    changed = true;
                }
            }
            if (pipe->running() && !stopped && !pendingMovie) {
                if (h.active && !h.paused && !info && !h.hiring && !authorityPaused &&
                    !controls.bloqueaReloj())
                    accumulated = std::min(.2, accumulated + dt);
                else
                    accumulated = 0;
                if (!pipe->busy()) {
                    if (pendingDismiss) {
                        auto dismiss = *pendingDismiss;
                        pendingDismiss.reset();
                        tutorialFlow.request(reading, dismiss, true, [&](const TutorialDismiss &d) {
                            send({{"action", d.skip ? "tutorialSkip" : "tutorialDismiss"},
                                  {"messageId", d.id},
                                  {"variant", d.variant},
                                  {"automatic", d.automatic}});
                        });
                    } else if (tutorialEnabled &&
                               guideMaySend(h.active, !queued.is_null(), false, false, guideYield,
                                            tutorialFlow.next(false, accumulated >= .032) !=
                                                TutorialFlow::Next::None) &&
                               (issuedGuide = guide.begin())) {
                        send({{"action", "tutorialGuide"}, {"toolKind", issuedGuide->tool}});
                        guideYield = true;
                    } else if (!tutorialEnabled) {
                        if (!queued.is_null()) {
                            send(std::move(queued));
                            queued = nullptr;
                        } else if (accumulated >= .032) {
                            const auto seconds = std::min(.15, accumulated * h.speed);
                            send({{"action", "advance"}, {"seconds", seconds}});
                            accumulated -= seconds / h.speed;
                        }
                    } else {
                        using Next = TutorialFlow::Next;
                        const auto next = tutorialFlow.next(!queued.is_null(), accumulated >= .032);
                        if (next == Next::Command) {
                            send(std::move(queued));
                            queued = nullptr;
                        } else if (next == Next::Advance) {
                            const auto seconds = std::min(.15, accumulated * h.speed);
                            send({{"action", "advance"}, {"seconds", seconds}});
                            accumulated -= seconds / h.speed;
                        } else if (next == Next::Present)
                            send({{"action", "tutorialPresent"}});
                        else if (next == Next::Update)
                            send({{"action", "tutorialUpdate"}});
                        tutorialFlow.sent(next);
                        if (next != Next::None)
                            guideYield = false;
                    }
                }
            }
        } catch (const std::exception &e) {
            fail(h, e);
        }
        if (stopped)
            sound.closeField();
        interpolate(frame, info || h.paused || authorityPaused ? 0 : dt);
        return changed;
    }
};
