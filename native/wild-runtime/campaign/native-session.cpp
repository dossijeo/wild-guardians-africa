#include "native-session.h"
#include "native-slot.h"
#include "ritual-plan.h"
#include "dawn.h"
#include "repair.h"
#include "manual-harvest.h"
#include "microevents.h"
#include "field-pace.h"
#include "farm-power.h"
#include "shield.h"
#include "../simulation-time.h"
#include "presentation-events.h"
#include "animal-strikes.h"
#include "blessing-lights.h"
#include "hud-events.h"
#include "work-routes.h"
#include "raid-entry.h"
#include "raid-plan.h"
#include "../actor-catalog.h"
#include "worker-contact.h"
#include "encounter.h"
#include "tutorial.h"
#include "farm-contacts.h"
#include "field-effects.h"
#include "../village-signals.h"
#include "placement.h"
#include "expansion.h"
#include "receiver-effects.h"
#include "../campaign-physics/frame-writer.h"
#include "identity.h"
#include "../world-terrain-state.h"
#include <optional>
#include <chrono>

extern "C" float spatial_fluid_level_anywhere(float,float);
extern "C" float spatial_wetland_mask_anywhere(float,float);
extern "C" float spatial_surface_anywhere(float,float);
extern "C" int spatial_pending_nav_chunks(int,float,int);
extern "C" int spatial_prepare_nav_chunk(int,float,int,int);

namespace wild::campaign {
namespace {
// Keep placement and the guide interactive. A lost center does not stop
// the current shift: a daytime raid retains its committed group until
// dawn, and night always runs to the next payroll or terminal result.
// The day plan is part of the checkpoint and is cleared by closeNight.
bool waitingForCenter(const Json &game) {
    if (workforce::present(game,"result") || workforce::present(game,"raid") ||
        game.at("time")>=workforce::model::calendar::daySeconds || activeCenter(game))
        return false;
    const auto &plan=game.at("dayPlan");
    const bool attacked=plan.is_object() && plan.at("done")==true &&
        plan.contains("group") && !plan.at("group").empty();
    return !attacked;
}

// A confirmed daily contract counts immediately, including travel to work.
// Yesterday's workers may still be returning home. The guide and the manual
// pause never own this gate. Construction has its own independent gate.
bool waitingForFirstHire(const Json &game) {
    return game.at("time") < workforce::model::calendar::daySeconds &&
           game.at("hiringPaidDay") != game.at("day") &&
           !workforce::present(game,"result") && activeCenter(game);
}

// Only an already scheduled group can request work. Do not select any
// occupants, change the random stream, or delay an encounter for readiness.
void prepareApproaches(const Json &game,simtime::Tick elapsed) {
    const auto &plan=game.at("nightPlan");
    if (!plan.is_object() || plan.at("done")==true || !plan.contains("group")) return;
    const auto &group=plan.at("group");
    const raids::recipe::Animal *first=nullptr;
    int pending=0;
    for (const auto &kind:raids::recipe::animals) {
        if (std::find(group.begin(),group.end(),kind.id)==group.end()) continue;
        const int n=spatial_pending_nav_chunks(kind.context,float(kind.body),0);
        if (!n) continue;
        pending+=n;
        if (!first) first=&kind;
    }
    if (!first) return;
    // Use observed advance size only to spread optional work. Neither
    // the alarm nor movement is allowed to wait for preparation.
    const auto left=simtime::ticks(plan.at("at"))-simtime::ticks(game.at("time"));
    const auto steps=left/elapsed;
    const int slices=int(std::clamp<simtime::Tick>(steps/pending,1,4));
    spatial_prepare_nav_chunk(first->context,float(first->body),0,slices);
}

workforce::Crew readCrew(const Json &input) {
    const auto &list = input.at("crew");
    workforce::Crew crew{};
    if (!list.is_array() || list.size() != crew.size()) throw std::invalid_argument("Invalid crew");
    for (size_t i = 0; i < crew.size(); ++i) {
        const auto &n = list.at(i);
        if (!n.is_number_integer() || n < 0 || n > 999) throw std::invalid_argument("Invalid worker count");
        crew[i] = n.get<int>();
    }
    return crew;
}
} // namespace

struct NativeSession::State {
    terrain::World map{terrain::World::Use::Campaign};
    const std::string identity = newIdentity();
    FrameWriter writer;
    Json game;
    bool music=false;
    std::optional<Tutorial> tutorial;
    Json hiringNarration,gesture;
    bool explainingHire = false;
    presentation::AnimalStrikes animalStrikes;
    presentation::BlessingLights blessingLights;
    std::optional<terrain::Expansion> expanded;
    Placement placement{map};
    workforce::Arrivals arrivals;
    presentation::FarmContacts fieldAudio;
    presentation::FieldEffects fieldEffects;
    social::VillageSignals villageSignals;
    presentation::HudEvents hudEvents;
    workforce::WorkRoutes routes;
    raids::Wave wave;
    // Rendering hint only. The authoritative draw still happens at nightfall.
    // The recipe fixes counts from the day, attraction and pressure history.
    // A private Draws in prepare() can change order, never those counts.
    int forecastDay = -1;
    double forecastValue = -1;
    unsigned forecast = 0;
    unsigned raidModels() {
        if (game.value("postgame",false)) return 0;
        unsigned mask = 0;
        auto add = [&](const Json &species) {
            if (!species.is_string()) return;
            const auto id = actors::actorIndex(species.get_ref<const std::string &>());
            if (actors::isAnimal(id)) mask |= 1u << id;
        };
        auto collect = [&](const Json &plan) {
            if (plan.contains("group")) for (const auto &s : plan.at("group")) add(s);
            if (plan.contains("waves")) for (const auto &group : plan.at("waves"))
                for (const auto &a : group) if (a.contains("species")) add(a.at("species"));
        };
        if (workforce::present(game,"nightPlan")) {
            collect(game.at("nightPlan"));
        } else {
            const int day = game.at("day");
            const double value = raids::attraction(game.at("plants"));
            if (day != forecastDay || value != forecastValue) {
                collect(raids::prepare(game).plan);
                forecastDay = day;
                forecastValue = value;
                forecast = mask;
            }
            mask = forecast;
        }
        if (workforce::present(game,"dayPlan") && !game.at("dayPlan").value("done",false))
            collect(game.at("dayPlan"));
        return mask;
    }
    micro::Director director{routes};
    presentation::ReceiverEffects receivers;
    std::uint64_t nextBody = 1, sequence = 0;

