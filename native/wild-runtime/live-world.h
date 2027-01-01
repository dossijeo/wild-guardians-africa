#pragma once
#ifdef WILD_CPP_HOST
#include "campaign/native-slot.h"
#endif
#include "scene-publication.h"
#include "world-controls.h"
#include "hud-defense.h"
#include "hud-feedback.h"
#include "world-scene.h"
#include "gameplay-music-inbox.h"
#include "world-items-json.h"
#include "live-pipe.h"
#include "async-start.h"
#include "session-sound.h"
#include "paused-campaign.h"
#include "session-clock-selection.h"
#include "field-speed.h"
#include "field-audio-dispatch.h"
#include "tutorial-flow.h"
#include "tutorial-profile.h"
#include "tutorial-pause.h"
#include "guide-query.h"
#include "session-command-adapter.h"
#include "visual-publication.h"
#ifdef WILD_NATIVE_ANIMALS
#include "animal-publication.h"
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
    friend struct NightSmoke;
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
    wild::acting::VillageScene villageScene;
    bool continuousActing = false;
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
    bool awaitingCrew = false, tutorialEnabled = false, authorityPaused = false, guidePaused = false;
    wild::FieldSpeed fieldSpeed;
    void updateSpeed(LiveHud &h, bool suspended) {
        const int next = fieldSpeed.resolve(h.speed, suspended);
        if (next == h.speed) return;
        h.speed = next;
        if (SDL_getenv("WG_FRAME_TRACE"))
            SDL_Log("WG_SPEED speed=%d at_ns=%llu automatic=1", next,
                    static_cast<unsigned long long>(SDL_GetTicksNS()));
    }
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
            value.narrate = p.value("narrate", true);
            if (value.id.empty() || value.text.size() > 65536)
                throw std::runtime_error("Invalid tutorial presentation");
            next = std::move(value);
        }
        if (SDL_getenv("WG_FRAME_TRACE") && next && (!reading.view() || reading.view()->id != next->id))
            SDL_Log("WG_TUTORIAL confirmed=%s lang=%s", next->id.c_str(), next->language.c_str());
        tutorialFlow.apply(reading, std::move(next));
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
        feedback(controls, sent, note, SessionResults::readWallIssue(j));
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
    void feedback(WorldControls &controls, const std::string &sent, const std::string &note,
                  const wild::campaign::WallIssue &issue) {
        auto &h = controls.live;
        if (sent == "extra" && note.empty())
            controls.extraAccepted();
        if (!note.empty()) {
            if (note == "feature-unavailable")
                message(h, "Esta acción aún no está disponible", "This action is not available yet");
            else if (sent == "save")
                message(h, "No se puede guardar en este instante", "Cannot save at this moment");
            else if (sent == "hire" || sent == "extra")
                message(h, "Revisa el equipo y el presupuesto", "Check your crew and budget");
            else if (sent == "attack")
                message(h, "Elige una bestia activa en pie", "Select an active standing beast");
            else if (note == "target-unavailable")
                message(h, "Objetivo ya no disponible", "Target no longer available");
            else if (sent == "shield")
                message(h, "Elige un área despejada para el escudo", "Choose a clear area for the shield");
            else if (sent == "previewVillage" || sent == "foundVillage")
                message(h, "No se puede fundar un poblado en este lugar", "Cannot found a village here");
            else if (sent == "harvest")
                message(h, "Esa cosecha ya no está disponible", "Harvest no longer available");
            else if (sent == "removeWall")
                message(h, "No se puede retirar ese tramo", "Cannot remove that section");
            else if (sent == "repair") {
                const char *reason = "This target cannot be repaired";
                if (note == "No necesita reparación")
                    reason = "No repair needed";
                else if (note == "Fondos insuficientes")
                    reason = "Insufficient funds";
                else if (note == "Esta acción no está disponible ahora")
                    reason = "Repair is unavailable right now";
                else if (note=="hiring-reserve" || note.rfind("Mañana necesita manos",0)==0)
                    reason = "hiring-reserve";
                message(h, note == "rejected" ? "No se puede reparar este objetivo" : note.c_str(), reason);
            } else if (sent == "growth" || sent == "multiply" || sent == "bless")
                message(h, note == "rejected" ? "Ese objetivo no admite esta magia" : note.c_str(),
                        "This target cannot receive that power");
            else if (sent == "wall") {
                h.message = WorldControls::wallNotice(issue, english);
                h.saveConfirmation = false;
                notice = 3.5f;
            }
            else if (note.find("saldo") != std::string::npos || note.find("dinero") != std::string::npos)
                message(h, "Saldo insuficiente", "Insufficient funds");
            else
                message(h, "Ese lugar no está disponible", "That spot is unavailable");
        } else if (sent == "wall")
            message(h, "Muralla construida", "Wall built");
        else if (sent == "bless")
            message(h, "Bendición aplicada", "Blessing applied");
        else if (sent == "foundVillage")
            message(h, "Poblado fundado", "Village founded");
        else if (sent == "harvest")
            message(h, "Cosecha solicitada", "Harvest requested");
        else if (sent == "removeWall")
            message(h, "Tramo retirado", "Wall section removed");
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
        wild::readHudSchedule(h, j);
        h.youngWage = j.at("wages").at(0);
        h.olderWage = j.at("wages").at(1);
        h.hiringReserve = j.value("hiringReserve", 0);
        h.hiring = j.at("hiring");
        h.center = j.at("center");
        awaitingCrew = j.value("waitingForFirstHire",false);
        h.initialPreparation = !j.value("explainingHire",false) && j.value("initialPreparation",false) && game.day == 1 && !h.hiring;
        h.extra = j.at("extra");
        const bool previousRaid = h.raid;
        h.raid = j.at("raid");
        fieldSpeed.observe(j);
        const auto &defense = j.at("defense");
        const auto heightAt = [&](float x, float z) { return frame.heightAt(x, z); };
        wild::readHudDefense(h, defense, heightAt);
        h.health.read(j.at("placed"),heightAt);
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
            if (j.contains("hudFeedback")) feedbackHud.accept(j.at("hudFeedback"),spellOverlay);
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
        const wild::acting::VillageScene::Interval interval{gap, (1-blend)*workerSpan, true};
        workerSpan = wild::acting::VillageScene::poseSpan(interval, h.speed);
        continuousActing = controls.allowsActing() && workerSpan>0 && !h.hiring && !h.paused;
        period = std::clamp(gap / h.speed, .016f, .25f);
        elapsed = at;
        h.active = true;
        if (!visualOnly) {
            applyResultEffects(controls, j, note);
            if (auto spent = j.find("spentPower"); spent != j.end()) {
                if (*spent == "multiply")
                    message(h, "Esta cosecha ya tiene su bonificación", "This harvest already has its bonus");
                else if (*spent == "growth")
                    message(h, "Esta planta ya alcanzó el límite de crecimiento mágico", "This plant has reached its magic growth limit");
            }
        }
#ifdef WILD_NATIVE_ANIMALS
        if (nativeAnimals ? (!j.contains("nativeAnimals") || j.at("nativeAnimals") != 1)
                          : j.contains("nativeAnimals"))
            throw std::runtime_error("Invalid native animal marker");
#endif
        if (gap < 0) {
            villageScene = {};
            spellOverlay = {};
        }
        before = visible;
        after.clear();
        if (!j.contains("gesture")) throw std::runtime_error("Missing campaign gesture");
        for (const auto &a : j.at("actors")) {
            WorldActor actor;
#ifdef WILD_NATIVE_ANIMALS
            if (a.is_object()) {
                if (!nativeAnimals || !wild::render::animalRow(a, at, actor, animalHits_,
                        wild::render::animalActing(controls.allowsActing(), h.raid, h.speed)))
                    throw std::runtime_error("Invalid animal or impact row");
            } else
#endif
            if (!wild::render::actorRow(a, actor))
                throw std::runtime_error("Invalid actor row");
            actor.y = wild::render::actorSurfaceY(heightAt(actor.x, actor.z));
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
                after.push_back(std::move(actor));
            }
        }
#ifdef WILD_NATIVE_IMPACTS
        if (impactPlayback)
            impactPlayback->accept(j, animalHits_, frame);
#endif
        const auto &placed = j.at("placed");
        const wild::render::ScenePublication scene{j, placed, &defense.at("effects"), elapsed,
            {h.raid, h.hiring, h.paused, controls.allowsActing(), h.speed}, interval,
            {&frame.cameraObstacles, &frame.items}};
        if (!scene.present(&villageScene, before, after, effects, heightAt, &spellOverlay))
            throw std::runtime_error("Invalid campaign effect, gesture or loose crate");
        blend = (h.hiring || h.paused) ? 1 : 0;
        if (!visualOnly && (sent == "recommended" || sent == "center") && note.empty()) {
            for (const auto &s : placed.at("structures"))
                if (s.at("kind") == "center" && s.at("status") == "intact") {
                    controls.focusVillage(s.at("x").get<float>(), s.at("z").get<float>());
                    break;
                }
        }
        game.buildings = int(placed.at("structures").size());
        if (h.initialPreparation) {
            if (placed.at("plants").empty()) controls.lastSowing = 0;
            else if (int(placed.at("plants").size()) > game.plants || !controls.lastSowing)
                controls.lastSowing = SDL_GetTicks();
        } else if (controls.guideTool() != "plant") {
            controls.lastSowing = 0;
        } else if (int(placed.at("plants").size()) > game.plants) {
            controls.lastSowing = SDL_GetTicks();
        }
        game.plants = int(placed.at("plants").size());
        frame.items.resize(placed.contains("villageLayout") ? 0 : units);
        populatePlacedWorld(frame, placed);
        frame.night = wild::worldNight(game.time, game.day);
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
            // GetUp already travelled in the skin. The new origin is the
            // accepted destination, which can be shortened by an obstacle.
            // Replaying the old origin would rewind the planted feet.
            if (!wild::acting::landedWorker(*prev,a,workerSpan)) {
                a.x += (prev->x - a.x) * tail;
                a.z += (prev->z - a.z) * tail;
            }