    void start(const Json &input) {
        if (sequence || !game.is_null()) throw std::logic_error("Repeated campaign start");
        auto snapshot = Json::parse(input.at("snapshot").get_ref<const std::string &>());
        if (snapshot.at("saveVersion") != 1 || snapshot.at("villages").empty() ||
            input.value("generateVillage",false) || snapshot.at("villages").front().at("buildings").empty())
            throw std::invalid_argument("Expected a resolved campaign site");
        const bool active=workforce::present(snapshot,"raid");
        if (active!=snapshot.contains("wildEncounter") || (active && !snapshot.contains("wildSession")) ||
            workforce::present(snapshot,"workerPhysicsCheckpoint"))
            throw std::invalid_argument("Invalid native campaign checkpoint");
        snapshot.erase("events");
        gesture=checkpoint::takeGesture(snapshot);
        workforce::power::checkCheckpoint(snapshot);
        shield::checkCheckpoint(snapshot);
        workforce::checkBlessings(snapshot);
        workforce::Encounters::validate(snapshot);
        micro::checkCheckpoint(snapshot);
        if (snapshot.contains("wildSession")) {
            if (!nativeSlot(snapshot))
                throw std::invalid_argument("Unknown native campaign checkpoint");
            if (!active) routes.resume(snapshot);
        }
        music=input.value("musicEvents",0)==1;
        snapshot.erase("_commandEvents");
        snapshot.erase("_commandPayments");
        if (!workforce::present(snapshot,"cinematicSeenAct"))
            snapshot["cinematicSeenAct"]=std::min(10,snapshot.at("completedNights").get<int>()/10);
        // Normalize old seconds-based saves before creating spatial leases.
        for (auto k:{"time","elapsed"}) snapshot.at(k)=simtime::seconds(simtime::ticks(snapshot.at(k)));
        map.open(snapshot);
        placement.restoreDefenses(snapshot);
        // Saved roster order is not authority over a doorway. Occupants
        // with confirmed positions take precedence over a queue on restore.
        for (bool queued : {false,true})
            for (const auto &w : snapshot.at("workers"))
                if ((w.value("nativeRouteAdmission","")=="pending-farm-arrival-resources")==queued)
                    arrivals.restore(w,nextBody);
        if (active) {
            placement.prepareMotion(snapshot);
            routes.restoreFlight(snapshot,arrivals);
            wave.restore(snapshot,nextBody,{routes,arrivals});
            snapshot.erase("wildEncounter");
        }
        if (input.contains("tutorial")) tutorial.emplace().start(snapshot,input.at("tutorial"));
        // A pre-change save may already show the unpaid hiring modal.
        // Leave other pause owners (including chapters and the guide) intact.
        if (!activeCenter(snapshot)) {
            auto &pauses=snapshot.at("pauses");
            pauses.erase(std::remove(pauses.begin(),pauses.end(),"hiring"),pauses.end());
        }
        // Restoring immediately before the alarm bypasses the normal
        // per-advance draft. Stage the same immutable navigation inputs
        // under the loading screen, without publishing any reservations.
        const auto& night=snapshot.at("nightPlan");
        if (!active && night.is_object() && night.at("done")==false &&
            night.contains("group") && night.at("group").is_array() &&
            simtime::ticks(night.at("at"))<=simtime::ticks(snapshot.at("time"))+150000 &&
            activeCenter(snapshot)) {
            placement.prepareMotion(snapshot);
            for (const auto& kind:raids::recipe::animals) {
                const auto& group=night.at("group");
                if (std::find(group.begin(),group.end(),kind.id)==group.end()) continue;
                const int chunks=spatial_pending_nav_chunks(kind.context,float(kind.body),0);
                for (int i=0;i<chunks;++i)
                    if (!spatial_prepare_nav_chunk(kind.context,float(kind.body),0,1)) break;
            }
        }
        game.swap(snapshot);
    }