#ifdef WILD_NATIVE_ANIMALS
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
#ifdef WILD_NATIVE_ANIMALS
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
    bool pollPaused(Campaign &game, WorldFrame &frame, WorldControls &controls, bool info, float dt,
                    bool opening) {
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
                feedback(controls, n.action, n.note, n.wallIssue);
            if ((n.action == "center" || n.action == "recommended") && n.note.empty())
                pendingFocus = true;
        }
        if (pendingFocus && h.center) {
            for (auto &item : frame.items)
                if (item.mesh.rfind("house:", 0) == 0) {
                    controls.focusVillage(item.x, item.z);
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
        const bool suspended = opening || applicationSuspended || !h.active || stopped || pendingMovie || h.paused ||
                               info || h.hiring || authorityPaused || controls.bloqueaReloj();
        if (s.clockEnabled()) updateSpeed(h, suspended);
        s.syncClock(suspended, h.speed, fieldSpeed.automatic() && h.speed == 5);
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
    wild::HudFeedback feedbackHud;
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
    wild::render::SpellOverlay spellOverlay;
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
            villageScene = {};
            spellOverlay = {};
            visible.clear();
#ifdef WILD_NATIVE_ANIMALS
            animalHits_.clear();
            animalBefore_ = 0;
            animalClockReady_ = false;
#endif
            fieldSpeed = {};
            elapsed = 0;
            workerSpan = 0;
            countVillageUnits(frame);
        }
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
        if (threadedFrames_) {
            if (session != projectedSession)
                projectedBody_.reset();
#ifdef WILD_CPP_HOST
            const auto &body = view->latest->body;
            if (body && body->terrain && (!projectedBody_ || projectedBody_->terrain != body->terrain)) {
                const auto culture = frame.culture;
                const auto revision = frame.landscapeRevision;
                frame = *body->terrain;
                frame.culture = culture;
                frame.landscapeRevision = revision + 1;
                units = 0;
            }
#endif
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
#ifdef WILD_CPP_HOST
    CampaignCamera *cameraWork() {
        return testing && projectedSession == testing->id && !stopped ? &testing->cameraWork : nullptr;
    }
#endif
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
        villageScene = {};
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
        feedbackHud = {};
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
        spellOverlay = {};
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
        fieldSpeed = {};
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
#ifdef WILD_CPP_HOST
        h.available = units > 0 && wild::campaign::nativeSlot(s);
#else
        h.available = units > 0 && s.at("result").is_null() && s["workerPhysicsCheckpoint"].is_null() &&
                      (!s["workerNativeAuthorityCheckpoint"].is_null() || s.at("elapsed") == 0);
#endif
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
            actor.y = wild::render::actorSurfaceY(frame.heightAt(actor.x, actor.z));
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
                    auto prepared = SessionCommandAdapter::controlPayload(action, controls);
                    if (prepared.error != SessionCommandAdapter::Error::none)
                        return;
                    h.busy = true;
                    if (testing)
                        testing->queue(std::move(prepared.value));
                    else
                        send(std::move(prepared.value));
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
                    testing->feedbackSink([this](const Json &facts) { feedbackHud.accept(facts,spellOverlay); });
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
                    if (awaitingCrew) return;
                    h.paused = !h.paused;
                    if (h.paused && testing)
                        testing->requestPause();
                    accumulated = 0;
                    return;
                }
                if (action == "speed") {
                    fieldSpeed.selectManual();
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
                if (action == "plant" && h.initialPreparation && controls.guideTool() == "plant")
                    prepared.value["keepPlanting"] = true;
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
    bool advance(Campaign &game, WorldFrame &frame, WorldControls &controls, bool info, float dt,
                 bool fieldCameraReady = true) {
        auto &h = controls.live;
        bool changed = false;
#ifdef WILD_CPP_HOST
        if (!controls.stroke.empty()) {
            if (auto *work=cameraWork()) {
                if (auto reply=work->walls->take()) controls.acceptWallProbe(reply->first,reply->second);
                if (auto probe=controls.takeWallProbe()) {
                    work->walls->post(std::move(*probe));
                    work->wake->request();
                }
            }
        }
#endif
        sound.fieldPause(info || h.paused || h.hiring || authorityPaused || controls.bloqueaReloj());
        if (h.active && !info && !applicationSuspended && !pendingMovie && !stopped &&
            controls.finishSowing(SDL_GetTicks()))
            command(controls, game);
        if (notice > 0 && (notice -= dt) <= 0) {
            h.message.clear();
            h.saveConfirmation = false;
        }
        try {

            if (testing) {
                // pollPaused can accept the first publication and unpause the owner in one
                // call. Keep the clock parked until its targets and final camera are available.
                const bool opening = !h.active || !fieldCameraReady;
                if (!opening)
                    controls.observeField(dt, info || pendingMovie || (reading.view() && reading.view()->reading));
                if (controls.takeFieldHold()) {
                    try {
                        auto preferences=profile.read();
                        preferences.fieldHold=true;
                        profile.write(preferences);
                    } catch (const std::exception &e) {
                        SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION,"Field control preference: %s",e.what());
                    }
                }
                if (auto sample=h.field.observation()) testing->observeField(std::move(*sample));
                return pollPaused(game, frame, controls, info, dt, opening);
            }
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
                const bool suspended = applicationSuspended || !h.active || h.paused || info || h.hiring ||
                                       authorityPaused || controls.bloqueaReloj();
                updateSpeed(h, suspended);
                if (!suspended)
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