    // A replacement may restore one isolated farm while work continues
    // elsewhere. Do not clear other assignments or their active leases.
    void reconnectFarm() {
        placement.prepareMotion(game);
        auto rebind=[&](Json &row) {
            if (workforce::present(row,"centerId")) return false;
            const auto *center=servingCenter(game,row.at("x"),row.at("z"));
            if (!center) return false;
            row["centerId"]=center->at("id");
            return true;
        };
        for (auto &p:game.at("plants")) {
            if (p.at("alive")!=true || workforce::present(p,"blessing") || !rebind(p)) continue;
            workforce::queueCrop(game,p,[&](const char *kind) {
                workforce::enqueueFieldOnce(game,p,kind);
            });
        }
        for (auto &crate:game.at("crates")) {
            if (workforce::present(crate,"carrierId") || workforce::present(crate,"delivered") || !rebind(crate)) continue;
            workforce::enqueueFieldOnce(game,crate,"crate");
        }
        bool admitted=false;
        for (auto &worker:game.at("workers")) {
            if (worker.at("status")=="waiting" && !workforce::present(worker,"centerId")) {
                // A new daily hire has not crossed any doorway yet.
                const auto &center=game.at("structures").back();
                worker["villageId"]=center.at("villageId");
                worker["centerId"]=center.at("id");
                worker["status"]="home";
            } else {
                if (!workforce::present(worker,"displacedDay") || worker.at("displacedDay")!=game.at("day")) continue;
                const auto &door=workforce::entrance(game,worker);
                const auto *center=servingCenter(game,door.at("x"),door.at("z"));
                if (!center) continue;
                worker["centerId"]=center->at("id");
                worker.erase("displacedDay");
            }
            worker["seekingShelter"]=true;
            admitted=true;
        }
        if (admitted) routes.leaveShelter(game,arrivals,nextBody);
    }

    bool hire(const Json &input, bool extra) {
        // The roster validates the chosen center against its operational index.
        // Unaddressed reinforcements retain the original first-center default.
        std::string destination;
        if (extra && input.contains("targetId")) {
            if (!input.at("targetId").is_string() || input.at("targetId")=="") return false;
            destination=input.at("targetId").get<std::string>();
        } else if (extra) {
            if (const auto *center=activeCenter(game)) destination=center->at("id").get<std::string>();
        }
        const auto id = identity + "-" + std::to_string(sequence + 1);
        workforce::HireOrder order{id,readCrew(input),extra,std::move(destination)};
        Json draft = game;
        if (workforce::hire(draft,order,workforce::model::terms,servingCenter) != workforce::HireResult::accepted)
            return false;

        // Splitting the payroll into an initial shift and reinforcements
        // must not spend the money needed to resume production.
        if (workforce::coins(draft.at("ledger"))<dawn::startupCost(draft)) return false;

        // A daily shift can retain workers still finishing a previous job.
        // Match by identity, not by the size of yesterday's roster.
        std::unordered_set<std::string> retained;
        for (auto &w : draft.at("workers")) {
            const auto &key = w.at("id").get_ref<const std::string &>();
            if (!retained.insert(key).second) throw std::logic_error("Duplicate worker");
            if (arrivals.body(key) || arrivals.pending(key) || w.at("status") != "arriving") continue;
            arrivals.request(w);
            w["nativeRouteAdmission"] = "pending-farm-arrival-resources";
        }
        for (const auto &w : game.at("workers")) {
            const auto &key = w.at("id").get_ref<const std::string &>();
            if (!retained.count(key)) arrivals.release(key);
        }
        arrivals.admit(draft.at("workers"),nextBody);
        game.swap(draft);
        routes.changed();
        return true;
    }

    // Process a schedule boundary once, before taking time from the next
    // phase. Stop at an unresolved group or a new pause owner so a receipt
    // never includes time belonging to the next decision.
    simtime::Tick advance(simtime::Tick requested) {
        using namespace simtime;
        plus(ticks(game.at("elapsed")),requested);
        if (workforce::present(game,"raid")) {
            const auto used=wave.advanceMicros(game,requested,nextBody,raids::Wave::Flight{routes,arrivals});
            if (!workforce::present(game,"raid")) {
                routes.leaveShelter(game,arrivals,nextBody);
                routes.changed();
            }
            return used;
        }
        if (!game.at("workers").empty()) placement.prepareMotion(game);
        Tick left=requested;
        for (;;) {
            const Tick now=ticks(game.at("time"));
            constexpr Tick endDay=workforce::model::calendar::daySeconds*second;
            constexpr Tick endCycle=workforce::model::calendar::cycleSeconds*second;
            if (now>=endCycle) {
                placement.prepareMotion(game);
                routes.retireOrders(game);
                dawn::closeNight(game,farmService);
                routes.plotsChanged();
                return requested-left;
            }
            if (now>=endDay) raids::startNight(game);
            auto &day=game.at("dayPlan");
            if (!day.is_null() && !day.at("done").get<bool>() && ticks(day.at("at"))<=now) raids::planDayAttack(game);
            Tick edge=now<endDay?endDay:endCycle;
            for (auto key:{"dayPlan","nightPlan"}) {
                auto &plan=game.at(key);
                if (plan.is_null() || plan.at("done")==true) continue;
                const Tick at=ticks(plan.at("at"));
                if (at<=now && (!activeCenter(game) || (plan.contains("group") && plan.at("group").empty())))
                    plan["done"]=true;
                else if (at<=now) {
                    placement.prepareMotion(game);
                    routes.seekShelter(game,arrivals);
                    if (wave.enter(game,&plan==&day,nextBody)) return requested-left;
                    edge=now;
                    break;
                } else edge=std::min(edge,at);
            }
            if (!left) return requested;
            if (edge<=now) {
                if (left<requested) return requested-left;
                throw std::invalid_argument("Unresolved campaign transition");
            }
            const Tick dt=std::min(left,edge-now);
            routes.advanceMicros(game,arrivals,nextBody,dt);
            left-=dt;
        }
    }

    std::string_view submit(const Json &input) {
        const auto &action = input.at("action").get_ref<const std::string &>();
        std::string note;
        Json extra = Json::object();
        if (sequence && action!="save") game["_commandEvents"]=nullptr;
        if (action == "start") start(input);
        else if (!sequence) throw std::logic_error("Campaign not started");
        else if (action=="microSchedule" || action=="microSettle" || action=="microDisable") {
            if (!director.command(game,input)) note="rejected";
        } else if (action=="continuePostgame") {
            if (game.at("result")=="victory") placement.prepareMotion(game);
            if (!dawn::continuePostgame(game,farmService)) note="unavailable";
            else routes.changed();
        } else if (action=="cinematicStart" || action=="cinematicFinish") {
            if (!presentation::cinematic(game,input)) note="rejected";
        } else if (action=="tutorialGuide") {
            if (!tutorial) throw std::invalid_argument("Tutorial not enabled");
            const auto &tool=input.at("toolKind").get_ref<const std::string &>();
            extra["guide"]={{"toolKind",tool},{"sequence",sequence+1},{"target",placement.guide(game,tool)}};
        } else if (action=="previewVillage" || action=="foundVillage") {
            auto result=placement.village(game,input,identity+"-"+std::to_string(sequence+1));
            if (!result.value("valid",false)) note="rejected";
            else if (action=="foundVillage") {
                routes.plotsChanged();
                expanded.emplace(terrain::Expansion{map,game.at("villages")});
            }
            extra["expansion"]=std::move(result);
        } else if (action=="openInitialHiring") {
            if (explainingHire || game.at("day")!=1 || !game.value("initialPreparation",false) ||
                game.at("hiringPaidDay")==game.at("day") || !Permissions(game).work() ||
                std::none_of(game.at("plants").begin(),game.at("plants").end(),
                             [](const Json &p){ return p.at("alive")==true; }))
                note="rejected";
        } else if (action=="recommended" || action=="center" || action=="plant") {
            const bool rebuilding=action!="plant" && !game.at("structures").empty();
            const bool resumeHiring=action!="plant" && !activeCenter(game) &&
                game.at("initialPreparation")==false && game.at("hiringPaidDay")!=game.at("day");
            if (!placement.place(game,input,identity+"-"+std::to_string(sequence+1))) note="rejected";
            else {
                if (rebuilding) reconnectFarm();
                if (resumeHiring) dawn::openHiring(game,farmService);
                routes.plotsChanged();
            }
        } else if (action=="growth" || action=="multiply") {
            note=workforce::power::cast(game,action,input.at("targetId"),identity+"-"+std::to_string(sequence+1));
            if (note.empty() && !game.at("spells").back().at("power").at("benefited").get<bool>())
                extra["spentPower"]=action;
        } else if (action=="bless") {
            if (!routes.bless(game,input.value("targetId",std::string{}),identity+"-"+std::to_string(sequence+1)))
                note="rejected";
            else gesture=ritual::begin(game,input,spatial_surface_anywhere);
        } else if (action=="shield") {
            if (!shield::cast(game,input,identity+"-"+std::to_string(sequence+1))) note="rejected";
        } else if (action=="attack") {
            if (!wave.attack(game,input,identity+"-"+std::to_string(sequence+1),
                             {routes,arrivals})) note="rejected";
        } else if (action=="harvest") {
            if (!input.contains("targetId") || !input.at("targetId").is_string() ||
                workforce::manualHarvest(game,identity+"-"+std::to_string(sequence+1),input.at("targetId")) !=
                    workforce::ManualHarvestResult::accepted) note="rejected";
            else routes.changed();
        } else if (action=="repair") {
            note=workforce::requestRepair(game,input.at("targetId"),identity+"-"+std::to_string(sequence+1));
            if (note.empty()) routes.changed();
        } else if (action == "hire" || action == "extra") {
            if (!hire(input,action == "extra")) note = "rejected";
        } else if (action=="tutorialDismiss" || action=="tutorialPresent" || action=="tutorialUpdate" ||
                   action=="tutorialSkip") {
            if (!tutorial) throw std::invalid_argument("Tutorial not enabled");
        } else if (action == "advance") {
            const double value=input.at("seconds");
            const auto requested=simtime::ticks(value);
            if (input.contains("micros") && (!input.at("micros").is_number_integer() ||
                input.at("micros")!=requested || simtime::seconds(requested)!=value))
                throw std::invalid_argument("Inconsistent advance request");
            simtime::Tick consumed=0;
            const bool inRaid=workforce::present(game,"raid");
            if (game.at("pauses").empty() && !workforce::present(game,"result") && !waitingForCenter(game) &&
                !waitingForFirstHire(game)) {
                // Use the last camera observation on the next step. A moving
                // camera must not compete with user commands or add a step.
                if (input.contains("microView")) director.observe(game,input.at("microView"));
                consumed=advance(requested);
                director.advance(game,consumed);
                if (consumed && !inRaid && !workforce::present(game,"raid")) prepareApproaches(game,consumed);
            }
            if (input.contains("requestId")) {
                auto &ack=extra["advanceAck"];
                ack={{"requestId",input.at("requestId")},{"inputSecondsConsumed",simtime::seconds(consumed)},
                     {"inputMicrosConsumed",consumed}};
                if (consumed>0 && consumed<requested && game.at("pauses").empty() &&
                    !workforce::present(game,"result") && (inRaid || workforce::present(game,"raid")))
                    ack["inputStopReason"]="raid-transition";
                // A restored clock can land on the exact alarm tick. Publish
                // the first pose before moving, with the whole packet still due.
                if (!consumed && requested && !inRaid && workforce::present(game,"raid") &&
                    game.at("pauses").empty() && !workforce::present(game,"result"))
                    ack["inputStopReason"]="raid-entry";
            }
        } else if (action == "save") {
            if (workforce::present(game,"result") ||
                workforce::contains(game.at("pauses"),"campaign-cinematic")) note="save-unavailable";
            else {
                Json copy=game;
                checkpoint::save(copy,wave,gesture);
                copy["wildSession"]=1;
                if (!input.value("currentSlot",false)) copy["slotId"]=newIdentity();
                copy["savedAt"]=std::chrono::duration_cast<std::chrono::milliseconds>(
                    std::chrono::system_clock::now().time_since_epoch()).count();
                // Only a queued worker lacks a confirmed body. An admitted
                // worker can still be waiting for its first route.
                for (auto &w:copy.at("workers")) {
                    if (arrivals.pending(w.at("id"))) w["nativeRouteAdmission"]="pending-farm-arrival-resources";
                    else w.erase("nativeRouteAdmission");
                }
                extra["save"]=copy.dump();
            }
        } else if (action=="removeWall") {
            if (!input.contains("targetId") || !input.at("targetId").is_string() ||
                !placement.removeWall(routes,game,input.at("targetId"),identity+"-"+std::to_string(sequence+1))) note="rejected";
            else routes.plotsChanged();
        } else if (action=="wall") {
            WallIssue issue;
            if (!placement.buildWall(routes,game,input,identity+"-"+std::to_string(sequence+1),issue)) {
                note="rejected";
                extra["wallIssue"]={issue.reason,issue.cost,issue.available};
            } else routes.plotsChanged();
        } else throw std::invalid_argument("Unsupported native campaign command: " + action);

        // Interactive sowing ends with a visible lesson before opening payroll.
        // waitingForFirstHire already holds the day while the guide speaks.
        // A single-shot client finishes with its plant command. An interactive
        // tool can keep planting until it explicitly closes the session.
        const bool finished=action=="openInitialHiring" || (action=="plant" && !input.value("keepPlanting",false));
        const bool openHiring=finished && note.empty() && game.at("initialPreparation")==true &&
            game.at("hiringPaidDay")!=game.at("day") && !workforce::contains(game.at("pauses"),"hiring");
        Json records=Json::array();
        if (openHiring) {
            if (tutorial) {
                auto before=tutorial->execute(game,{{"action","tutorialUpdate"}});
                records=before.at("profileRecords");
                const auto &line=before.at("presentation");
                if (!line.is_null() && line.at("id")=="basic.hiring") {
                    explainingHire=action=="openInitialHiring" && line.value("reading",false);
                    if (!explainingHire)
                        hiringNarration=tutorial->execute(game,{{"action","tutorialPresent"}}).at("presentation");
                }
            }
            if (!explainingHire) game.at("pauses").push_back("hiring");
        }
        if (!workforce::contains(game.at("pauses"),"hiring")) hiringNarration=nullptr;
        if (tutorial && action!="tutorialGuide") {
            auto lesson=tutorial->execute(game,input);
            auto &out=lesson.at("profileRecords");
            out.insert(out.begin(),records.begin(),records.end());
            if (explainingHire && action=="tutorialDismiss" && lesson.at("value")==true &&
                input.at("messageId")=="basic.hiring") {
                explainingHire=false;
                game.at("pauses").push_back("hiring");
                lesson["presentation"]=nullptr;
            }
            // Don't offer a second lesson while the user is still placing seeds.
            if (!explainingHire && game.value("initialPreparation",false) &&
                !lesson.at("presentation").is_null() && lesson.at("presentation").at("id")=="basic.hiring")
                lesson["presentation"]=nullptr;
            lesson["hiringNarration"]=hiringNarration;
            extra["tutorial"]=std::move(lesson);
        }
        auto actors=action=="tutorialGuide"?arrivals.visibleRows(game):fieldAudio.project(game,arrivals,extra);
        wave.project(game,actors);
        const bool query=action=="save" || action=="tutorialGuide" || action=="previewVillage";
        if (!query)
            director.reconcile(game,note.empty() && action!="start" && action!="advance" &&
                action!="tutorialUpdate" && action!="microSchedule" && action!="microSettle" && action!="microDisable");
        auto reply=workdayView(game,std::move(actors));
        if (const auto models = raidModels()) reply["raidModels"] = models;
        if (reply.at("hiring")==true) reply["hiringReserve"]=dawn::startupCost(game);
        auto &defense=reply.at("defense");
        defense["fieldGestures"]=true;
        static_assert(std::size(workforce::model::crops)==8);
        for (const auto &crop:workforce::model::crops) defense["seedPrices"].push_back(crop.cost);
        if (game.value("postgame",false) && Permissions(game).buildCenter()) {
            if (const auto price=villagePrice(game.at("villages").size()+1)) {
                auto &offer=defense["settlement"];
                offer={{"culture",game.at("culture")},{"cost",*price}};
                // Only return a footprint for a deliberate query. The full
                // expansion projection remains available to other consumers.
                if (action=="previewVillage") {
                    const auto &plan=extra.at("expansion");
                    auto &quote=offer["quote"];
                    quote={{"x",input.at("x")},{"z",input.at("z")},{"valid",plan.at("valid")},
                           {"affordable",plan.value("affordable",false)},{"needsCenter",plan.value("needsCenter",false)}};
                    if (plan.at("valid")==true) {
                        const auto &site=plan.at("site");
                        quote["site"]=Json::array({site.at("x"),site.at("z")});
                        for (const auto &unit:site.at("buildings"))
                            quote["buildings"].push_back(Json::array({unit.at("x"),unit.at("z"),unit.at("radius")}));
                    }
                }
            }
        }
        if (reply.at("extra")==true) {
            defense["extraReserve"]=dawn::startupCost(game);
            for (const auto &s:game.at("structures"))
                if (s.at("kind")=="center" && s.at("status")=="intact")
                    defense["staffCenters"].push_back(Json::array({s.at("id"),s.at("x"),s.at("z"),1.8,true}));
        }
        if (Permissions(game).work()) {
            for (const auto &task:game.at("tasks"))
                if (task.at("kind")=="harvest" && !workforce::present(task,"workerId") && !task.value("preferred",false))
                    defense["harvest"].push_back(task.at("targetId"));
            for (const auto &s:game.at("structures")) {
                if (s.at("kind")!="wall") continue;
                if (micro::eligible(s,true)) defense["wood"].push_back(Json::array({s.at("id"),s.at("x"),s.at("z"),1.,true}));
                defense["removals"].push_back(Json::array({s.at("id"),s.at("x"),s.at("z"),1.2,true,
                    walls::refund(s),workforce::present(s,"blessing")}));
            }
        }
        // Keep the sowing hint when a second center is out of budget.
        if (defense.contains("unservedCrate") && activeCenter(game) &&
            !dawn::canPlace(game,false,workforce::model::centerPrice))
            defense.erase("unservedCrate");
        if (director.visibleTicket(game)) {
            reply["microevent"]=game.at("wildMicro").at("ticket");
            defense["microevent"]=reply.at("microevent");
        }
        reply.update(extra);
        publishFieldPace(reply,game,tutorial.has_value());
        if (explainingHire) reply["explainingHire"]=true;
        reply["waitingForCenter"]=waitingForCenter(game);
        reply["waitingForFirstHire"]=waitingForFirstHire(game);
        if (reply.at("waitingForCenter")==true || reply.at("waitingForFirstHire")==true)
            reply["holdFastForward"]=true;
        reply["note"] = note;
        reply["nativeAnimals"] = 1;
        reply["palettes"] = Json::array();
        const auto batch=game.find("_commandEvents");
        const Json empty;
        const auto &events=batch==game.end()?empty:*batch;
        presentation::updateGesture(gesture,events,game.at("elapsed"),spatial_surface_anywhere);
        animalStrikes.publish(reply.at("defense"),game,events,spatial_fluid_level_anywhere);
        blessingLights.publish(reply.at("defense").at("effects"),events,game.at("elapsed"));
        reply["gesture"]=gesture;
        presentation::publish(reply,game,events,sequence+1,action=="start",
                              music && action!="tutorialGuide");
        director.publish(reply);
        // Keep the receipt on the confirmed reply for non-visual consumers too.
        if (const auto it=reply.find("microReceipt"); it!=reply.end())
            reply.at("defense")["microReceipt"]=*it;
        fieldEffects.project(reply,game,events,spatial_fluid_level_anywhere);
        const auto &biome=game.at("biome");
        if (biome!="volcanes" && biome!="desierto") {
            for(const auto &row:reply.at("actors")) {
                const bool animal=row.is_object();
                const float x=animal?row.at("x").get<float>():row.at(3).get<float>();
                const float z=animal?row.at("z").get<float>():row.at(4).get<float>();
                const float level=spatial_fluid_level_anywhere(x,z);
                if(!(level>0))continue;
                // The wetland has a shallow visual substrate. Its channel mask
                // gives a continuous cross section from bank to open water.
                const float depth=biome=="manglares" ?
                    1.94f*std::clamp((spatial_wetland_mask_anywhere(x,z)-.61f)/.34f,0.f,1.f) :
                    std::min(2.f,(biome=="gran-canon"?2.1f:2.8f)*(level-spatial_surface_anywhere(x,z)));
                if(depth>0)reply["immersion"][(animal?row.at("id"):row.at(0)).get<std::string>()]={level,depth};
            }
        }
        // Consume this command's confirmed events once. FieldEffects owns
        // arrival and repair notices, including their expiry times.
        villageSignals.publish(game,events,gesture,reply,!query && note.empty(),workforce::model::temperament);
        if (!events.empty() && input.value("observeEvents",false)) reply["observedEvents"]=events;
        receivers.publish(reply,game,events,workforce::model::pressure::collapseSeconds);
        if (action!="start") hudEvents.publish(reply,game,events,spatial_surface_anywhere);
        if (batch!=game.end()) game.erase(batch);
        reply["impactOwners"] = {{"session",identity},{"seq",sequence+1},{"rows",Json::array()}};
        const auto result = writer.write(reply.dump());
        ++sequence;
        return result;
    }
};

NativeSession::NativeSession(const std::filesystem::path &,const std::filesystem::path &)
    : state_(std::make_unique<State>()) {}
NativeSession::~NativeSession() = default;
const terrain::Expansion *NativeSession::expansion() const noexcept {
    return state_ && state_->expanded ? &*state_->expanded : nullptr;
}
int NativeSession::previewWall(const WallProbe &probe) {
    if (!state_ || state_->game.empty()) return WallProbe::unavailable;
    return state_->placement.previewWall(state_->game,probe);
}
void NativeSession::close() noexcept { state_.reset(); }

std::string_view NativeSession::submit(std::string_view command) {
    if (!state_) throw std::logic_error("Native campaign closed");
    try {
        if (command.empty() || command.size() > FrameReader::maxJson ||
            command.find('\n') != std::string_view::npos)
            throw std::invalid_argument("Invalid campaign input");
        state_->expanded.reset();
        return state_->submit(Json::parse(command));
    } catch (...) {
        // Never allow a second command after a failed physical transition.
        close();
        throw;
    }
}
} // namespace wild::campaign
