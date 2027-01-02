#include "micro-test.h"
#include "../actor-catalog.h"
#include "farm-contacts-test.h"
#include "field-effects-test.h"
#include "crop-impact-test.h"
#include "contact-test.h"
#include "session-probe.h"
#include "../simulation-time.h"
#include "shield-test.h"
#include "manual-harvest.h"
#include "field-pace.h"
#include "../field-speed.h"
#include "blessing-test.h"
#include "wall-test.h"
#include "leisure-test.h"
#include "lesson-test.h"
#include "encounter-test.h"
#include "native-slot.h"
#include "navigation-draft-test.h"
#include "initial-site-test.h"
#include "expansion-test.h"
#include "expansion-access-test.h"
#include "collapse-test.h"
#include "../scene-publication.h"
#include "animal-strikes.h"
#include "../motion/campaign-animal.h"
#include "../motion/live-hit.h"
#include "preparation-clock-test.h"
#include "world-sites.h"
#include "../world-terrain-state.h"
#include "guardian-origin.h"
#include <iostream>
#include <fstream>
#include <filesystem>
#include <set>
#include <map>

using Json = nlohmann::json;
using namespace wild::campaign;
extern "C" int spatial_body_count();
extern "C" int nav_intent_route_reservation_count();

// Exercise the real protocol with deterministic timestamps, independently
// of the render loop. The threaded test below exercises mailbox ownership.
static void exportSave(const std::filesystem::path &dir,const char *name,const Json &game);
static void firstWater(const std::string &scene,const Json &options,const std::string &label,
                       const std::filesystem::path &dir={}) {
    NativeSession engine("engine",".");
    unsigned sequence=0;
    auto send=[&](Json input) {
        const auto bytes=engine.submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad motion frame");
        auto reply=Json::parse(frame.json());
        if (input.at("action")=="advance") {
            const auto &ack=reply.at("advanceAck");
            if (ack.at("requestId")!=sequence) throw std::runtime_error("Wrong movement receipt");
        }
        return reply;
    };
    // Isolate both shift boundaries from the separately owned raid schedule.
    auto quiet=Json::parse(scene);
    quiet["nightPlan"]={{"group",Json::array()},{"done",true}};
    send({{"action","start"},{"snapshot",quiet.dump()},{"tutorial",options}});
    const auto baseline=spatial_body_count();
    std::set<std::string> home;
    send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    send({{"action","recommended"}});
    auto at=send({{"action","tutorialGuide"},{"toolKind","plant"}}).at("guide").at("target").at("position");
    auto plantedView=send({{"action","plant"},{"crop",0},{"x",at[0]},{"z",at[2]},{"keepPlanting",true}});
    if (plantedView.at("hiring")!=false || plantedView.at("placed").at("plants").size()!=1)
        throw std::runtime_error("Interactive planting ended early");
    const auto intro=send({{"action","openInitialHiring"}});
    if (intro.at("hiring")==false && intro.at("tutorial").at("presentation").at("id")=="basic.hiring")
        send({{"action","tutorialDismiss"},{"messageId","basic.hiring"}});
    if (send({{"action","tutorialUpdate"}}).at("hiring")!=true ||
        send({{"action","openInitialHiring"}}).at("note")!="rejected")
        throw std::runtime_error("Expected exactly one initial hiring prompt");
    auto tick=[&](){return send({{"action","advance"},{"requestId",++sequence},{"seconds",.25},{"micros",250000}});};
    auto held=tick();
    if (held.at("advanceAck").at("inputMicrosConsumed")!=0 || held.at("advanceAck").at("inputSecondsConsumed")!=0 || held.at("elapsed")!=0)
        throw std::runtime_error("Time passed in hiring");
    auto first=send({{"action","hire"},{"crew",{1,1,1,1}}});
    const auto &door=first.at("actors").at(0);
    send({{"action","tutorialDismiss"},{"messageId","basic.work"}});
    const auto funds=first.at("money").get<std::int64_t>();
    Json picker;
    int payment=0;
    double carried=0,paid=0,carryTravel=0;
    double firstSecond=0,firstGrowth=0,firstTravel=0,interpolated=1e9;
    Json previous=first.at("actors"),departed=Json::object();
    bool ran=false,planted=false,watered=false;
    constexpr double runStep=2.4*.25+1e-4;
    std::map<std::string,int> contacts;
    std::set<std::string> visual;
    double nearest=1e9,travel=0,x=door.at(3),z=door.at(4);
    for (int i=1;i<=2000;++i) {
        auto view=tick();
        for (auto k:{"sowAudio","waterAudio","harvestAudio"})
            if (view.contains(k)) for (const auto &event:view.at(k)) ++contacts[event.at("kind").get<std::string>()];
        for (const auto *key:{"village","fieldFx"}) if (view.contains(key))
            for (const auto &row:view.at(key)) visual.insert(row[0].get<std::string>());
        if (!dir.empty() && view.contains("harvestAudio")) for (const auto &event:view.at("harvestAudio")) {
            const auto &kind=event.at("kind");
            if (kind=="contact-start" || kind=="farm_harvest_pick") {
                const auto save=send({{"action","save"}}).at("save").get<std::string>();
                exportSave(dir,kind=="contact-start"?"before-pick":"after-pick",Json::parse(save));
            }
        }
        const auto &people=view.at("actors");
        const double now=i*.25;
        if (view.at("advanceAck").at("inputMicrosConsumed")!=250000 || view.at("advanceAck").at("inputSecondsConsumed")!=.25 ||
            std::abs(view.at("elapsed").get<double>()-now)>1e-8 ||
            std::abs(view.at("time").get<double>()-now)>1e-8) throw std::runtime_error("Motion clock: "+label);
        auto actor=[](const Json &rows,const Json &id)->const Json* {
            for (const auto &row:rows) if (row.at(0)==id) return &row;
            return nullptr;
        };
        auto distance=[](const Json &p,const Json &q) {
            return std::hypot(p[3].get<double>()-q[3].get<double>(),p[4].get<double>()-q[4].get<double>());
        };
        for (const auto &p:previous) if (!actor(people,p[0])) {
            const bool male=p[1]=="olderMale" || p[1]=="youngMale";
            // The final sample is at most one quarter-second from the door.
            if (now<=(male?250:300) || distance(door,p)>runStep || !home.insert(p[0].get<std::string>()).second)
                throw std::runtime_error("Unexpected disappearance: "+label+" t="+std::to_string(now)+" "+p.dump());
        }
        for (size_t j=0;j<people.size();++j) {
            const auto &p=people[j];
            const auto &id=p[0].get_ref<const std::string &>();
            if (home.count(id)) throw std::runtime_error("Duplicate departure: "+label);
            if (!departed.contains(id) && distance(door,p)>.56) departed[id]=now;
            const auto *before=actor(previous,id);
            if (before && distance(*before,p)>runStep) throw std::runtime_error("Worker jump: "+label+" "+id);
            for (size_t k=0;k<j;++k) {
                const auto &q=people[k];
                nearest=std::min(nearest,distance(p,q));
                const auto *other=actor(previous,q[0]);
                if (!before || !other) continue;
                const double dx=before->at(3).get<double>()-other->at(3).get<double>();
                const double dz=before->at(4).get<double>()-other->at(4).get<double>();
                const double vx=p[3].get<double>()-q[3].get<double>()-dx;
                const double vz=p[4].get<double>()-q[4].get<double>()-dz;
                const double length=vx*vx+vz*vz;
                const double t=length>0 ? std::clamp(-(dx*vx+dz*vz)/length,0.,1.) : 0.;
                interpolated=std::min(interpolated,std::hypot(dx+t*vx,dz+t*vz));
            }
        }
        previous=people;
        if (nearest<.56-1e-8 || interpolated<.56-1e-8)
            throw std::runtime_error("Worker overlap: "+label+" t="+std::to_string(i*.25)+
                " physical="+std::to_string(nearest)+" interpolated="+std::to_string(interpolated));
        if (!firstGrowth) {
            if (people.empty() || people[0][0]!=door[0]) throw std::runtime_error("Unstable planting roster: "+label);
            const auto &a=people[0];
            const double nx=a[3],nz=a[4],moved=std::hypot(nx-x,nz-z);
            if (moved>runStep) throw std::runtime_error("Worker jump: "+label);
            travel+=moved; x=nx; z=nz;
            if (i==4) firstSecond=std::hypot(nx-door.at(3).get<double>(),nz-door.at(4).get<double>());
            ran|=a[2]=="run" && moved>0;
            planted|=ran && a[2]=="plant";
            watered|=planted && a[2]=="water";
            if (!firstGrowth && view.at("placed").at("plants").at(0).at("growth")>0) {
                if (!watered || people.size()<2) throw std::runtime_error("Missing field work: "+label);
                firstGrowth=i*.25;
                firstTravel=travel;
            }
        }
        const auto balance=view.at("money").get<std::int64_t>();
        for (const auto &row:people) {
            if (row.at(2)=="harvest") {
                if (balance!=funds || !firstGrowth) throw std::runtime_error("Early harvest: "+label);
                picker=row.at(0);
            }
            if (row.at(2)!="carry") continue;
            if (row.at(0)!=picker || balance!=funds || !view.at("placed").at("plants").empty())
                throw std::runtime_error("Wrong cargo: "+label);
            if (!carried) {
                carried=i*.25;
                const auto &profile=row.at(1);
                payment=(profile=="youngMale" || profile=="olderMale") ? 14 : 11;
            }
            carryTravel=std::max(carryTravel,std::hypot(row.at(3).get<double>()-at.at(0).get<double>(),
                                                        row.at(4).get<double>()-at.at(2).get<double>()));
        }
        if (balance!=funds) {
            if (!carried || carryTravel<=.25 || balance!=funds+payment)
                throw std::runtime_error("Premature or duplicate payment: "+label);
            if (!paid) {
                paid=i*.25;
                std::cout << "Paid " << label << " picked=" << carried << " received=" << paid
                          << " carrier=" << picker << " amount=" << payment << " distance=" << carryTravel << '\n';
            }
        } else if (paid) throw std::runtime_error("Lost payment");
        if (firstGrowth && departed.size()==4 && paid && people.empty() && now>=paid+2) {
            for (const char *kind:{"soil","seed","splash","leaf","lift","delivery","arrival","dust","dig","pour","reap"})
                if (!visual.count(kind)) throw std::runtime_error("Missing field effect: "+label+" "+kind);
            if (contacts["farm_sow"]!=1 || contacts["farm_seeds_drop"]!=1 || contacts["farm_harvest_pick"]!=1 ||
                !contacts["soil"] || contacts["soil"]!=contacts["can-start"] || contacts["can-stop"]!=contacts["can-start"])
                throw std::runtime_error("Farm sound count: "+label+" "+Json(contacts).dump());
            if (home.size()!=4 || nav_intent_route_reservation_count() || spatial_body_count()!=baseline)
                throw std::runtime_error("Unreleased roster: "+label);
            std::cout << "Home " << label << " retired=" << home.size() << " at=" << now << '\n';
            std::cout << "Water " << label << " seconds=" << firstGrowth << " metres=" << firstTravel
                      << " firstSecond=" << firstSecond << " separation=" << nearest << " swept=" << interpolated << " departures=" << departed.dump() << '\n';
            return;
        }
    }
    throw std::runtime_error("Incomplete shift "+label+" metres="+std::to_string(travel)+
        " growth="+std::to_string(firstGrowth)+" departures="+departed.dump()+" carried="+std::to_string(carried)+" poses="+previous.dump());
}

// Restore an unclaimed box on the ground. Its original value is preserved
// even when a different person picks it up.
static void recoverCrate(Json scene) {
    auto &source=scene.at("plants").front();
    source["alive"]=false;
    auto &next=scene.at("nextId");
    const auto id="crate-"+std::to_string(next.get<std::uint64_t>());
    next=next.get<std::uint64_t>()+1;
    scene.at("crates").push_back({{"id",id},{"x",source.at("x")},{"z",source.at("z")},
        {"species",source.at("species")},{"sourcePlantId",source.at("id")},{"centerId",source.at("centerId")},
        {"value",{{"n","66"},{"d","5"}}},{"delivered",false},{"carrierId",nullptr}});
    // Repeat this exact approach straddling closing time in three phases.
    // The sample times come from this route, not a particular terrain mesh.
    double pickup=0,transit=0;
    for (const std::string mode:{"ordinary","walking","acting","carrying"}) {
        const double start=mode=="ordinary"?0.:300.-(mode=="walking"?1.:mode=="acting"?pickup:transit)-.125;
        scene["time"]=scene["elapsed"]=start;
        scene["nightPlan"]={{"group",Json::array()},{"done",true}};
        NativeSession engine("engine",".");
        auto send=[&](const Json &input) {
            const auto bytes=engine.submit(input.dump());
            FrameReader frame;
            if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad recovery frame");
            return Json::parse(frame.json());
        };
        send({{"action","start"},{"snapshot",scene.dump()}});
        const auto first=send({{"action","hire"},{"crew",{0,1,0,0}}});
        const auto funds=first.at("money").get<int>();
        bool picked=false,carried=false,settled=false,home=false,boundary=false;
        for (int i=1;i<=480;++i) {
            auto view=send({{"action","advance"},{"seconds",.25}});
            const auto delta=view.at("money").get<int>()-funds;
            if (view.at("actors").empty()) {
                if (start+i*.25<=300 || delta!=(settled?14:0) || nav_intent_route_reservation_count())
                    throw std::runtime_error("Unexpected cleanup: "+mode);
                home=true;
                break;
            }
            const auto &pose=view.at("actors").at(0);
            if (pose.at(1)!="youngFemale") throw std::logic_error("Unexpected crate collector");
            if (start+i*.25==299.875) {
                if (pose[2]!=(mode=="walking"?"run":mode=="acting"?"harvest":"carry"))
                    throw std::runtime_error("Missed end of shift: "+mode);
                boundary=true;
            }
            if (pose[2]=="harvest" && !picked) {
                picked=true;
                if (mode=="ordinary") pickup=i*.25;
            }
            if (pose[2]=="carry" && !carried) {
                if (!picked) throw std::runtime_error("Missed pickup");
                carried=true;
                if (mode=="ordinary") transit=i*.25;
            }
            if (delta==14 && carried && pose[2]!="carry") settled=true;
            if (delta!=(settled?14:0)) throw std::runtime_error("Incorrect crate payment");
            if (mode=="ordinary" && i==240) break;
        }
        if (mode!="ordinary" && (!boundary || !home)) throw std::runtime_error("Incomplete return: "+mode);
        if (mode=="walking" ? picked || carried || settled : !settled) throw std::runtime_error("Wrong settlement: "+mode);
    }
    std::cout << "Recovered crate once for 14 coins with a replacement collector; cutoff checked on approach, pickup and delivery\n";
}
// Export only snapshots produced and reopened by the native authority.
// Use a fresh QA directory, never a player's profile or a V8 save as input.
static void exportSave(const std::filesystem::path &dir,const char *name,const Json &game) {
    if (!nativeSlot(game) || game.at("wildSession")!=1) throw std::runtime_error("Invalid exported save");
    std::ofstream file;
    file.exceptions(std::ios::badbit|std::ios::failbit);
    file.open(dir/(std::string(name)+".json"),std::ios::binary);
    file<<game.dump();
    file.close();
}
static void resumeWork(const std::string &scene,const Json &options,const std::filesystem::path &dir={}) {
    std::unique_ptr<NativeSession> engine;
    auto send=[&](const Json &input) {
        const auto bytes=engine->submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad checkpoint frame");
        return Json::parse(frame.json());
    };
    auto start=[&](const std::string &snapshot) {
        engine=std::make_unique<NativeSession>("engine",".");
        return send({{"action","start"},{"snapshot",snapshot},{"tutorial",options},{"musicEvents",1}});
    };
    std::set<std::string> slots;
    auto reload=[&](const char *where) {
        const auto reply=send({{"action","save"}});
        const auto text=reply.at("save").get<std::string>();
        const auto copy=Json::parse(text);
        if (!nativeSlot(copy) || copy.at("wildSession")!=1 || copy.contains("_commandEvents") || copy.contains("workerNativeAuthorityCheckpoint") ||
            !slots.insert(copy.at("slotId").get<std::string>()).second)
            throw std::runtime_error("Invalid native save identity");
        engine.reset();
        if (spatial_body_count() || nav_intent_route_reservation_count()) throw std::runtime_error("Save retained a body");
        if (slots.size()==1) {
            for (auto invalid:{Json{{"wildSession",2}}, Json{{"workerNativeAuthorityCheckpoint",Json::object()}}}) {
                auto bad=copy;
                bad.update(invalid);
                if (nativeSlot(bad)) throw std::runtime_error("Offered incompatible save");
                try {
                    start(bad.dump());
                    throw std::runtime_error("Accepted incompatible checkpoint");
                } catch (const std::invalid_argument &) {
                    engine.reset();
                }
            }
        }
        const auto restored=start(text);
        if (!restored.at("cues").empty() || restored.at("music").at("starting")!=true ||
            !restored.at("music").at("facts").empty()) throw std::runtime_error("Old effects replayed on restore");
        for (auto key:{"day","time","elapsed","money","workers","placed"})
            if (reply.at(key)!=restored.at(key)) throw std::runtime_error(std::string("Changed checkpoint ")+where+" "+key);
        std::map<std::string,std::pair<double,double>> positions;
        for (const auto &w:reply.at("actors")) positions.emplace(w[0].get<std::string>(),std::make_pair(w[3].get<double>(),w[4].get<double>()));
        if (restored.at("actors").size()!=positions.size()) throw std::runtime_error("Changed active roster");
        for (const auto &w:restored.at("actors")) {
            const auto &p=positions.at(w[0].get<std::string>());
            if (w[3]!=p.first || w[4]!=p.second) throw std::runtime_error("Restore moved worker");
        }
        if (!dir.empty()) exportSave(dir,where,copy);
        std::cout << "Reload " << where << " elapsed=" << restored.at("elapsed") << " bodies=" << positions.size() << '\n';
    };
    start(scene);
    send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    reload("empty");
    send({{"action","recommended"}});
    const auto at=send({{"action","tutorialGuide"},{"toolKind","plant"}}).at("guide").at("target").at("position");
    send({{"action","plant"},{"crop",0},{"x",at[0]},{"z",at[2]}});
    const auto funds=send({{"action","hire"},{"crew",{1,1,1,1}}}).at("money").get<int>();
    send({{"action","tutorialDismiss"},{"messageId","basic.work"}});
    bool field=false,carrier=false,harvested=false;
    for (int step=0;step<1100;++step) {
        const auto frame=send({{"action","advance"},{"seconds",.25},{"requestId",step+1}});
        if (step==3) reload("approach");
        for (const auto &actor:frame.at("actors")) {
            if (!field && (actor[2]=="plant" || actor[2]=="water")) {
                reload("action");
                field=true;
            }
            if (!harvested && actor[2]=="harvest") {
                const auto save=[&]{ return Json::parse(send({{"action","save"}}).at("save").get<std::string>()); };
                const auto before=save();
                const auto id=before.at("plants").front().at("id");
                const Json order={{"action","harvest"},{"targetId",id},{"observeEvents",true}};
                if (send({{"action","harvest"},{"targetId","unknown"}}).at("note")!="rejected")
                    throw std::runtime_error("Missing crop accepted");
                for (int attempt=0;attempt<2;++attempt) {
                    const auto prior=save();
                    const auto reply=send(order);
                    const auto after=save();
                    if (reply.at("note")!="" || reply.at("observedEvents").size()!=1 ||
                        reply.at("observedEvents").front().at("type")!="HarvestRequested" ||
                        after.at("tasks")!=before.at("tasks") || after.at("ledger")!=before.at("ledger") ||
                        after.at("workers")!=prior.at("workers") || after.at("elapsed")!=before.at("elapsed"))
                        throw std::runtime_error("Manual harvest disrupted an assigned task");
                    if (!attempt) reload("harvest");
                }
                harvested=true;
            }
            if (!carrier && actor[2]=="carry") {
                reload("carry");
                carrier=true;
            }
        }
        if (frame.at("money")>funds) {
            if (!field || !carrier || !harvested || slots.size()!=5) throw std::runtime_error("Missing field checkpoint");
            reload("paid");
            const auto next=send({{"action","advance"},{"seconds",.25},{"requestId",step+2}});
            if (next.at("money")!=frame.at("money")) throw std::runtime_error("Double delivery after restore");
            return;
        }
    }
    throw std::runtime_error("Saved crop was never delivered");
}

// Run a complete encounter under the same thread, production clock and
// local transport as the app. A raw submit loop cannot detect stalled debt.
static void encounterClock(Json scene, bool atEntry=false) {
    scene.update(Json{{"time",420.},{"elapsed",420.},{"initialPreparation",false},{"hiringPaidDay",1},
        {"dayPlan",nullptr},{"pauses",Json::array()},
        {"nightPlan",{{"introductory",true},{"done",false},{"at",420.03125},{"group",Json::array({"warthog"})},
                      {"actors",Json::array({Json{{"species","warthog"},{"hits",1}}})}}}});
    if (atEntry) scene["time"]=scene["elapsed"]=420.0312499;
    test::SessionProbe session({{"action","start"},{"snapshot",scene.dump()},{"musicEvents",1}},5);
    const auto after=session.playUntil(438.);
    if (after.at("raid")!=false || !after.at("actors").empty() ||
        after.at("placed").at("structures").front().at("hp")!=580 ||
        !after.at("pauses").empty()) throw std::runtime_error("Raid did not return control");
    session.close();
    if (spatial_body_count() || nav_intent_route_reservation_count())
        throw std::runtime_error("Raid clock leaked a reservation");
    std::cout << "Thread clock: encounter through retirement, 600 to 580 at 5x\n";
}

static void chapter(Json scene) {
    scene["day"]=11;
    scene["completedNights"]=10;
    scene["initialPreparation"]=false;
    scene["hiringPaidDay"]=nullptr;
    scene["cinematicSeenAct"]=0;
    scene["pauses"]=Json::array({"hiring"});
    NativeSession engine("engine",".");
    auto send=[&](const Json &input) {
        const auto bytes=engine.submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad chapter frame");
        return Json::parse(frame.json());
    };
    auto start=send({{"action","start"},{"snapshot",scene.dump()},{"musicEvents",1}});
    // A chapter tied to payroll must still be offered after reconstruction.
    if (start.at("waitingForCenter")!=true || start.at("hiring")!=false ||
        start.at("music").at("act")!=0 || !start.at("music").at("facts").empty())
        throw std::runtime_error("Chapter before center");
    start=send({{"action","recommended"}});
    if (start.at("music").at("act")!=1 || !start.at("music").at("facts").empty() ||
        send({{"action","cinematicFinish"},{"act",1}}).at("note")!="rejected" ||
        send({{"action","cinematicStart"},{"act",2}}).at("note")!="rejected")
        throw std::runtime_error("Invalid chapter boundary");
    for (int repeat=0;repeat<2;++repeat) {
        auto begun=send({{"action","cinematicStart"},{"act",1}});
        if (begun.at("note")!="" || begun.at("pauses")!=Json::array({"hiring","campaign-cinematic"}))
            throw std::runtime_error("Lost chapter pause on retry");
    }
    const auto held=send({{"action","advance"},{"requestId",1},{"seconds",.25}});
    if (held.at("advanceAck").at("inputSecondsConsumed")!=0 || held.at("advanceAck").contains("inputStopReason"))
        throw std::runtime_error("Movie advanced clock");
    const auto blocked=send({{"action","save"}});
    if (blocked.contains("save") || blocked.at("note")!="save-unavailable" ||
        blocked.at("pauses")!=held.at("pauses") || !blocked.at("music").at("facts").empty())
        throw std::runtime_error("Save interrupted chapter");
    auto finish=send({{"action","cinematicFinish"},{"act",1}});
    if (finish.at("note")!="" || finish.at("pauses")!=Json::array({"hiring"}) ||
        finish.at("music").at("act")!=0 || send({{"action","cinematicStart"},{"act",1}}).at("note")!="rejected")
        throw std::runtime_error("Chapter consumed hiring or replayed");
    const auto saved=Json::parse(send({{"action","save"}}).at("save").get<std::string>());
    if (saved.at("cinematicSeenAct")!=1 || saved.contains("_commandEvents")) throw std::runtime_error("Lost chapter");
}

// A controlled boundary, not a replay of a hundred nights.
static void ending(Json scene) {
    scene.update(Json{{"day",100},{"completedNights",99},{"time",599.75},{"elapsed",59999.75},
                      {"cinematicSeenAct",9},{"initialPreparation",false},{"pauses",Json::array()},
                      {"hiringPaidDay",100},{"nightPlan",{{"done",true}}}});
    NativeSession engine("engine",".");
    auto send=[&](const Json &input) {
        const auto bytes=engine.submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad ending frame");
        return Json::parse(frame.json());
    };
    send({{"action","start"},{"snapshot",scene.dump()},{"musicEvents",1}});
    auto win=send({{"action","advance"},{"requestId",1},{"seconds",.25}});
    if (!win.at("hudFeedback").at("victory").get<bool>()) throw std::runtime_error("Missing victory HUD");
    if (win.at("day")!=101 || win.at("result")!="victory" || win.at("music").at("act")!=10 ||
        win.at("music").at("facts").back()[0]!="CampaignWon") throw std::runtime_error("Missing ending");
    auto movie=send({{"action","cinematicStart"},{"act",10}});
    if (movie.at("pauses")!=Json::array({"campaign-cinematic"}) ||
        send({{"action","continuePostgame"}}).at("note")!="unavailable") throw std::runtime_error("Lost final act");
    auto done=send({{"action","cinematicFinish"},{"act",10}});
    if (done.at("music").at("act")!=0 || !done.at("pauses").empty()) throw std::runtime_error("Final act replayed");
    auto open=send({{"action","continuePostgame"}});
    if (open.at("music").at("postgame")!=true || open.at("music").at("facts").size()!=1 ||
        open.at("music").at("facts").front()[0]!="PostgameStarted" || !open.at("result").is_null() ||
        open.at("pauses")!=Json::array({"hiring"})) throw std::runtime_error("Cannot reopen after victory");
    auto twice=send({{"action","continuePostgame"}});
    if (twice.at("note")!="unavailable" || !twice.at("music").at("facts").empty())
        throw std::runtime_error("Postgame rewarded twice");
    auto hire=send({{"action","hire"},{"crew",{1,0,0,0}}});
    const auto next=send({{"action","advance"},{"requestId",2},{"seconds",.25}});
    if (hire.at("hiring")!=false || hire.at("workers")!=1 || next.at("time")!=.25 || next.at("day")!=101)
        throw std::runtime_error("Postgame did not resume");
    std::cout << "Chapter 1 and 10, event delivery and postgame clock passed\n";
}

// Exercise the normal opening, fractional entry receipt, attacks and dawn.
static Json firstNight(const std::string &scene,const Json &options,const std::filesystem::path &dir={}) {
    NativeSession engine("engine",".");
    std::map<std::string,int> facts,sounds;
    int publication=0;
    auto send=[&](const Json &input) {
        const auto bytes=engine.submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad night frame");
        auto reply=Json::parse(frame.json());
        if (input.contains("requestId") && reply.at("advanceAck").at("requestId")!=input.at("requestId"))
            throw std::runtime_error("Mismatched night request");
        ++publication;
        const auto &action=input.at("action");
        if ((action=="start" || action=="save" || action=="tutorialGuide") && reply.contains("hudFeedback"))
            throw std::runtime_error("A read replayed feedback");
        if (action=="recommended" || action=="plant") {
            const auto &hud=reply.at("hudFeedback");
            if (hud.at("ring").at(3)!=(action=="plant") ||
                hud.at("payments").at(0).get<std::string>().front()!='-')
                throw std::runtime_error("Missing confirmed placement or debit");
        }
        if (input.at("action")=="tutorialGuide") {
            if (reply.contains("music")) throw std::runtime_error("Guide emitted music");
            return reply;
        }
        const auto &music=reply.at("music");
        if (music.at("sequence")!=publication || music.at("starting")!=(publication==1))
            throw std::runtime_error("Unordered presentation");
        for (const auto &row:music.at("facts")) {
            ++facts[row[0].get<std::string>()];
            if ((row[0]=="NightStarted" && reply.at("hudFeedback").at("nightfall")!=true) ||
                (row[0]=="RaidSpawned" && reply.at("hudFeedback").at("raid")!=true) ||
                (row[0]=="Dawn" && reply.at("hudFeedback").at("dawn")!=1))
                throw std::runtime_error("Missing transition HUD");
            if (row[0]=="RaidSpawned" && row[1]!="raid-1-night") throw std::runtime_error("Lost raid identity");
            if (row[0]=="Dawn" && row[2]==0) throw std::runtime_error("Missing dawn variant");
        }
        for (const auto &cue:reply.at("cues")) ++sounds[cue.get<std::string>()];
        return reply;
    };
    send({{"action","start"},{"snapshot",scene},{"tutorial",options},{"musicEvents",1}});
    send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    send({{"action","recommended"}});
    auto at=send({{"action","tutorialGuide"},{"toolKind","plant"}}).at("guide").at("target").at("position");
    send({{"action","plant"},{"crop",0},{"x",at[0]},{"z",at[2]}});
    send({{"action","hire"},{"crew",{1,1,1,1}}});
    send({{"action","tutorialDismiss"},{"messageId","basic.work"}});
    for (int i=0;i<2200;++i) {
        auto view=send({{"action","advance"},{"requestId",i+1},{"seconds",.25}});
        const auto &ack=view.at("advanceAck");
        const double consumed=ack.at("inputSecondsConsumed"), now=view.at("time");
        if (ack.at("requestId")!=i+1 || !(consumed>0 && consumed<=.25) ||
            std::abs(now-(i*.25+consumed))>1e-8 || std::abs(view.at("elapsed").get<double>()-now)>1e-8)
            throw std::runtime_error("Mismatched night receipt");
        if (consumed==.25) {
            if (ack.contains("inputStopReason")) throw std::runtime_error("Spurious clock boundary");
            continue;
        }
        if (ack.at("inputStopReason")!="raid-transition") throw std::runtime_error("Missing entry boundary");
        if (now<323 || now>548 || view.at("raid")!=true || view.at("actors").size()!=1 ||
            view.at("actors")[0].at("species")!="warthog" || view.at("actors")[0].at("status")!="entering" ||
            view.at("defense").at("beasts").size()!=1 || spatial_body_count()!=1)
            throw std::runtime_error("Invalid night clock");
        std::cout << "First physical entry at " << now << " final receipt=" << consumed << '\n';
        const auto frozen=send({{"action","save"}});
        if (frozen.at("note")!="" || !nativeSlot(Json::parse(frozen.at("save").get<std::string>())) ||
            frozen.at("actors")!=view.at("actors") || frozen.at("elapsed")!=view.at("elapsed"))
            throw std::runtime_error("Combat save must leave the active wave intact");
        const auto id=view.at("actors")[0].at("id");
        double last=now,x=view.at("actors")[0].at("x"),z=view.at("actors")[0].at("z"),phase=0;
        double due=0,walked=0,hp=600,retreat=0;
        std::set<std::string> attacks;
        std::string attack;
        int request=i+2;
        for (int step=0;step<120;++step) {
            const auto response=send({{"action","advance"},{"requestId",request++},{"seconds",.25}});
            const double at=response.at("elapsed"),dt=response.at("advanceAck").at("inputSecondsConsumed");
            if (dt<=0 || dt>.25 || std::abs(last+dt-at)>1e-8 || std::abs(response.at("time").get<double>()-at)>1e-8)
                throw std::runtime_error("Incorrect attack clock");
            const auto &center=response.at("placed").at("structures").at(0);
            auto checkStrike=[&](const std::string &key, bool hit) {
                const auto &plans=response.at("defense").at("animalStrikes");
                size_t matches=0;
                for (const auto &row:plans) if (row.at(0)==key) {
                    ++matches;
                    const auto *art=wild::strike::find(row.at(1).get<std::string>());
                    if (!art || (row.at(5).get<double>()>=art->contact)!=hit || row.at(6)!=false)
                        throw std::runtime_error("Wrong animal VFX phase");
                }
                if (matches!=1) throw std::runtime_error("Missing or repeated animal VFX");
            };
            if (response.at("raid")==false) {
                if (attacks.size()!=2 || hp!=560 || center.at("hp")!=560 || due || retreat<5 || spatial_body_count()!=0 ||
                    nav_intent_route_reservation_count()!=0 || !response.at("actors").empty() ||
                    !response.at("defense").at("beasts").empty()) throw std::runtime_error("Incomplete retreat");
                const auto after=send({{"action","advance"},{"requestId",request++},{"seconds",.25}});
                if (after.at("advanceAck").at("inputSecondsConsumed")!=.25 ||
                    std::abs(after.at("elapsed").get<double>()-at-.25)>1e-8 || after.at("raid")!=false ||
                    after.at("placed").at("structures").at(0).at("hp")!=560)
                    throw std::runtime_error("Clock stalled after retreat");
                std::cout << "Retired at " << at << " after " << attacks.size() << " hits, no reservations\n";
                Json beforeDawn;
                double through=after.at("elapsed");
                for (int tick=0;tick<700;++tick) {
                    if (through>=599.75) beforeDawn=Json::parse(send({{"action","save"}}).at("save").get<std::string>());
                    const auto dawn=send({{"action","advance"},{"requestId",request++},{"seconds",.25}});
                    const double ack=dawn.at("advanceAck").at("inputSecondsConsumed");
                    through+=ack;
                    if (!(ack>0 && ack<=.25) || std::abs(dawn.at("elapsed").get<double>()-through)>1e-8)
                        throw std::runtime_error("Incorrect elapsed at dawn");
                    if (dawn.at("day")==1) continue;
                    if (std::abs(through-600)>1e-8 || dawn.at("day")!=2 || dawn.at("time")!=0 ||
                        dawn.at("nights")!=1 || dawn.at("hiring")!=true || dawn.at("workers")!=0 ||
                        dawn.at("money")!=after.at("money") || !dawn.at("result").is_null())
                        throw std::runtime_error("Incorrect first dawn");
                    const auto paused=send({{"action","advance"},{"requestId",request++},{"seconds",.25}});
                    if (paused.at("advanceAck").at("inputSecondsConsumed")!=0 ||
                        paused.at("advanceAck").contains("inputStopReason") || paused.at("elapsed")!=dawn.at("elapsed"))
                        throw std::runtime_error("Dawn hiring failed to pause");
                    const auto hire=send({{"action","hire"},{"crew",{1,0,0,0}}});
                    if (hire.at("hiring")!=false || hire.at("workers")!=1 || hire.at("money")>=dawn.at("money"))
                        throw std::runtime_error("Cannot hire on second day");
                    const auto next=send({{"action","advance"},{"requestId",request++},{"seconds",.25}});
                    if (next.at("advanceAck").at("inputSecondsConsumed")!=.25 || next.at("day")!=2 ||
                        std::abs(next.at("time").get<double>()-.25)>1e-8 || std::abs(next.at("elapsed").get<double>()-600.25)>1e-8)
                        throw std::runtime_error("Second day stalled");
                    for (auto kind:{"NightStarted","RaidSpawned","RaidEnded","Dawn"})
                        if (facts[kind]!=1) throw std::runtime_error(std::string("Incorrect fact count: ")+kind);
                    for (auto kind:{"ui_buy","game_attack_alert","game_attack_over"})
                        if (sounds[kind]!=1) throw std::runtime_error(std::string("Incorrect cue count: ")+kind);
                    if (sounds["eco_crop_sold"]<1 || sounds["farm_crop_to_crate"]<1 || sounds["ui_click"])
                        throw std::runtime_error("Unexpected automatic harvest cues");
                    std::cout << "Dawn day 2 elapsed=" << next.at("elapsed") << " money=" << next.at("money")
                              << " energy=" << next.at("energy") << '\n';
                    return beforeDawn;
                }
                throw std::runtime_error("Missed dawn");
            }
            const auto &a=response.at("actors").at(0),&body=response.at("defense").at("beasts").at(0);
            const double distance=std::hypot(a.at("x").get<double>()-x,a.at("z").get<double>()-z);
            const bool leaving=a.at("status")=="retreating";
            if (a.at("id")!=id || body[0]!=id || body[1]!=a.at("x") || body[2]!=a.at("z") ||
                distance>(leaving?3.8:1.5)*dt+1e-5 || (due && distance>1e-8) || a.at("motionPhase")<phase ||
                (leaving && hp!=560) || (retreat>0 && !leaving))
                throw std::runtime_error("Invalid animal motion "+a.dump());
            last=at;
            x=a.at("x");
            z=a.at("z");
            phase=a.at("motionPhase");
            if (leaving) retreat+=distance;
            else walked+=distance;
            if (center.at("hp")!=hp) {
                checkStrike(attack,true);
                if (!due || std::abs(due-at)>1e-8 || hp-center.at("hp").get<double>()!=20 ||
                    walked<1 || a.at("status")=="attacking") throw std::runtime_error("Unexpected impact "+center.dump());
                hp=center.at("hp");
                due=0;
                // A zero-time publication after impact must not start another
                // strike, consume the remaining hit or start retreat early.
                const auto held=send({{"action","advance"},{"requestId",request++},{"seconds",0.}});
                if (held.at("advanceAck").at("inputSecondsConsumed")!=0 || held.at("elapsed")!=at ||
                    held.at("time")!=response.at("time") || held.at("actors")!=response.at("actors") ||
                    held.at("placed").at("structures").at(0)!=center || held.at("defense")!=response.at("defense"))
                    throw std::runtime_error("Impact changed without advancing the clock");
                std::cout << "Strike " << attack << " at " << at << " walked=" << walked << " hp=" << hp << '\n';
            }
            if (a.at("status")=="attacking") {
                const double remaining=a.at("attackRemaining"),duration=a.at("attackDuration");
                checkStrike(a.at("attackId").get<std::string>(),false);
                if (!due) {
                    if (!dir.empty() && attacks.empty()) {
                        const auto strike=send({{"action","save"}});
                        exportSave(dir,"night-strike",Json::parse(strike.at("save").get<std::string>()));
                    }
                    attack=a.at("attackId");
                    if (!attacks.insert(attack).second) throw std::runtime_error("Reused attack");
                    due=at+remaining;
                }
                if (a.at("attackId")!=attack || a.at("animation").empty() || remaining<=0 ||
                    remaining>duration || std::abs(at+remaining-due)>1e-8)
                    throw std::runtime_error("Inconsistent strike");
            } else if (due) throw std::runtime_error("Lost strike");
        }
        throw std::runtime_error("Animal never retired");
    }
    throw std::runtime_error("Missed the first night");
}
struct FarmReplay {
    std::unique_ptr<NativeSession> engine;
    unsigned repairCues=0;
    Json events=Json::array();
    Json send(Json input) {
        input["observeEvents"]=true;
        const auto bytes=engine->submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad farm frame");
        auto reply=Json::parse(frame.json());
        if (reply.contains("observedEvents")) for (const auto &event:reply.at("observedEvents")) events.push_back(event);
        if (input.at("action")=="advance" && input.contains("requestId")) {
            const auto &ack=reply.at("advanceAck");
            if (!ack.at("inputMicrosConsumed").is_number_integer() ||
                wild::simtime::seconds(ack.at("inputMicrosConsumed"))!=ack.at("inputSecondsConsumed") ||
                ack.at("inputMicrosConsumed")>wild::simtime::ticks(input.at("seconds")))
                throw std::runtime_error("Mismatched integer receipt");
        }
        for (const auto &cue:reply.at("cues"))
            if (cue=="build_repair") ++repairCues;
        return reply;
    }
    Json start(const Json &snapshot) {
        events.clear();
        engine.reset();
        engine=std::make_unique<NativeSession>("engine",".");
        return send({{"action","start"},{"snapshot",snapshot.dump()}});
    }
    Json save() { return Json::parse(send({{"action","save"}}).at("save").get<std::string>()); }
};

// This enclosure is diagonal to the metre grid. A route to its interior
// must use the opening between the posts, also on a fresh spatial owner.
extern "C" int spatial_world_route_cached(float,float,float,float);
extern "C" int spatial_select_nav_profile_index(int);
extern "C" int lazy_portal_count();
extern "C" float spatial_fluid_level(float,float);
extern "C" int spatial_walkable(int,int);
extern "C" int spatial_crop_placement_valid(float,float);
extern "C" int spatial_local_clear(float,float,float,float);
extern "C" int spatial_generate_biome(uint32_t,int,int,int);
extern "C" int spatial_add_chunk(int,int);
extern "C" int spatial_build_nav(float,int);
static void swimmerRoutes() {
    for(int biome:{0,2,3,4,5,6,7,8}) {
        if(spatial_generate_biome(7123,biome,0,0)<0)throw std::runtime_error("River terrain");
        for(int z=-1;z<=1;++z) for(int x=-1;x<=1;++x)
            if((x || z) && spatial_add_chunk(x,z)<0)throw std::runtime_error("River neighbors");
        const bool lava=biome==3;
        for(int profile:{1,0}) {
            if(!spatial_build_nav(profile?.28f:.46f,profile))throw std::runtime_error("Missing travel profile");
            int water=0,passed=0;
            for(int z=-100;z<=100;z+=2)for(int x=-100;x<=100;x+=2) {
                if(!(spatial_fluid_level(float(x),float(z))>0))continue;
                ++water;
                if(spatial_crop_placement_valid(float(x),float(z))==1)
                    throw std::runtime_error("Water treated as farmland");
                if(lava && spatial_walkable(x,z))throw std::runtime_error("Lava is walkable");
                if(spatial_walkable(x,z) && spatial_local_clear(float(x),float(z),x+.5f,float(z))==1)
                    ++passed;
            }
            std::cerr<<"Swimmer "<<biome<<" profile "<<profile<<" "<<passed<<"/"<<water<<"\n";
            if(!water || (lava ? passed!=0 : passed==0))throw std::runtime_error("Water traversal");
        }
    }
}
static void diagonalGate() {
    FarmReplay run;
    const auto site=Json::parse(worldSites[0][0]);
    run.start(site);
    run.send({{"action","recommended"}});
    run.send({{"action","plant"},{"crop",0},{"x",83},{"z",5}});
    run.send({{"action","hire"},{"crew",{0,0,1,1}}});
    const auto initial=run.save();
    for (bool reverse:{false,true}) {
        run.start(initial);
        WallProbe p{1,1,0,{{16.72764f,-57.98494f},{14.64168f,-58.091f},{12.97998f,-57.63138f},
            {11.1415f,-55.79291f},{10.8233f,-54.55547f},{10.08084f,-52.89377f},{11.63647f,-50.34818f},
            {14.18206f,-49.49966f},{17.64688f,-51.83311f},{19.27323f,-54.87367f},{16.72764f,-57.98494f}}};
        if (reverse) std::reverse(p.path.begin(),p.path.end());
        if (run.engine->previewWall(p)) throw std::runtime_error("Diagonal stroke rejected");
        const auto start=p.path.front();
        Json bends=Json::array();
        for (size_t i=1;i+1<p.path.size();++i) bends.push_back(p.path[i]);
        const auto built=run.send({{"action","wall"},{"material",0},{"startX",start[0]},{"startZ",start[1]},
                                   {"bends",bends},{"x",start[0]},{"z",start[1]}});
        if (built.at("note")!="") throw std::runtime_error("No diagonal gate");
        const auto saved=run.save();
        for (bool restore:{false,true}) {
            if (restore) run.start(saved);
            if (!spatial_select_nav_profile_index(1) || lazy_portal_count()!=1 ||
                spatial_world_route_cached(60,0,14,-54)<=0 || spatial_world_route_cached(14,-54,60,0)<=0)
                throw std::runtime_error("Lost two-way crossing at diagonal gate");
        }
    }
}

static void enclosureAtFacade() {
    FarmReplay run;
    run.engine=std::make_unique<NativeSession>("engine",".");
    run.send({{"action","start"},{"snapshot",worldSites[0][2]}});
    run.send({{"action","recommended"}});
    const auto center=run.save().at("structures").front();
    const float x=center.at("x"),z=center.at("z");
    run.send({{"action","plant"},{"crop",0},{"x",x},{"z",z+5}});
    run.send({{"action","hire"},{"crew",{0,0,1,1}}});
    const auto before=run.save();
    WallProbe p{2,1,0,{{x-2.9f,z-.4f},{x-5.65f,z+.35f},{x-6.3f,z+1.15f},{x-7,z+4.6f},
        {x-6.45f,z+7},{x-4.5f,z+8.5f},{x+.4f,z+9.3f},{x+5.4f,z+8},{x+6.3f,z+7.3f},
        {x+6.25f,z+2},{x+5.65f,z+1.3f},{x+5.6f,z+.61f},{x+6.15f,z-1},{x+2.9f,z-1.2f}}};
    auto tight=p;
    tight.path[11]={x+6.35f,z+.85f};
    tight.path[12]={x+6.9f,z-.4f};
    tight.path[13]={x+2.9f,z-.6f};
    if (run.engine->previewWall(tight)!=WallProbe::delivery)
        throw std::runtime_error("Missing delivery clearance hint");
    // Extending beyond the obstructed bend must not clear its warning.
    auto bend=p;
    bend.path[11]={x+5.1f,z+.61f};
    bend.path[12]={x+5.65f,z-1};
    const auto tip=bend.path.back();
    bend.path.pop_back();
    if (run.engine->previewWall(bend)!=WallProbe::delivery)
        throw std::runtime_error("Missing delivery hint on bend");
    bend.path.push_back(tip);
    if (run.engine->previewWall(bend)!=WallProbe::delivery)
        throw std::runtime_error("Delivery warning lost after bend");
    if (run.engine->previewWall(p)) throw std::runtime_error("Wall ends buried in facade");
    Json bends=Json::array();
    for (size_t i=1;i+1<p.path.size();++i) bends.push_back(p.path[i]);
    auto receipt=run.send({{"action","wall"},{"material",0},{"startX",p.path.front()[0]},
        {"startZ",p.path.front()[1]},{"bends",bends},{"x",p.path.back()[0]},{"z",p.path.back()[1]}});
    const auto saved=run.save();
    const auto &parts=saved.at("structures");
    if (receipt.at("note")!="" || parts.size()<p.path.size() ||
        saved.at("plants")!=before.at("plants") ||
        std::count_if(parts.begin(),parts.end(),[](const auto &s){return s.value("gate",false);})!=1)
        throw std::runtime_error("Invalid wall around Swahili center");
    run.start(saved);
    if (run.save().at("structures")!=parts) throw std::runtime_error("Facade changed on reload");
    p.path={{x-6,z},{x+6,z}};
    if (run.engine->previewWall(p)!=1) throw std::runtime_error("Wall crossed whole center");
}

static void enclosureOnCenter() {
    FarmReplay run;
    run.engine=std::make_unique<NativeSession>("engine",".");
    run.send({{"action","start"},{"snapshot",worldSites[0][3]}});
    run.send({{"action","recommended"}});
    const auto prior=run.save();
    const auto &center=prior.at("structures").front();
    const double x=center.at("x"),z=center.at("z");
    const auto order=Json{{"action","wall"},{"material",0},{"startX",x-3.45},{"startZ",z},
        {"bends",Json::array({{x-4.5,z+1},{x-5.5,z+4.5},{x-4.5,z+7.5},{x+4.5,z+7.5},
                               {x+5.5,z+4.5},{x+5.5,z+1}})},{"x",x+3.35},{"z",z+.2}};
    WallProbe p{1,1,0,{{float(x-3.45),float(z)}}};
    for (const auto &b:order.at("bends")) p.path.push_back({b[0].get<float>(),b[1].get<float>()});
    p.path.push_back({float(x+3.35),float(z+.2)});
    if (run.engine->previewWall(p)) throw std::runtime_error("Center enclosure preview");
    const auto receipt=run.send(order);
    auto saved=run.save();
    const auto &pieces=saved.at("structures");
    if (receipt.at("note")!="" || receipt.at("money")!=540 || pieces.size()!=17 ||
        std::count_if(pieces.begin(),pieces.end(),[](const auto &s){return s.value("gate",false);})!=1)
        throw std::runtime_error("Gate on subdivided center enclosure");
    run.start(saved);
    if (run.save().at("structures")!=pieces) throw std::runtime_error("Restored gate changed");
}

// First crop on a real site: replay preview requests, then try buying
// a stroke with a blocked middle. Never leave paid fragments on its ends.
static void wallPreviewControl() {
    FarmReplay run;
    run.engine=std::make_unique<NativeSession>("engine",".");
    const Json options{{"enabled",true},{"language","es"},{"seen",Json::array()}};
    run.send({{"action","start"},{"snapshot",worldSites[0][0]},{"tutorial",options}});
    run.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    run.send({{"action","recommended"}});
    const auto at=run.send({{"action","tutorialGuide"},{"toolKind","plant"}}).at("guide").at("target").at("position");
    const float x=at[0],z=at[2];
    run.send({{"action","plant"},{"crop",0},{"x",x},{"z",z}});
    run.send({{"action","hire"},{"crew",{1,0,0,0}}});
    const auto before=run.save();
    WallProbe probe{1,1,0,{{x-3,z},{x-1,z},{x+1,z},{x+3,z}}};
    if (run.engine->previewWall(probe)!=2) throw std::runtime_error("Missed blocked wall middle");
    probe.path.resize(2);
    if (run.engine->previewWall(probe)!=0) throw std::runtime_error("Rewound path stayed blocked");
    for (bool bent:{false,true}) {
        Json order={{"action","wall"},{"material",0},{"startX",x-3},{"startZ",z},{"x",x+3},{"z",z}};
        if (bent) order["bends"]=Json::array({{x-1,z},{x+1,z}});
        const auto result=run.send(order);
        if (result.at("note")!="rejected" || result.at("wallIssue")[0]!=int(WallIssue::crop))
            throw std::runtime_error("Partial wall or missing crop warning");
    }
    const auto costly=run.send({{"action","wall"},{"material",4},{"startX",x-40},{"startZ",z},{"x",x},{"z",z}});
    const auto &why=costly.at("wallIssue");
    if (why[0]!=int(WallIssue::funds) || why[1]<=why[2] ||
        why[2]!=costly.at("money").get<int>()-workforce::model::wageFloor)
        throw std::runtime_error("Wrong wall budget warning");
    const auto after=run.save();
    for (const auto *key:{"ledger","structures","nextId","sequence","suppressed","workers","tasks","rng","time"})
        if (before.at(key)!=after.at(key)) throw std::runtime_error("Wall preview or refusal mutated state");
    const auto &center=before.at("structures").front();
    const auto hull=wild::terrain::centerFootprint(center,before.at("villages").front(),before);
    for (size_t i=0;i<hull.size();++i) {
        const auto a=hull[i],b=hull[(i+1)%hull.size()];
        const double mx=(a[0]+b[0])*.5,mz=(a[1]+b[1])*.5;
        const double dx=mx-center.at("x").get<double>(),dz=mz-center.at("z").get<double>();
        const double len=std::hypot(dx,dz);
        if (len<.5) continue;
        const float ax=float(mx+dx*3/len),az=float(mz+dz*3/len),bx=float(mx-dx*.25/len),bz=float(mz-dz*.25/len);
        probe.path={{ax,az},{bx,bz}};
        if (run.engine->previewWall(probe)) continue;
        probe.path.push_back({float(mx-dx),float(mz-dz)});
        if (run.engine->previewWall(probe)!=1) throw std::runtime_error("Embedded tip retained at bend");
        const auto receipt=run.send({{"action","wall"},{"material",0},{"startX",ax},{"startZ",az},{"x",bx},{"z",bz}});
        if (receipt.at("note")!="rejected") return;
    }
    throw std::runtime_error("No permitted wall tip against center");
}

// The original nine can now use the river. Keep a second, more crowded
// formation to exercise the ordered split and resume on the same banks.
static void narrowRaid(bool fullBudget, bool crowd=false) {
    Json game=Json::parse(worldSites[4][2]);
    test::prepareCollapse(game,true,false);
    game.at("structures").front()["hp"]=600;
    game["rng"]=2122406293u;
    Json group=Json::array(),roster=Json::array();
    // With no crops to absorb hits, the full budget destroys the center.
    // Also test a lighter attack so the ninth animal gets a turn.
    const int hits[]={3,4,4,2,3,4,2,3,3};
    for (int budget:hits) {
        group.push_back(group.empty()?"hyena":"warthog");
        roster.push_back({{"species",group.back()},{"hits",fullBudget?budget:1+budget%2}});
    }
    if(crowd) {
        while(group.size()<14){
            group.push_back("warthog");
            roster.push_back({{"species","warthog"},{"hits",1}});
        }
        for(auto &a:roster)a["hits"]=1;
    }
    auto &plan=game.at("nightPlan");
    plan["group"]=group;
    plan["actors"]=roster;
    plan["waves"]=Json::array({roster});
    FarmReplay run;
    run.start(game);
    size_t admissions=0,count=0,admitted=0;
    for (int step=0;step<900;++step) {
        const auto frame=run.send({{"action","advance"},{"seconds",.15},{"requestId",step+1}});
        if (!frame.at("raid").get<bool>()) {
            if (!admissions) continue;
            if (admissions!=(fullBudget?1u:count) || frame.at("center")==fullBudget ||
                spatial_body_count() || nav_intent_route_reservation_count())
                throw std::runtime_error("Incomplete narrow raid");
            std::cout<<"Narrow raid: "<<roster.size()<<", restored "<<admissions<<" wave(s)"<<std::endl;
            return;
        }
        const auto state=run.save();
        const auto &raid=state.at("raid");
        const auto index=raid.at("waveIndex").get<size_t>();
        if (index<admissions) continue;
        const auto &waves=raid.at("waves"), &animals=raid.at("animals");
        count=waves.size();
        std::cerr<<"Swimmer formation "<<roster.size()<<" waves "<<count<<" admitted "<<animals.size()<<"\n";
        if (index!=admissions || (crowd ? count!=2 || waves[0].size()!=12 || waves[1].size()!=2 : count!=1) ||
            animals.size()!=admitted+waves.at(index).size() || state.at("nightPlan").at("waves")!=plan.at("waves"))
            throw std::runtime_error("Unexpected narrow raid split");
        Json flat=Json::array();
        for(const auto &wave:waves)for(const auto &a:wave)flat.push_back(a);
        if (flat!=roster) throw std::runtime_error("Changed strike order or budget");
        std::set<std::string> ids;
        for (size_t i=0;i<animals.size();++i) {
            const auto &a=animals[i];
            if (!ids.insert(a.at("id").get<std::string>()).second || a.at("species")!=group[i] ||
                (i>=admitted && a.at("hitsRemaining")!=roster[i].at("hits")))
                throw std::runtime_error("Repeated or changed narrow raid actor");
        }
        admitted=animals.size();
        run.start(state);
        if (run.save().at("raid")!=raid) throw std::runtime_error("Changed narrow raid on resume");
        ++admissions;
    }
    throw std::runtime_error("Narrow raid stalled");
}

static void testFirstSowing(const Json &saved) {
    FarmReplay run;
    const Json options{{"enabled",true},{"language","es"},{"seen",Json::array({"basic.complete"})}};
    auto open=[&](const Json &scene) {
        run.engine.reset();
        run.engine=std::make_unique<NativeSession>("engine",".");
        return run.send({{"action","start"},{"snapshot",scene.dump()},{"tutorial",options}});
    };
    int id=0;
    auto tick=[&]() {return run.send({{"action","advance"},{"requestId",++id},{"seconds",.25}});};
    auto wait=[&](bool hiring) {
        auto before=run.save();
        for (int n=0;n<3;++n) {
            auto v=tick();
            if (v.at("waitingForCenter")!=false || v.at("waitingForFirstHire")!=true ||
                v.at("holdFastForward")!=true || v.at("hiring")!=hiring ||
                v.at("time")!=before.at("time") || v.at("elapsed")!=before.at("elapsed") ||
                v.at("advanceAck").at("inputMicrosConsumed")!=0)
                throw std::runtime_error("Time spent before first hire");
        }
        auto after=run.save();
        for (auto k:{"day","plants","workers","ledger","rng","dayPlan","nightPlan"})
            if (before.at(k)!=after.at(k)) throw std::runtime_error(std::string("Modified ")+k);
    };
    auto fresh=Json::parse(worldSites[4][2]);
    const auto intro=open(fresh);
    if (intro.value("raidModels",0u)!=(1u<<wild::actors::actorIndex("warthog")) ||
        run.save().at("rng")!=fresh.at("rng"))
        throw std::runtime_error("Day one model forecast changed the campaign");
    run.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    run.send({{"action","recommended"}});
    wait(false);
    if (run.send({{"action","openInitialHiring"}}).at("note")!="rejected")
        throw std::runtime_error("Hiring before planting");
    auto at=run.send({{"action","tutorialGuide"},{"toolKind","plant"}}).at("guide").at("target").at("position");
    auto sown=run.send({{"action","plant"},{"crop",0},{"x",at[0]},{"z",at[2]},{"keepPlanting",true}});
    if (sown.at("note")!="" || sown.at("placed").at("plants").size()!=1) throw std::runtime_error("Plant refused");
    wait(false);
    open(run.save());
    wait(false);
    const auto pitch=run.send({{"action","openInitialHiring"}});
    if (pitch.at("hiring")!=false || pitch.at("tutorial").at("presentation").at("id")!="basic.hiring")
        throw std::runtime_error("Hiring covered the guardian");
    wait(false);
    run.send({{"action","tutorialDismiss"},{"messageId","basic.hiring"},{"automatic",true}});
    wait(true);
    open(run.save());
    wait(true);
    run.send({{"action","hire"},{"crew",{1,0,0,0}}});
    const auto t=tick();
    if (t.at("waitingForFirstHire")!=false || t.at("time")!=.25 ||
        t.at("advanceAck").at("inputMicrosConsumed")!=250000) throw std::runtime_error("First paid tick");
    open(saved);
    wait(false);
    open(fresh);
    run.send({{"action","tutorialSkip"}});
    run.send({{"action","recommended"}});
    wait(false);
    run.start(fresh);
    run.send({{"action","recommended"}});
    wait(false);
    std::cout<<"Guided sowing, two restores, first pay, prior save, skip and unguided PASS\n";
}

static void waitingCenterControl(const Json &ruins) {
    FarmReplay run;
    int seq=0;
    auto frozen=[&](const Json &v) {
        if (v.at("waitingForCenter")!=true || v.at("holdFastForward")!=true || v.at("center")!=false)
            throw std::runtime_error("Missing center clock gate");
        for (int i=0;i<5;++i) {
            const auto r=run.send({{"action","advance"},{"seconds",.25},{"requestId",++seq}});
            const auto &ack=r.at("advanceAck");
            if (ack.at("inputMicrosConsumed")!=0 || ack.contains("inputStopReason") ||
                !r.at("waitingForCenter").get<bool>() || r.at("time")!=v.at("time") ||
                r.at("elapsed")!=v.at("elapsed") || r.at("money")!=v.at("money"))
                throw std::runtime_error("Clock moved without center");
        }
    };
    auto resume=[&](const Json &v) {
        const auto built=run.send({{"action","recommended"}});
        if (built.at("waitingForCenter")!=false || built.at("center")!=true ||
            built.at("time")!=v.at("time") || built.at("money").get<int>()!=v.at("money").get<int>()-800)
            throw std::runtime_error("Center not placed while stopped");
        const auto tick=run.send({{"action","advance"},{"seconds",.25},{"requestId",++seq}});
        if (tick.at("advanceAck").at("inputMicrosConsumed")!=250000 ||
            std::abs(tick.at("time").get<double>()-v.at("time").get<double>()-.25)>.000001)
            throw std::runtime_error("Clock did not restart normally");
    };
    const auto fresh=run.start(Json::parse(worldSites[0][0]));
    frozen(fresh);
    const auto denied=run.send({{"action","center"},{"x",999999},{"z",999999}});
    if (denied.at("note").empty()) throw std::runtime_error("Invalid placement accepted");
    frozen(denied);
    resume(fresh);
    std::cout<<"First center stops until legal placement\n";
    if (ruins.at("day")!=94 || !ruins.at("raid").is_null()) throw std::runtime_error("Expected C2 day 94");
    const auto later=run.start(ruins);
    frozen(later);
    const auto copy=run.save();
    if (copy.at("ledger")!=ruins.at("ledger") || copy.at("dayPlan")!=ruins.at("dayPlan") ||
        copy.at("rng")!=ruins.at("rng") || copy.at("hiringPaidDay")!=94)
        throw std::runtime_error("Unplaced center spent state");
    const auto loaded=run.start(copy);
    frozen(loaded);
    resume(loaded);
    std::cout<<"Restored center day 94 released once, 1736 to 936\n";
    // Reproduce a solvable pre-change checkpoint at dawn, before payroll.
    auto dawn=ruins;
    dawn["time"]=0.;
    dawn["elapsed"]=55800.;
    dawn["hiringPaidDay"]=nullptr;
    dawn["workers"]=Json::array();
    dawn["tasks"]=Json::array();
    dawn["dayPlan"]=nullptr;
    dawn["pauses"]=Json::array({"hiring"});
    const Json hire{{"action","hire"},{"crew",{0,0,2,0}}};
    const auto held=run.start(dawn);
    if (held.at("hiring")!=false || held.at("defense").at("canCenter")!=true ||
        run.send(hire).at("note")!="rejected")
        throw std::runtime_error("Hiring before replacement center");
    frozen(held);
    const auto unpaid=run.save();
    if (unpaid.at("ledger")!=dawn.at("ledger") || !unpaid.at("workers").empty())
        throw std::runtime_error("Rejected payroll spent funds");
    frozen(run.start(unpaid));
    const auto placed=run.send({{"action","recommended"}});
    if (placed.at("hiring")!=true || placed.at("waitingForCenter")!=false ||
        placed.at("money")!=936 || placed.at("time")!=0.)
        throw std::runtime_error("Missing payroll after reconstruction");
    auto paid=run.send(hire);
    if (paid.at("money")!=876 || paid.at("hiring")!=false || paid.at("waitingForCenter")!=false ||
        run.send(hire).at("money")!=876)
        throw std::runtime_error("Payroll after replacement must be charged once");
    std::cout<<"Center before unpaid hiring, single charge and no debt\n";
}

// Keep the normal balance and raid calendar. The five material controls
// use extra funds, but the playable exports must be earned in the session.
static void exportGate(const std::filesystem::path &dir) {
    std::ifstream input(dir/"approach.json",std::ios::binary);
    FarmReplay run;
    const auto layout=test::encloseCrop(run,Json::parse(input),0);
    const auto start=run.start(layout);
    exportSave(dir,"gate-farm",layout);
    bool watered=false;
    int sales=0;
    for (int i=1;i<=2400;++i) {
        const auto view=run.send({{"action","advance"},{"seconds",.25},{"requestId",i}});
        for (const auto &cue:view.at("cues")) if (cue=="eco_crop_sold") ++sales;
        if (!watered && i%4==0 && view.at("time")<100)
            watered=run.save().at("plants").front().at("water").front().at("status")=="manual";
        if (view.at("raid")!=true || view.at("time")<300.) continue;
        if (!watered || sales!=1 || view.at("money")<=start.at("money"))
            throw std::runtime_error("Enclosed crop did not yield exactly once");
        const auto saved=run.save();
        const auto again=run.start(saved);
        if (again.at("raid")!=true || again.at("placed")!=view.at("placed") ||
            again.at("actors")!=view.at("actors") || !again.at("cues").empty())
            throw std::runtime_error("Changed perimeter during reload");
        exportSave(dir,"night-gate",saved);
        std::cout<<"Enclosed crop watered, one sale, balance "<<start.at("money")<<" -> "<<again.at("money")
                 <<", reopened at "<<again.at("time")<<std::endl;
        return;
    }
    throw std::runtime_error("No night encounter after building");
}

// This farm's first four metres run due east. At (64,0) the clear
// diagonal starts, so each axis gets 1/sqrt(2) of the remaining stride.
static bool onFirstFarmLeg(const Json &worker,double x,double z,double distance) {
    const double diagonal=std::max(0.,distance-4.)/std::sqrt(2.);
    return std::abs(worker.at("x").get<double>()-(x+std::min(distance,4.)+diagonal))<=1.e-4 &&
           std::abs(worker.at("z").get<double>()-(z+diagonal))<=1.e-4;
}

static void commute(const Json &scene) {
    // Same playable snapshot as urgentWork. A new hire can own the first
    // task immediately at the gate. Check real reservations and animation.
    FarmReplay replay;
    auto advance=[&](double dt){return replay.send({{"action","advance"},{"seconds",dt}});};
    auto worker=[](const Json &game)->const Json &{return game.at("workers").front();};
    auto checkRun=[&](const Json &view,const Json &slot,double budget,double expected) {
        const auto &w=worker(slot),&a=view.at("actors").front();
        const auto &profile=workforce::model::library(w.at("profile").get<std::string>());
        const auto duration=profile.clips[workforce::model::run].duration;
        if (w.at("running")!=true || w.at("runRemaining")!=budget || a[2]!="run" ||
            std::abs(w.at("runPhase").get<double>()-expected)>1e-5 ||
            std::abs(a[6].get<double>()-std::fmod(expected,duration))>1e-5)
            throw std::runtime_error("Commute phase, stride or budget");
    };
    replay.start(scene);
    replay.send({{"action","hire"},{"crew",{0,0,1,0}}});
    auto hired=replay.save();
    hired["dayPlan"]=nullptr;
    const auto &start=worker(hired);
    const double x=start.at("x"),z=start.at("z"),budget=start.at("runRemaining");
    if (start.contains("toWorkCenter") || start.at("status")!="arriving")
        throw std::runtime_error("Unexpected admission state");
    replay.start(hired);
    for (int i=1;i<=2;++i) {
        const auto view=advance(1.),slot=replay.save();
        const auto &w=worker(slot);
        checkRun(view,slot,budget,i);
        if (w.at("status")!="walking" || w.at("toWorkCenter")!=true ||
            !onFirstFarmLeg(w,x,z,2.4*i) ||
            w.at("walkPhase")!=0 || w.at("carryPhase")!=0)
            throw std::runtime_error("Missed gate-to-field run");
        if (i==1) replay.start(slot);
    }
    bool working=false;
    for (int i=0;i<500;++i) {
        const auto view=advance(.1);
        if (view.at("actors").front()[2]!="plant") continue;
        const auto slot=replay.save();
        const auto &w=worker(slot);
        const double seconds=workforce::model::job("initial").seconds/
            workforce::model::library(w.at("profile").get<std::string>()).speed;
        if (w.at("status")!="acting" || w.contains("toWorkCenter") || w.at("running")!=false ||
            w.at("runRemaining")!=budget || std::abs(w.at("actionRemaining").get<double>()-seconds)>1e-6)
            throw std::runtime_error("First job changed by commute");
        // Let this same shift work until its natural closing time.
        advance(workforce::model::terms.ends[0]-slot.at("time").get<double>());
        working=true;
        break;
    }
    if (!working) throw std::runtime_error("No first job after commute");
    bool returned=false;
    for (int i=0;i<160;++i) {
        const auto view=advance(.25);
        if (view.at("actors").empty()) break;
        const auto slot=replay.save();
        const auto &w=worker(slot);
        if (w.at("status")!="returning" || w.at("running")!=true) continue;
        const double phase=w.at("runPhase"),left=w.at("runRemaining");
        checkRun(view,slot,left,phase);
        replay.start(slot);
        const auto next=advance(.25);
        checkRun(next,replay.save(),left,phase+.25);
        returned=true;
        break;
    }
    if (!returned) throw std::runtime_error("Missing return run");
    advance(35.);
    if (worker(replay.save()).at("status")!="home" || nav_intent_route_reservation_count())
        throw std::runtime_error("Commute did not release its lease");
    // With no work the worker still travels to the gathering area.
    auto quiet=hired;
    quiet["tasks"]=Json::array();
    quiet["plants"]=Json::array();
    quiet["workers"].front()["runRemaining"]=0.;
    replay.start(quiet);
    const auto gathering=advance(.5);
    const auto slot=replay.save();
    checkRun(gathering,slot,0.,.5);
    if (worker(slot).at("status")!="arriving") throw std::runtime_error("Wrong gathering route");
    hired["workers"].front()["recovering"]=true;
    replay.start(hired);
    if (advance(1.).at("actors").front()[2]!="walk" || worker(replay.save()).at("runPhase")!=0)
        throw std::runtime_error("Forced a recovering worker to run");
    std::cout<<"Commute: direct job, shift, home, reload, gathering and recovery passed\n";
}

static void urgentWork(const Json &scene) {
    // Start the field-work control already on duty. Two jobs is the threshold, not
    // above it. A third job should hurry the worker, even after a save.
    FarmReplay run;
    enum Case { threshold, overload, recovering, exhausted, shortRun };
    for (Case mode:{threshold,overload,recovering,exhausted,shortRun}) {
        const int count=mode==threshold?2:3;
        run.start(scene);
        auto hire=run.send({{"action","hire"},{"crew",{0,0,1,0}}});
        if (hire.at("hiring")==true) throw std::runtime_error("Urgency hire");
        for (int i=1;i<count;++i)
            if (run.send({{"action","plant"},{"crop",0},{"x",i==1?85.:80.},{"z",6.}}).at("note")!="")
                throw std::runtime_error("Urgency planting");
        auto slot=run.save();
        if (slot.at("tasks").size()!=size_t(count)) throw std::runtime_error("Urgency tasks");
        {
            auto &w=slot.at("workers").front();
            w["status"]="idle";
            if (mode==recovering) w["recovering"]=true;
            if (mode==exhausted) w["runRemaining"]=0.;
            if (mode==shortRun) w["runRemaining"]=.6;
            run.start(slot);
        }
        const auto start=slot.at("workers").front();
        const double budget=start.at("runRemaining");
        const bool rush=mode==overload;
        const double stride=rush?2.4:1.08;
        const double x0=start.at("x"),z0=start.at("z");
        for (int i=0;i<2;++i) {
            if (i && (mode==threshold || rush)) {
                run.send({{"action","advance"},{"seconds",.1}});
                if (!onFirstFarmLeg(run.save().at("workers").front(),x0,z0,1.1*stride))
                    throw std::runtime_error("First step turned back after restore");
                run.send({{"action","advance"},{"seconds",.9}});
            } else run.send({{"action","advance"},{"seconds",1.}});
            slot=run.save();
            const auto &w=slot.at("workers").front();
            const double spent=budget-w.at("runRemaining").get<double>();
            const double distance=std::hypot(w.at("x").get<double>()-start.at("x").get<double>(),
                                             w.at("z").get<double>()-start.at("z").get<double>());
            if (w.at("running")!=rush || distance<=0 || (rush?(spent<=0 || distance>spent+1e-4):std::abs(spent-(mode==shortRun?.6:0.))>1.e-6))
                throw std::runtime_error("Wrong shift speed or budget");
            // Check progress along the first two clear segments:
            // a step backwards also consumes the worker's running budget.
            if ((mode==threshold || rush) &&
                (!onFirstFarmLeg(w,x0,z0,(i+1)*stride) ||
                 (rush && std::abs(spent-(i+1)*stride)>1.e-4)))
                throw std::runtime_error("Lost ground on the first farm route");
            if (i==0) run.start(slot);
        }
    }
    // A worker attached to a different center must not dilute a busy shift.
    auto funded=scene;
    wild::campaign::workforce::post(funded.at("ledger"),"test-profit",2000);
    run.start(funded);
    run.send({{"action","hire"},{"crew",{0,0,1,0}}});
    for (double x:{85.,80.}) {
        if (run.send({{"action","plant"},{"crop",0},{"x",x},{"z",6.}}).at("note")!="")
            throw std::runtime_error("Urgency second farm planting");
    }
    if (run.send({{"action","center"},{"x",83.},{"z",12.}}).at("note")!="")
        throw std::runtime_error("Urgency second farm");
    const auto far=run.save().at("structures").back().at("id");
    if (run.send({{"action","extra"},{"targetId",far},{"crew",{0,0,1,0}}}).at("note")!="")
        throw std::runtime_error("Urgency extra");
    auto hired=run.save();
    const auto &workers=hired.at("workers");
    if (workers.size()!=2 || workers.front().at("centerId")==far || workers.back().at("centerId")!=far)
        throw std::runtime_error("Urgency owners");
    for (const auto &t:hired.at("tasks")) if (t.at("centerId")==far)
        throw std::runtime_error("Urgency plot reallocated");
    hired.at("workers").front()["status"]="idle";
    run.start(hired);
    run.send({{"action","advance"},{"seconds",2.}});
    const auto check=run.save();
    const auto &crew=check.at("workers");
    if (crew.front().at("runRemaining")>=workers.front().at("runRemaining") ||
        crew.back().at("runRemaining")!=workers.back().at("runRemaining"))
        throw std::runtime_error("Urgency leaked between farms");
    std::cout<<"Workload: two tasks walk, three run across reopen\n";
}

static void shiftBoundary(Json game) {
    game["pauses"]=Json::array();
    game["initialPreparation"]=false;
    game["hiringPaidDay"]=game.at("day");
    FarmReplay run;
    // The last arrival cannot reach the first field before shift end.
    // The next roster must receive exactly one order for the same crop.
    for (bool reopen:{false,true}) {
        auto late=game;
        late["time"]=late["elapsed"]=249.875;
        late["dayPlan"]=nullptr;
        late["nightPlan"]={{"at",320.},{"done",true}};
        const auto oldId=late.at("tasks").front().at("id");
        const auto crop=late.at("tasks").front().at("targetId");
        run.start(late);
        if (run.send({{"action","extra"},{"crew",{0,0,1,0}}}).at("note")!="")
            throw std::runtime_error("Late arrival rejected");
        run.send({{"action","advance"},{"seconds",.125}});
        run.send({{"action","advance"},{"seconds",350.}});
        auto fresh=run.save();
        if (fresh.at("day")!=2 || fresh.at("tasks").size()!=1 || fresh.at("tasks").front().at("id")==oldId)
            throw std::runtime_error("Field order was not rebuilt at dawn");
        if (reopen) run.start(fresh);
        if (run.send({{"action","hire"},{"crew",{0,0,1,0}}}).at("note")!="")
            throw std::runtime_error("Second shift rejected");
        run.send({{"action","advance"},{"seconds",.25}});
        const auto roster=run.save();
        if (roster.at("tasks").size()!=1 || roster.at("tasks").front().at("id")==oldId ||
            roster.at("tasks").front().at("targetId")!=crop ||
            roster.at("workers").front().at("taskId")!=roster.at("tasks").front().at("id") ||
            roster.at("tasks").front().at("workerId")!=roster.at("workers").front().at("id"))
            throw std::runtime_error("Stale field reservation at dawn");
        std::cout<<"Field order reassigned at dawn reopened="<<reopen<<std::endl;
    }
}

static void fieldPace() {
    Json game={{"day",1},{"workers",Json::array()},
        {"tutorial",{{"step","done"},{"basicSkipped",false},{"reading",nullptr}}}};
    Json reply={{"raid",false},{"actors",Json::array()},
        {"hiring",false},{"pauses",Json::array()},{"result",nullptr}};
    wild::FieldSpeed policy;
    int speed = 1;
    auto expect = [&](int expected, bool suspended=false) {
        publishFieldPace(reply,game,true);
        policy.observe(reply);
        speed = policy.resolve(speed,suspended);
        if (speed != expected) throw std::runtime_error("Wrong field speed "+reply.dump());
    };
    expect(1); // No positive clock decision without campaign preparation state.
    game["initialPreparation"]=true;
    expect(1);
    game["initialPreparation"]=false;
    game["tutorial"]["step"]="observe";
    expect(1);
    game["tutorial"]["step"]="done";
    expect(1,true);
    expect(5);
    reply["microevent"]={{"id","micro:1"}};
    expect(1);
    reply.erase("microevent");
    expect(5);
    game["workers"]=Json::array({Json{{"status","home"}},Json{{"status","gone"}},
                                Json{{"status","waiting"},{"centerId",nullptr}}});
    expect(5);
    policy.selectManual();
    speed=1;
    expect(1);
    expect(1,true);
    expect(1);
    auto &worker=game.at("workers").back();
    worker["centerId"]="center-1";
    for (const char *state : {"waiting","arriving","idle","resting","working","returning"}) {
        worker["status"]=state;
        expect(1);
        worker["status"]="home";
        expect(5);
    }
    reply["raid"]=true;
    expect(1);
    reply["actors"]=Json::array({Json{{"species","warthog"},{"status","waiting"},{"magicStunUntil",420.8}}});
    expect(1);
    reply["actors"].front()["status"]="retreating";
    expect(1);
    reply["actors"]=Json::array();
    expect(1);
    reply["raid"]=false;
    expect(5);
    for (const char *reason : {"tutorial-action","campaign-cinematic","hiring"}) {
        reply["pauses"]=Json::array({reason});
        expect(1);
        reply["pauses"]=Json::array();
        expect(5);
    }
    reply["result"]="victory";
    expect(1);
}

static void restoredEncounter(Json scene, const std::string &species="warthog") {
    fieldPace();
    scene.update(Json{{"time",420.0312499},{"elapsed",420.0312499},{"initialPreparation",false},
        {"hiringPaidDay",1},{"dayPlan",nullptr},{"pauses",Json::array()},
        {"nightPlan",{{"done",false},{"at",420.03125},{"group",Json::array({species})},
                      {"actors",Json::array({Json{{"species",species},{"hits",1}}})}}}});
    FarmReplay replay;
    const auto restored=replay.start(scene);
    if (restored.at("elapsed")!=420.03125) throw std::runtime_error("Missed migration to entry tick");
    if (!wild::FieldSpeed::allowed(restored)) throw std::runtime_error("Restored peaceful interval not recognized");
    wild::FieldSpeed policy;
    policy.observe(restored);
    if (policy.resolve(1,false)!=5) throw std::runtime_error("Missed empty night");
    for (int i=0;i<=2;++i) {
        const auto v=replay.send({{"action","advance"},{"requestId",i+1},{"seconds",.032},{"micros",32000}});
        const auto &ack=v.at("advanceAck");
        policy.observe(v);
        if (policy.resolve(5,false)!=1) throw std::runtime_error("Raid did not cancel acceleration");
        if (ack.at("inputMicrosConsumed")!=(i?32000:0) ||
            ack.value("inputStopReason","")!=(i?"":"raid-entry") ||
            v.at("raid")!=true || v.at("actors").size()!=1 || wild::FieldSpeed::allowed(v) ||
            v.at("elapsed")!=wild::simtime::seconds(420031250+32000*i))
            throw std::runtime_error("Restored raid consumed a packet twice or stopped at entry");
    }
    const auto saved=replay.save();
    const auto active=replay.start(saved);
    wild::FieldSpeed fresh;
    fresh.observe(active);
    if (active.at("raid")!=true || active.at("actors").size()!=1 ||
        active.at("actors").front().at("species")!=species || fresh.resolve(5,false)!=1)
        throw std::runtime_error("Restored raid allowed fast forward");
    std::cout<<"Restored raid: 420031250 + 32000 + 32000 us, one "<<species<<", 5x -> 1x -> reload 1x\n";
}

// Use the same hiring fixture as --urgency. Accept walking or running, but
// never infer field occupancy from a clip, speed, task or reservation.
static void restoredCommute(const Json &scene) {
    FarmReplay replay;
    auto active=[](const Json &view) {
        wild::FieldSpeed policy;
        policy.observe(view);
        if (view.at("idleField")!=false || view.at("raid")!=false || policy.resolve(5,false)!=1)
            throw std::runtime_error("Worker in transit did not stop automatic 5x");
    };
    auto advance=[&](double dt) { return replay.send({{"action","advance"},{"seconds",dt}}); };
    if (wild::FieldSpeed::allowed(replay.start(scene))) throw std::runtime_error("Accelerated setup");
    active(replay.send({{"action","hire"},{"crew",{0,0,1,0}}}));
    auto admitted=replay.save();
    admitted["dayPlan"]=nullptr;
    active(replay.start(admitted));
    active(advance(1.));
    const auto outbound=replay.save();
    const auto &worker=outbound.at("workers").front();
    if (worker.at("status")!="walking" && worker.at("status")!="arriving")
        throw std::runtime_error("Expected an outbound worker");
    active(replay.start(outbound));
    active(advance(workforce::model::terms.ends[0]-outbound.at("time").get<double>()));
    bool restored=false;
    for (int i=0;i<320;++i) {
        const auto view=advance(.25);
        const auto saved=replay.save();
        const auto &status=saved.at("workers").front().at("status");
        if (status=="home") {
            if (!restored || !wild::FieldSpeed::allowed(view) || !wild::FieldSpeed::allowed(replay.start(saved)))
                throw std::runtime_error("Did not resume automatic speed at home");
            std::cout<<"Restored commute: arrival, outbound, return 1x; home 5x; toWorkCenter="
                     <<worker.value("toWorkCenter",false)<<"\n";
            return;
        }
        active(view);
        if (!restored && status=="returning") {
            active(replay.start(saved));
            restored=true;
        }
    }
    throw std::runtime_error("Worker did not reach home");
}

// Start from a real hiring checkpoint. Only the roster and attack time are
// fixed here. The authority owns all positions, contacts and attack deadlines.
static void guardianAttack(Json scene,const std::string &species,int casts,int boundary) {
    FarmReplay replay;
    scene["pauses"]=Json::array();
    scene["time"]=scene["elapsed"]=322.875;
    const auto incoming=Json::array({Json{{"species",species},{"hits",4}}});
    scene["nightPlan"]={{"at",323.},{"introductory",true},{"group",Json::array({species})},{"done",false},{"actors",incoming}};
    const auto initial=replay.start(scene);
    auto hp=[](const Json &v) {return v.at("placed").at("structures").front().at("hp").get<double>();};
    const auto full=hp(initial);
    int request=0;
    auto step=[&](double dt) {
        const auto v=replay.send({{"action","advance"},{"requestId",++request},{"seconds",dt}});
        if (!(v.at("advanceAck").at("inputSecondsConsumed")>0)) throw std::runtime_error("Stalled guardian raid");
        return v;
    };
    auto view=step(.25);
    const auto &beasts=view.at("defense").at("beasts");
    if (beasts.size()!=1 || !beasts.front()[4].get<bool>()) throw std::runtime_error("Missing cast target");
    const auto id=beasts.front()[0];
    Json cast={{"action","attack"},{"targetId",id}};
    const auto &building=scene.at("structures").front();
    const auto hull=wild::terrain::centerFootprint(building,scene.at("villages").front(),scene);
    auto target=[&](const Json &v)->const Json &{
        for (const auto &row:v.at("actors")) if (row.at("id")==id) return row;
        throw std::runtime_error("Guardian lost target");
    };
    // Exercise the motion and scene readers with the actual response. The
    // target receives its cue immediately, the ground flash only at contact.
    std::vector<WorldEffect> effects;
    auto project=[&](const Json &v,bool contact) {
        wild::motion::CampaignAnimal animal{};
        wild::motion::LiveHit hit{};
        if (wild::motion::readCampaignAnimal(target(v),animal)!=wild::motion::AnimalRead::ready ||
            !wild::motion::readLiveHit(target(v),animal.state.id,hit) || !hit.knockdown)
            throw std::runtime_error("Invalid guardian impact for motion");
        const double now=v.at("elapsed");
        const wild::render::ScenePublication scene{v,v.at("placed"),&v.at("defense").at("effects"),
            now,{true,false,false,true,1},{0,0,false}};
        std::vector<WorldActor> actors;
        if (!scene.present(nullptr,{},actors,effects,[](float,float){return 3.f;}) ||
            actors.empty() || actors.front().clip!="Spell_Attack" || !actors.front().castActing ||
            effects.empty() || effects.back().kind!="cast-attack" ||
            effects.back().toX!=float(hit.hit.point[0]) || effects.back().toY!=float(hit.hit.point[1]) ||
            effects.back().toZ!=float(hit.hit.point[2]) || (now>=hit.hit.at)!=contact)
            throw std::runtime_error("Guardian beam missed the published impact");
        const auto flashes=std::count_if(effects.begin(),effects.end(),[&](const auto &effect) {
            return effect.kind=="attack" && effect.x==float(hit.hit.point[0]) &&
                   effect.z==float(hit.hit.point[2]) && effect.y==3.f && effect.age<1e-5f;
        });
        if (flashes!=int(contact)) throw std::runtime_error("Invalid guardian contact flash");
    };
    if (replay.send({{"action","attack"},{"targetId","animal-0"}}).at("note")!="rejected")
        throw std::runtime_error("Accepted unknown target");
    if (boundary) {
        for (int n=0;n<240 && target(view).at("status")!="attacking";++n) view=step(.125);
        const double left=target(view).at("attackRemaining");
        if (boundary==2) view=step(left);
        else if (left>.03) view=step(left-.02);
    }
    const auto before=hp(view);
    if ((before<full)!=(boundary==2)) throw std::runtime_error("Wrong pre-cast damage");
    for (int n=0;n<casts;++n) {
        const auto castHp=hp(view);
        const auto at=view.at("elapsed").get<double>();
        const auto x=target(view).at("x"),z=target(view).at("z");
        const double floor=spatial_surface_anywhere(x.get<float>(),z.get<float>());
        if (n || boundary)
            cast["attackView"]=Json::array({x,floor,z,1.73*n+.47*boundary,.68,18.,1280,720});
        view=replay.send(cast);
        if (view.at("note")!="" || view.at("gesture").at("kind")!="attack" ||
            view.at("defense").at("enabled")[3]!=false || view.at("cues").size()!=2)
            throw std::runtime_error("Missing guardian gesture or cues");
        const auto &hit=target(view).at("magicImpact");
        if (hit.at("health")!=28*(casts-1-n) || hit.at("at")!=at || hit.at("impactAt")!=wild::simtime::seconds(wild::simtime::ticks(at)+240000))
            throw std::runtime_error("Wrong guardian hit");
        const auto origin=hit.at("origin");
        const double ox=origin.at("x"),oy=origin.at("y"),oz=origin.at("z");
        const double dx=x.get<double>()-ox,dy=hit.at("point").at("y").get<double>()-oy,dz=z.get<double>()-oz;
        const double len=std::hypot(dx,dy,dz);
        const auto &dir=hit.at("direction");
        if (!(len>0) || origin!=view.at("gesture").at("origin") ||
            wild::spatial::clearance(hull,{ox,oz})<1.2 ||
            wild::spatial::diskAvailable(float(ox),float(oz),1.2)!=1 ||
            std::abs(oy-spatial_surface_anywhere(float(ox),float(oz))-1.7)>1e-5 ||
            std::abs(dir.at("x").get<double>()-dx/len)>1e-8 ||
            std::abs(dir.at("y").get<double>()-dy/len)>1e-8 ||
            std::abs(dir.at("z").get<double>()-dz/len)>1e-8)
            throw std::runtime_error("Unsafe or inconsistent guardian origin: "+origin.dump());
        project(view,false);
        if (replay.send(cast).at("note")!="rejected") throw std::runtime_error("Duplicate cast");
        view=step(.239999);
        if (!view.at("defense").at("effects").empty()) throw std::runtime_error("Early impact");
        view=step(.000001);
        project(view,true);
        if (view.at("gesture").at("origin")!=origin)
            throw std::runtime_error("Cast moved before contact");
        if (target(view).at("x")!=x || target(view).at("z")!=z || hp(view)!=castHp ||
            view.at("defense").at("effects").empty()) throw std::runtime_error("Impact moved before contact");
        const auto until=wild::simtime::after(at,6.79);
        const auto health=target(view).at("magicImpact").at("health");
        auto locked=[&] {
            const auto &a=target(view);
            if (a.at("magicStunUntil")!=until || a.at("magicImpact").at("health")!=health ||
                view.at("defense").at("beasts").front()[4]!=false ||
                view.at("defense").at("enabled")[3]!=false || hp(view)!=castHp)
                throw std::runtime_error("Guardian lost recovery ownership");
            const auto rejected=replay.send(cast);
            if (rejected.at("note")!="rejected" || target(rejected).at("magicImpact")!=a.at("magicImpact"))
                throw std::runtime_error("Second hit before standing");
        };
        locked();
        if (!n && !boundary && species=="hyena") {
            const auto current=replay.save();
            auto legacy=current;
            legacy.at("raid").at("animals").front()["magicStunUntil"]=wild::simtime::after(at,.7);
            const auto old=replay.start(legacy);
            wild::motion::LiveHit read{};
            wild::motion::CampaignAnimal animal{};
            if (wild::motion::readCampaignAnimal(target(old),animal)!=wild::motion::AnimalRead::ready ||
                !wild::motion::readLiveHit(target(old),animal.state.id,read) || read.knockdown ||
                !old.at("impactOwners").at("rows").empty() || !old.at("palettes").empty() ||
                replay.save().at("saveVersion")!=current.at("saveVersion"))
                throw std::runtime_error("Old brief stun became a new fall");
            view=replay.start(current);
            locked();
        }
        // The authority receives simulation time. Exercise 1x and 5x packets
        // beyond the 1.74 s gesture, during the fall and during the rise.
        const auto packet=n%2 ? .125 : .025;
        auto reach=[&](double age) {
            const auto end=wild::simtime::ticks(at)+240000+wild::simtime::ticks(age);
            while (wild::simtime::ticks(view.at("elapsed"))<end)
                view=step(wild::simtime::seconds(std::min(wild::simtime::ticks(packet),
                                                          end-wild::simtime::ticks(view.at("elapsed")))));
        };
        reach(2.);
        locked();
        reach(4.5);
        locked();
        if (!n && !boundary) {
            const auto save=replay.save();
            view=replay.start(save);
            locked();
            if (view.at("elapsed")!=wild::simtime::after(at,4.74))
                throw std::runtime_error("Reload restarted guardian recovery");
        }
        reach(6.549999);
        locked();
        view=step(.000001);
        const auto &remaining=view.at("defense").at("beasts");
        const bool available=n+1<casts;
        if (view.at("elapsed")!=until || (available && remaining.empty()) ||
            (!remaining.empty() && (target(view).contains("magicStunUntil") || remaining.front()[4]!=available)) ||
            view.at("defense").at("enabled")[3]!=available)
            throw std::runtime_error("Incorrect standing or final retreat boundary");
    }
    const auto retired=hp(view);
    for (int i=0;i<240 && view.at("raid")==true;++i) view=step(.125);
    if (view.at("raid")==true || hp(view)!=retired || (species=="hyena" && retired!=before) || spatial_body_count())
        throw std::runtime_error("Ghost strike or unreleased animal");
    std::cout<<"Guardian "<<species<<" boundary="<<boundary<<" casts="<<casts<<" center "<<full<<" -> "<<retired<<"\n";
}

// A second beast brings down the center before the first can recover.
// Neither its old swing nor the revoked approach may resume on the ruins.
static void guardianRuin(Json scene) {
    FarmReplay replay;
    scene["pauses"]=Json::array();
    scene["time"]=scene["elapsed"]=322.875;
    scene.at("structures").front()["hp"]=127;
    scene["nightPlan"]={{"at",323.},{"group",Json::array({"warthog","hyena"})},{"done",false}};
    replay.start(scene);
    bool stunned=false,ruined=false;
    for (int i=0;i<500;++i) {
        auto view=replay.send({{"action","advance"},{"requestId",i+1},{"seconds",.1}});
        const auto &actors=view.at("actors");
        const auto &center=view.at("placed").at("structures").front();
        if (center.at("status")=="ruined") ruined=true;
        if (view.at("raid")==false && stunned && ruined) {
            if (view.at("waitingForCenter")!=false) throw std::runtime_error("Early freeze after night raid");
            if (spatial_body_count()) throw std::runtime_error("Live body after interrupted collapse");
            std::cout<<"Guardian released both animals after center loss during stun\n";
            return;
        }
        if (stunned || actors.size()!=2) continue;
        for (size_t j=0;j<2;++j) {
            const auto &a=actors[j];
            if (a.at("status")!="attacking" || a.at("attackRemaining")>.2) continue;
            const auto cmd=replay.send({{"action","attack"},{"targetId",actors[1-j].at("id")}});
            if (cmd.at("note")!="") throw std::runtime_error("Cannot interrupt second beast");
            stunned=true;
            break;
        }
    }
    throw std::runtime_error("Incomplete interrupted collapse");
}

static void guardianAttacks(const Json &scene) {
    for (int boundary:{0,1,2}) guardianAttack(scene,"hyena",2,boundary);
    guardianAttack(scene,"warthog",3,0);
    guardianAttack(scene,"lion",4,0);
    guardianAttack(scene,"buffalo",5,0);
    guardianAttack(scene,"rhino",6,0);
    guardianRuin(scene);
}

static void farmPowers(Json scene,const Json &order) {
    FarmReplay replay;
    for (int i=0;i<4;++i) {
        Json foreign=scene;
        const Json amount={{"n","12"},{"d","13"}};
        if (i==0) foreign["agriculturalPower"]={{"version",1},{"days",{{"1",Json::object()}}}};
        if (i==1) foreign.at("plants").front()["growthPowerCommitted"]=amount;
        if (i==2) foreign.at("spells").push_back({{"kind","growth"},{"targetPlantId","plant-1"},
            {"power",{{"amount",amount},{"day",1}}}});
        if (i==3) foreign.at("crates").push_back({{"multiplyPower",{{"amount",amount},{"day",1}}}});
        try { replay.start(foreign); }
        catch (const std::invalid_argument &e) {
            if (std::string_view(e.what())=="Incompatible agricultural power checkpoint") continue;
            throw;
        }
        throw std::runtime_error("Imported foreign farm ledger");
    }
    const auto id=scene.at("plants").front().at("id");
    const Json growth{{"action","growth"},{"targetId",id}}, multiply{{"action","multiply"},{"targetId",id}};
    replay.start(scene);
    if (replay.send(growth).at("note")!="rejected") throw std::runtime_error("Power during hiring");
    const auto funds=replay.send(order).at("money").get<int>();
    scene=replay.save();
    if (replay.send({{"action","bless"},{"targetId",id}}).at("note")!="rejected")
        throw std::runtime_error("Awakening without charge");
    const auto incomplete=replay.send({{"action","wall"},{"targetId",id},{"x",0},{"z",0},{"startX",0},{"startZ",2}});
    if (incomplete.at("note")!="rejected" || incomplete.at("money")!=funds)
        throw std::runtime_error("Wall order without material changed live session");
    if (replay.send({{"action","shield"},{"x",0},{"z",0}}).at("note")!="rejected")
        throw std::runtime_error("Early shield");
    if (replay.send({{"action","attack"},{"targetId",id}}).at("note")!="rejected")
        throw std::runtime_error("Attack with no raid");
    const auto still=replay.save();
    for (auto field:{"ledger","commandIds","plants","tasks","structures","spells"})
        if (still.at(field)!=scene.at(field)) throw std::runtime_error("Unavailable command changed campaign");
    scene["dayPlan"]={{"at",250},{"done",true}};
    replay.start(scene);
    int tick=0;
    auto advance=[&](){return replay.send({{"action","advance"},{"seconds",.25},{"requestId",++tick}});};
    auto amount=[](const Json &f){return f.at("placed").at("plants").front().at("growth").get<double>();};
    double initial=0;
    while (initial==0 && tick<400) initial=amount(advance());
    auto checkGesture=[](const Json &reply,const std::string &kind,const char *clip) {
        WorldActor actor;
        WorldEffect beam;
        auto ground=[](float,float){return 1.f;};
        if (reply.at("note")!="" ||
            reply.at("hudFeedback").at("spell")!=kind ||
            !readGuardianSummon(reply.at("gesture"),reply.at("elapsed"),ground,true,actor,beam) ||
            actor.id!="summoned-guardian" || actor.clip!=clip || actor.time!=0 ||
            beam.kind!="cast-"+kind || !std::isfinite(beam.toY))
            throw std::runtime_error("Missing native guardian cast: "+kind);
    };
    const auto activated=replay.send(growth);
    checkGesture(activated,"growth","Spell_Grow");
    const auto rejected=replay.send(multiply);
    if (rejected.contains("hudFeedback")) throw std::runtime_error("Rejected spell notified");
    if (initial<=0 || rejected.at("note")!="rejected" || rejected.at("gesture")!=activated.at("gesture"))
        throw std::runtime_error("Growth or overlap");
    Json frame;
    for (int i=0;i<120;++i) {
        frame=advance();
        if (i==3) {
            if (frame.at("gesture").is_null() || replay.start(replay.save()).at("gesture")!=frame.at("gesture"))
                throw std::runtime_error("Lost active guardian cast on restore");
        }
        if (i==59) replay.start(replay.save());
        if (i>=8 && !frame.at("gesture").is_null()) throw std::runtime_error("Historical cast replayed");
    }
    const double extra=amount(frame)-initial-30.;
    if (std::abs(extra-180.*15./195.)>1e-8 || !frame.at("defense").at("effects").empty())
        throw std::runtime_error("Growth changed after checkpoint");
    checkGesture(replay.send(multiply),"multiply","Spell_Multiply");
    for (int i=0;i<60;++i) {
        frame=advance();
        if (frame.at("gesture").is_null()!=(i>=8)) throw std::runtime_error("Incorrect guardian duration");
    }
    if (!frame.at("defense").at("effects").empty()) throw std::runtime_error("Multiplier did not expire");
    const auto pending=replay.save();
    const auto repeat=replay.send(multiply);
    if (repeat.at("note")!="" || repeat.at("spentPower")!="multiply")
        throw std::runtime_error("Missing repeat cast feedback");
    const auto repeated=replay.save();
    if (repeated.at("nativePowers")!=pending.at("nativePowers") ||
        repeated.at("plants")!=pending.at("plants") ||
        repeated.at("spells").front().at("power").at("benefited")!=false)
        throw std::runtime_error("Renewed multiplier on same harvest");
    replay.start(repeated);
    bool carried=false;
    for (;tick<1100;) {
        frame=advance();
        if (!carried && frame.at("placed").at("plants").empty()) {
            auto cargo=replay.save();
            if (cargo.at("crates").size()!=1 || cargo.at("crates").front().at("multiplyPower").is_null() ||
                frame.at("money")!=funds) throw std::runtime_error("Lost credit at pickup");
            replay.start(cargo);
            carried=true;
        }
        if (frame.at("money")==funds) continue;
        const auto state=replay.save();
        const auto &crate=state.at("crates").front();
        const auto &value=crate.at("value");
        const auto n=std::stoi(value.at("n").get<std::string>()),d=std::stoi(value.at("d").get<std::string>());
        if (!carried || crate.at("multiplyIncome").at("n")!="10" || !crate.at("multiplyPowerSettled").get<bool>() ||
            frame.at("money")!=funds+(n+d-1)/d+10 || state.at("nativePowers").at("1").at("multiply").at("paid")!=10)
            throw std::runtime_error("Wrong multiplier settlement");
        replay.start(state);
        if (advance().at("money")!=frame.at("money")) throw std::runtime_error("Repaid multiplier");
        std::cout<<"Mijo growth +"<<extra<<" s, multiplier +10 on delivery at "<<frame.at("time")<<" s\n";
        return;
    }
    throw std::runtime_error("Missing empowered delivery");
}

static void repairAlarm(Json scene,const Json &order) {
    FarmReplay replay;
    replay.start(scene);
    const auto funds=replay.send(order).at("money");
    scene=replay.save();
    scene["structures"].front()["hp"]=569;
    const auto id=scene.at("structures").front().at("id");
    const Json repair{{"action","repair"},{"targetId",id}};
    auto begin=[&](double at) {
        scene["dayPlan"]={{"at",at},{"done",false},{"group",Json::array({"warthog"})}};
        replay.start(scene);
        replay.send(repair);
        return replay.save().at("tasks").back().at("id").get<std::string>();
    };
    auto step=[&](int i) {return replay.send({{"action","advance"},{"seconds",.25},{"requestId",i}});};
    auto phase=[](const Json &state,const std::string &job) -> std::string {
        for (const auto &w:state.at("workers")) if (w.at("taskId")==job) return w.at("status");
        return {};
    };
    const auto reference=begin(200);
    std::map<std::string,int> stages;
    for (int i=1;i<=180 && stages.size()<2;++i) {
        step(i);
        const auto status=phase(replay.save(),reference);
        if (!status.empty()) stages.emplace(status,i);
    }
    for (const std::string stage:{"walking","acting","restored"}) {
        const auto status=stage=="restored"?"acting":stage;
        const int alarm=stages.at(status)+1;
        const auto job=begin(.25*alarm);
        for (int i=1;i<alarm;++i) step(i);
        const auto before=replay.save();
        if (phase(before,job)!=status) throw std::runtime_error("Missed repair before alarm");
        if (stage=="restored") replay.start(before);
        bool attacked=false;
        double ended=0;
        for (int i=alarm;i<610;++i) {
            const auto view=step(i);
            if (i==alarm && (view.at("raid")!=true || std::abs(view.at("elapsed").get<double>()-.25*alarm)>1e-8))
                throw std::runtime_error("Repair postponed alarm: "+stage);
            if (view.at("money")!=funds) throw std::runtime_error("Charged interrupted repair: "+stage);
            if (view.at("raid")==true) attacked=true;
            else if (attacked) {
                if (!ended) ended=view.at("elapsed");
                if (view.at("elapsed").get<double>()>ended+30.) break;
            }
        }
        const auto state=replay.save();
        if (!ended || replay.repairCues || state.at("structures").front().at("hp")>=569 ||
            state.at("ledger").at("entries").contains("repair:"+job) ||
            std::any_of(state.at("tasks").begin(),state.at("tasks").end(),
                [](const auto &t){return t.at("kind")=="repair";}) ||
            std::any_of(replay.events.begin(),replay.events.end(),
                [](const auto &e){return e.at("type")=="RepairApplied";}))
            throw std::runtime_error("Raid retained a repair: "+stage);
        if (replay.send(repair).at("note")!="") throw std::runtime_error("Fresh order refused after alarm");
        std::cout<<"Cancelled repair "<<stage<<" at "<<alarm*.25<<" s, no debit, next order accepted\n";
    }
}

static void repairCenter(Json scene,const Json &order) {
    FarmReplay replay;
    const Json repair{{"action","repair"},{"targetId",scene.at("structures").front().at("id")}};
    replay.start(scene);
    replay.send(order);
    if (replay.send(repair).at("note")!="No necesita reparación") throw std::runtime_error("Undamaged center accepted");
    scene=replay.save();
    scene["structures"].front()["hp"]=569;
    scene["dayPlan"]={{"at",250},{"done",true}};
    // Cost 800 * 31 / 600 settles to 42, plus 30 protected for tomorrow.
    scene["ledger"]["balance"]["n"]="71";
    replay.start(scene);
    if (replay.send(repair).at("note")!="hiring-reserve" || replay.save().at("tasks")!=scene.at("tasks"))
        throw std::runtime_error("Repair spent hiring reserve");
    scene["ledger"]["balance"]["n"]="72";
    auto offered=[&](const Json &reply) {
        const auto &targets=reply.at("defense").at("repairs");
        return std::any_of(targets.begin(),targets.end(),[&](const auto &row) {
            return row.at(0)==repair.at("targetId");
        });
    };
    if (!offered(replay.start(scene))) throw std::runtime_error("Missing damaged center target");
    if (replay.send(repair).at("note")!="" || replay.send(repair).at("note")!="")
        throw std::runtime_error("Repair request count");
    auto pending=replay.save();
    if (std::count_if(pending.at("tasks").begin(),pending.at("tasks").end(),
                      [](const auto &t){return t.at("kind")=="repair";})!=1 ||
        std::count_if(replay.events.begin(),replay.events.end(),
                      [](const auto &e){return e.at("type")=="RepairRequested";})!=2)
        throw std::runtime_error("Two orders must share one repair");
    const auto task=pending.at("tasks").back().at("id");
    const auto payment="repair:"+task.get<std::string>();
    bool walking=false,working=false;
    for (int tick=1;tick<=480;++tick) {
        const auto frame=replay.send({{"action","advance"},{"seconds",.25},{"requestId",tick}});
        const auto state=replay.save();
        if (state.at("ledger").at("entries").contains(payment)) {
            if (!walking || !working || frame.at("money")!=30 || state.at("structures").front().at("hp")!=600 ||
                state.at("ledger").at("entries").at(payment).at("n")!="-42" ||
                state.at("awakenings").at("current").at("repairs")!=42)
                throw std::runtime_error("Bad repair settlement");
            if (replay.repairCues!=1 || offered(frame)) throw std::runtime_error("Missing completion feedback");
            if (offered(replay.start(state)) || replay.repairCues!=1)
                throw std::runtime_error("Repair replayed on restore");
            if (replay.send(repair).at("note")!="No necesita reparación" || replay.save().at("ledger")!=state.at("ledger"))
                throw std::runtime_error("Repeated repair charge");
            std::cout<<"Repair: walk, dig, restored payment once at "<<frame.at("time")<<" s\n";
            return;
        }
        if (replay.repairCues || offered(frame)) throw std::runtime_error("Premature repair feedback");
        if (frame.at("money")!=72 || state.at("structures").front().at("hp")!=569)
            throw std::runtime_error("Repair charged before completion");
        for (const auto &w:state.at("workers")) if (w.at("taskId")==task) {
            if (w.at("status")=="walking" && !walking) {
                walking=true;
                replay.start(state);
                const auto current=replay.save();
                if (current.at("tasks")!=state.at("tasks")) throw std::runtime_error("Lost service owner on load");
            } else if (w.at("status")=="acting" && !working) {
                working=true;
                auto dig=[&](const Json &reply) {
                    for (const auto &row:reply.at("actors"))
                        if (row.at(0)==w.at("id") && row.at(2)=="Dig") return row;
                    throw std::runtime_error("Repairer not using the tool");
                };
                const auto before=dig(frame);
                auto spent=state;
                spent["ledger"]["balance"]["n"]="71";
                replay.start(spent);
                for (int step=1;step<=30;++step)
                    replay.send({{"action","advance"},{"seconds",.25},{"requestId",step}});
                const auto refused=replay.save();
                if (refused.at("ledger")!=spent.at("ledger") || refused.at("structures").front().at("hp")!=569 ||
                    std::any_of(refused.at("tasks").begin(),refused.at("tasks").end(),
                                [&](const auto &t){return t.at("id")==task;}))
                    throw std::runtime_error("Missed final repair budget check");
                if (replay.repairCues || before!=dig(replay.start(state)))
                    throw std::runtime_error("Cancelled repair sounded or tool pose changed on restore");
            }
        }
    }
    throw std::runtime_error("Repair never completed");
}

// Force only the planned alarm and, in the delivery case, a paused checkpoint.
// Use real work, cargo, attack, retreat and re-admission paths.
static void dayAlarm(const Json &scene,const Json &order,double alarm,bool afterSale=false,bool ruin=false) {
    std::unique_ptr<NativeSession> engine;
    Json events=Json::array();
    auto send=[&](Json input) {
        input["observeEvents"]=true;
        const auto bytes=engine->submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad refuge frame");
        auto reply=Json::parse(frame.json());
        if (reply.contains("observedEvents")) for (const auto &event:reply.at("observedEvents")) events.push_back(event);
        return reply;
    };
    auto start=[&](const Json &snapshot) {
        engine=std::make_unique<NativeSession>("engine",".");
        return send({{"action","start"},{"snapshot",snapshot.dump()}});
    };
    start(scene);
    auto hire=send(order);
    auto state=Json::parse(send({{"action","save"}}).at("save").get<std::string>());
    engine.reset();
    const bool carryingAlarm=alarm==test::duringDelivery;
    if (ruin) {
        state.at("structures").front()["hp"]=127;
        state["ledger"]["balance"]["n"]="1200";
    }
    if (carryingAlarm) {
        FarmReplay probe;
        alarm=test::deliveryAlarm(probe,state);
    }
    state["dayPlan"]={{"at",alarm},{"done",false},{"group",Json::array({"warthog"})}};
    start(state);
    auto saved=[&] { return Json::parse(send({{"action","save"}}).at("save").get<std::string>()); };
    auto balance=[](const Json &ledger) { return std::stoll(ledger.at("balance").at("n").get<std::string>()); };
    const auto &original=state.at("ledger");
    double at=0,birth=0,ended=0,gap=1000;
    int delivered=0;
    bool ran=false,moved=false,occupiedRuin=false;
    Json drop,initialBeast,carrier;
    std::map<std::string,double> fromGate;
    std::set<std::string> fled;
    double wrongWay=0,beastGap=1000;
    double radius=0;
    for (const auto &animal:raids::recipe::animals)
        if (std::string(animal.id)=="warthog") radius=animal.body;
    if (!radius) throw std::runtime_error("Missing test species");
    const auto &village=state.at("villages").front();
    const auto &gate=village.contains("entry") && !village.at("entry").is_null()?village.at("entry"):village;
    std::set<std::string> seen,returned;
    for (int tick=0;tick<1210;++tick) {
        const auto frame=send({{"action","advance"},{"seconds",.25},{"requestId",tick+1}});
        const double consumed=frame.at("advanceAck").at("inputSecondsConsumed");
        if (!(consumed>=0 && consumed<=.25) || std::abs(frame.at("elapsed").get<double>()-at-consumed)>1e-8 ||
            frame.at("workers")!=hire.at("workers")) throw std::runtime_error("Lost contract or time");
        at=frame.at("elapsed");
        const auto &actors=frame.at("actors");
        if (spatial_body_count()!=int(actors.size())) throw std::runtime_error("Invisible refuge body");
        for (const auto &cue:frame.at("cues")) if (cue=="eco_crop_sold") {
            ++delivered;
            if (!afterSale || delivered!=1) continue;
            // Keep the actual cargo, ledger and positions at the sale boundary.
            auto checkpoint=saved();
            alarm=checkpoint.at("time");
            checkpoint.at("dayPlan")["at"]=alarm;
            checkpoint.at("pauses").push_back("hiring");
            engine.reset();
            start(checkpoint);
            const auto reply=send({{"action","advance"},{"seconds",.25},{"requestId",10000}});
            if (reply.at("advanceAck").at("inputSecondsConsumed")!=0 || reply.at("elapsed")!=at ||
                !reply.at("cues").empty()) throw std::runtime_error("Paused sale advanced");
            const auto paused=saved();
            for (auto key:{"ledger","crates","workers","dayPlan"})
                if (paused.at(key)!=checkpoint.at(key)) throw std::runtime_error("Paused sale mutated");
            checkpoint.at("pauses").erase(checkpoint.at("pauses").end()-1);
            engine.reset();
            start(checkpoint);
        }
        if (carryingAlarm && std::abs(at+.25-alarm)<1e-8) {
            const auto prior=saved();
            for (const auto &w:prior.at("workers"))
                if (w.at("status")=="carrying") carrier=w;
        }
        if (frame.at("raid")==true) {
            if (carryingAlarm) {
                const auto &loose=frame.at("placed").at("crates");
                if (loose.size()!=1 || carrier.is_null() || loose[0].at("id")!=carrier.at("crateId"))
                    throw std::runtime_error("Missing loose crate at alarm");
                if (birth==0) {
                    drop=loose[0];
                    bool located=false;
                    for (const auto &actor:actors) if (actor.is_array() && actor[0]==carrier.at("id"))
                        located=actor[3]==drop.at("x") && actor[4]==drop.at("z");
                    if (!located) throw std::runtime_error("Dropped cargo displaced from carrier");
                } else if (drop!=loose[0]) throw std::runtime_error("Cargo moved during attack");
            }
            if (ruin && frame.at("placed").at("structures").front().at("status")!="intact") {
                if (!actors.empty() && actors.front().is_array()) occupiedRuin=true;
                if (actors.empty() || !actors.back().is_object()) continue;
            }
            if (actors.empty() || !actors.back().is_object() || ended) throw std::runtime_error("Lost raid membership");
            const auto &beast=actors.back();
            if (birth==0) {
                birth=at;
                if (std::abs(at-alarm)>1e-8 || actors.size()!=5) throw std::runtime_error("Workers postponed attack");
                initialBeast=beast;
            } else if (actors.size()>1 && (beast.at("x")!=initialBeast.at("x") || beast.at("z")!=initialBeast.at("z"))) moved=true;
            if (at>birth && !moved && at>birth+.5) throw std::runtime_error("Raid stalled behind workers at "+std::to_string(alarm));
            for (size_t i=0;i+1<actors.size();++i) {
                const auto &worker=actors[i];
                if (!worker.is_array() || (worker[2]!="run" && worker[2]!="idle"))
                    throw std::runtime_error("Worker still on duty: "+worker.dump());
                if (worker[2]=="run" && at>birth) ran=true;
                const double distance=std::hypot(worker[3].get<double>()-gate.at("x").get<double>(),
                                                 worker[4].get<double>()-gate.at("z").get<double>());
                auto [origin,entered]=fromGate.emplace(worker[0].get<std::string>(),distance);
                if (!entered && at-birth<=.5 && worker[2]=="run" && std::abs(distance-origin->second)>.01)
                    fled.insert(worker[0].get<std::string>());
                if (!entered && at-birth<=1.5) wrongWay=std::max(wrongWay,distance-origin->second);
                beastGap=std::min(beastGap,std::hypot(worker[3].get<double>()-beast.at("x").get<double>(),
                                             worker[4].get<double>()-beast.at("z").get<double>())-
                                  radius-workforce::model::workerRadius);
                for (size_t j=0;j<i;++j)
                    gap=std::min(gap,std::hypot(worker[3].get<double>()-actors[j][3].get<double>(),
                                               worker[4].get<double>()-actors[j][4].get<double>()));
            }
            if (!afterSale && delivered) throw std::runtime_error("Paid during evacuation");
            continue;
        }
        if (birth && !ended) {
            ended=at;
            if (ruin) {
                if (!occupiedRuin || frame.at("center")!=false || delivered || drop.is_null() ||
                    frame.at("placed").at("crates")!=Json::array({drop}))
                    throw std::runtime_error("Lost flight or cargo during collapse");
                const auto checkpoint=saved();
                engine.reset();
                const auto reloaded=start(checkpoint);
                if (reloaded.at("waitingForCenter")!=false || reloaded.at("placed").at("crates")!=Json::array({drop}))
                    throw std::runtime_error("Lost crate on reopen");
                for (int i=0;i<200 && spatial_body_count();++i)
                    send({{"action","advance"},{"seconds",.25}});
                if (spatial_body_count() || saved().at("ledger")!=original)
                    throw std::runtime_error("Crew did not reach shelter after collapse");
                std::cout << "Center fell during evacuation, original crate retained on reopen\n";
                return;
            }
        }
        for (size_t i=0;i<actors.size();++i) {
            const auto &a=actors[i];
            (ended?returned:seen).insert(a[0].get<std::string>());

            for (size_t j=0;j<i;++j) {
                const auto &b=actors[j];
                gap=std::min(gap,std::hypot(a[3].get<double>()-b[3].get<double>(),a[4].get<double>()-b[4].get<double>()));
            }
        }
        if (at>=260) break;
    }
    if (returned.size()!=4) {
        std::cerr << "Seen: " << Json(seen) << " returned: " << Json(returned) << " at " << at << "\n";
        const auto snapshot=Json::parse(send({{"action","save"}}).at("save").get<std::string>());
        for (const auto &w:snapshot.at("workers")) std::cerr << w.at("id") << " " << w.at("status") << " " << w.at("x") << " " << w.at("z") << " " << w.value("nativeRouteAdmission","") << "\n";
    }
    const auto final=saved();
    const auto &ledger=final.at("ledger");
    const auto &entries=ledger.at("entries");
    int paid=0;
    for (const auto &crate:final.at("crates")) {
        const auto key="deliver:"+crate.at("id").get<std::string>();
        if (crate.at("delivered")!=true || original.at("entries").contains(key)) continue;
        const auto &value=crate.at("value");
        const auto n=std::stoll(value.at("n").get<std::string>()),d=std::stoll(value.at("d").get<std::string>());
        if (n<=0 || d<=0 || !crate.at("carrierId").is_null()) throw std::runtime_error("Invalid delivered crate");
        const auto income=n/d+(n%d!=0);
        if (entries.at(key).at("n")!=std::to_string(income) || entries.at(key).at("d")!="1" ||
            balance(ledger)!=balance(original)+income) throw std::runtime_error("Incorrect shelter income");
        ++paid;
    }
    if (!drop.is_null()) {
        int count=0;
        for (const auto &event:events) if (event.at("type")=="CrateDropped") {
            if (std::abs(event.at("simulationTime").get<double>()-alarm)>1e-8 || event.at("targetId")!=drop.at("id") ||
                event.at("presentation").at("x")!=drop.at("x") || event.at("presentation").at("z")!=drop.at("z"))
                throw std::runtime_error("Stale crate event");
            ++count;
        }
        if (count!=1 || !entries.contains("deliver:"+drop.at("id").get<std::string>()))
            throw std::runtime_error("Original crate not recovered exactly once");
    }
    if (paid!=1 || entries.size()!=original.at("entries").size()+1) throw std::runtime_error("Unexpected sale count");
    if (!ran || !moved || (carryingAlarm && (wrongWay<.75 || fled.size()!=4)) || std::abs(birth-alarm)>1e-8 || birth>=300 || ended<=birth || seen!=returned || seen.size()!=4 || gap<.55999 || beastGap<-.00001 || delivered!=1)
        throw std::runtime_error("Incomplete refuge at "+std::to_string(alarm)+" entry="+std::to_string(birth)+
            " exit="+std::to_string(ended)+" roster="+std::to_string(returned.size())+" gap="+std::to_string(gap)+
            " fled="+std::to_string(fled.size())+" detour="+std::to_string(wrongWay)+" paid="+std::to_string(delivered));
    std::cout << "Day alert " << alarm << " entry=" << birth << " retired=" << ended << " gap=" << gap
              << " workers=" << returned.size() << " contactMargin=" << beastGap << " fled=" << fled.size() << " wrongWay=" << wrongWay << " delivered=" << delivered << '\n';
}

// Reuse a resolved center from the campaign reference. No preauthored
// positions, collider radii, paths or engine bodies are injected.
static void mixedWave(Json scene) {
    scene.at("pauses")=Json::array();
    const bool place=scene.at("structures").empty();
    scene.at("time")=scene.at("elapsed")=place?299.875:322.875;
    const auto group=Json::array({"warthog","hyena","buffalo","lion","rhino"});
    Json incoming=Json::array();
    for (const auto &species:group) incoming.push_back({{"species",species},{"hits",1}});
    scene.at("nightPlan")={{"at",323.},{"group",group},{"introductory",true},{"done",false},{"pressureVersion",1},
        {"pressureFacts",Json::object()},{"actors",incoming},{"waves",Json::array({incoming,Json::array({incoming.front()})})}};
    auto engine=std::make_unique<NativeSession>("engine",".");
    auto send=[&](const Json &input) {
        const auto bytes=engine->submit(input.dump());
        FrameReader frame;
        if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad formation frame");
        return Json::parse(frame.json());
    };
    send({{"action","start"},{"snapshot",scene.dump()}});
    if (place) {
        if (!send({{"action","recommended"}}).at("center").get<bool>()) throw std::runtime_error("Missing test center");
        // The same empty roster must wait by day and run at night.
        if (send({{"action","advance"},{"seconds",.25}}).at("time")!=299.875)
            throw std::runtime_error("Unpaid day advanced");
        auto night=Json::parse(send({{"action","save"}}).at("save").get<std::string>());
        night["time"]=night["elapsed"]=322.875;
        engine.reset();
        engine=std::make_unique<NativeSession>("engine",".");
        send({{"action","start"},{"snapshot",night.dump()}});
    }
    const auto view=send({{"action","advance"},{"requestId",1},{"seconds",.25}});
    const auto &actors=view.at("actors"), &beasts=view.at("defense").at("beasts");
    if (std::abs(view.at("advanceAck").at("inputSecondsConsumed").get<double>()-.125)>1e-9 || view.at("raid")!=true ||
        actors.size()!=group.size() || beasts.size()!=actors.size() || spatial_body_count()!=int(group.size()))
        throw std::runtime_error("Incomplete physical formation: "+scene.at("biome").get<std::string>()+" actors="+actors.dump()+" ack="+view.at("advanceAck").dump());
    double nearest=1e9;
    for (size_t i=0;i<group.size();++i) {
        const auto &a=actors[i],&body=beasts[i];
        if (a.at("species")!=group[i] || a.at("status")!="entering" ||
            a.at("id")!=body[0] || a.at("x")!=body[1] || a.at("z")!=body[2] || !(body[3]>0))
            throw std::runtime_error("Changed physical footprint");
        for (size_t j=0;j<i;++j) {
            const auto &b=beasts[j];
            const double distance=std::hypot(body[1].get<double>()-b[1].get<double>(),body[2].get<double>()-b[2].get<double>());
            nearest=std::min(nearest,distance-body[3].get<double>()-b[3].get<double>());
        }
    }
    if (nearest<1.) throw std::runtime_error("Overlapping entry");
    std::cout << "Arrival " << scene.at("biome") << " " << actors.size() << " animals, minimum gap=" << nearest << '\n';
    // A reduced hit budget isolates simultaneous approaches, strikes, exits
    // and a second group without making the center collapse in this fixture.
    Json previous=beasts;
    double gap=nearest,last=view.at("elapsed");
    std::set<std::string> seen,attacks,retreats;
    for (const auto &a:actors) seen.insert(a.at("id").get<std::string>());
    for (int step=0;step<320;++step) {
        const auto frame=send({{"action","advance"},{"requestId",step+2},{"seconds",.125}});
        const double at=frame.at("elapsed"),dt=frame.at("advanceAck").at("inputSecondsConsumed");
        const auto &moving=frame.at("actors"),&positions=frame.at("defense").at("beasts");
        if (!(dt>0 && dt<=.125) || std::abs(last+dt-at)>1e-8 || positions.size()!=moving.size() ||
            int(moving.size())!=spatial_body_count()) throw std::runtime_error("Wave clock or body mismatch");
        last=at;
        if (frame.at("raid")==false) {
            if (!moving.empty() || seen.size()!=6 || attacks.size()!=6 || retreats.size()!=6 || gap<-.00001 ||
                nav_intent_route_reservation_count()!=0 || frame.at("placed").at("structures")[0].at("hp")!=400)
                throw std::runtime_error("Incorrect wave resolution "+scene.at("biome").dump()+" gap="+std::to_string(gap));
            std::cout << "Departure " << scene.at("biome") << " at " << at << " attacks=" << attacks.size()
                      << " swept gap=" << gap << '\n';
            return;
        }
        auto prior=[&](const Json &body) -> const Json & {
            for (const auto &p:previous) if (body[0]==p[0]) return p;
            return body;
        };
        for (size_t i=0;i<moving.size();++i) {
            const auto &a=moving[i],&body=positions[i],&old=prior(body);
            if (a.at("id")!=body[0] || a.at("x")!=body[1] || a.at("z")!=body[2] ||
                std::hypot(body[1].get<double>()-old[1].get<double>(),body[2].get<double>()-old[2].get<double>())>dt*3.8+.00001)
                throw std::runtime_error("Invalid animal displacement");
            seen.insert(a.at("id").get<std::string>());
            if (a.at("status")=="attacking") attacks.insert(a.at("attackId").get<std::string>());
            if (a.at("status")=="retreating") retreats.insert(a.at("id").get<std::string>());
            for (size_t j=0;j<i;++j) {
                const auto &peer=positions[j],&from=prior(peer);
                const double x=old[1].get<double>()-from[1].get<double>(),z=old[2].get<double>()-from[2].get<double>();
                const double dx=body[1].get<double>()-peer[1].get<double>()-x,dz=body[2].get<double>()-peer[2].get<double>()-z;
                const double length=dx*dx+dz*dz,t=length?std::clamp(-(x*dx+z*dz)/length,0.,1.):0.;
                gap=std::min(gap,std::hypot(x+t*dx,z+t*dz)-body[3].get<double>()-peer[3].get<double>());
            }
        }
        previous=positions;
    }
    throw std::runtime_error("Unfinished second wave");
}
static void harvestGroup() {
    using namespace wild::campaign::workforce;
    const auto crop=[](const char *id,double x,bool mature=true) {
        return Json{{"id",id},{"species","mijo"},{"x",x},{"z",0},{"alive",true},
                    {"growth",mature?duration("mijo"):0},{"centerId","center-1"},{"harvestRequested",false}};
    };
    Json game={{"plants",Json::array({crop("plant-1",0),crop("plant-2",1.4,false),crop("plant-3",2.8),crop("plant-4",8)})},
        {"structures",Json::array({Json{{"id","center-1"},{"kind","center"},{"status","intact"},{"x",3},{"z",0}}})},
        {"tasks",Json::array()},{"nextId",50},{"sequence",80},{"commandIds",Json::array()},
        {"ledger",{{"entries",Json::object()}}},{"time",42.123456},{"elapsed",43.123456},{"pauses",Json::array()}};
    for (const std::string mode:{"raid","pause","unowned","orphan","blessed","immature","other-payment"}) {
        auto rejected=game;
        auto &root=rejected["plants"][0];
        if (mode=="raid") rejected["raid"]=Json::object();
        if (mode=="pause") rejected["pauses"].push_back("menu");
        if (mode=="unowned") root["centerId"]=nullptr;
        if (mode=="orphan") root["centerId"]="lost";
        if (mode=="blessed") root["blessing"]=Json::object();
        if (mode=="immature") root["growth"]=0;
        if (mode=="other-payment") rejected["ledger"]["entries"]["manual"]=1;
        const auto before=rejected;
        if (manualHarvest(rejected,"manual","plant-1")==ManualHarvestResult::accepted || rejected!=before)
            throw std::runtime_error("Changed harvest state on rejection: "+mode);
    }
    game["plants"][1]["blessing"]=Json::object();
    if (manualHarvest(game,"manual","plant-1")!=ManualHarvestResult::accepted ||
        game.at("tasks").size()!=2 || game.at("tasks")[0].at("targetId")!="plant-3" ||
        game.at("tasks")[1].at("targetId")!="plant-1")
        throw std::runtime_error("Contiguous harvest order");
    const auto before=game;
    if (manualHarvest(game,"manual","plant-1")!=ManualHarvestResult::duplicate || game!=before)
        throw std::runtime_error("Duplicate harvest");
}

static void checkAnimalStrikeFacts() {
    using wild::campaign::presentation::AnimalStrikes;
    auto river=[](float x,float){return x< -1.35f ? 3.28f : 0.f;};
    auto inlet=[](float x,float z){return x< -.9f && z>.3f ? 2.f : 0.f;};
    const auto bank=AnimalStrikes::dryRun(0,0,0,4,river);
    const auto side=AnimalStrikes::dryRun(0,0,0,4,inlet);
    if(bank>1.35f || bank<1 || side>.9f || side<.5f ||
       AnimalStrikes::dryRun(-2,0,0,4,river)!=0 || AnimalStrikes::dryRun(0,0,0,.7f,river)!=.7f ||
       AnimalStrikes::dryRun(0,0,0,-1,river)!=0)throw std::runtime_error("Charge crossed shore");
    for (const auto &art:wild::strike::definitions) {
        const auto id="attack-23";
        const Json target={{"kind","wall"},{"id","wall-1"},{"x",0.},{"z",0.},{"status","intact"}};
        const Json a={{"species",std::string(art.species)},{"x",4.},{"z",0.},{"heading",-1.5707963267948966},
                      {"attackId",id},{"targetId","wall-1"},{"status","attacking"},{"hitApplied",false},
                      {"hitsRemaining",2},{"attackDuration",2.},{"attackRemaining",1.}};
        Json game={{"elapsed",10.},{"raid",{{"animals",Json::array({a})}}},
                   {"structures",Json::array({target})},{"plants",Json::array()},{"spells",Json::array()}};
        auto sample=[&](AnimalStrikes &s,const Json &events=Json::array()){
            Json d=Json::object();
            s.publish(d,game,events);
            return d.value("animalStrikes",Json::array());
        };
        AnimalStrikes s,restored;
        const auto warning=sample(s);
        if (warning.size()!=1 || warning[0][5]!=art.contact*.5 || warning!=sample(restored) ||
            std::abs(warning[0][2].get<double>()-1.2)>1e-8)
            throw std::runtime_error("Missing or repeated warning on restore");
        if ((art.species=="warthog" || art.species=="rhino") &&
            (warning[0].size()!=8 || std::abs(warning[0][7].get<double>()-2.8)>1e-6))
            throw std::runtime_error("Charge extends behind attacker");
        game["raid"]=nullptr;
        if (!sample(s,Json::array({Json{{"type","AnimalLogicalMiss"}}})).empty())
            throw std::runtime_error("Phantom animal impact");
        const Json shield={{"x",0.},{"z",0.},{"radius",1.95}};
        const Json hit={{"type","AnimalLogicalHit"},{"species",std::string(art.species)},{"attackId",id},
            {"presentation",{{"version",1},{"elapsed",10.},{"animal",a},{"target",target},{"shield",shield}}}};
        const auto contact=sample(s,Json::array({hit,hit}));
        if (contact.size()!=1 || contact[0][5]!=art.contact || contact[0][6]!=true ||
            std::abs(contact[0][2].get<double>()-1.95)>1e-8 || sample(s)!=contact ||
            sample(s,Json::array({hit}))!=contact || !sample(restored).empty())
            throw std::runtime_error("Animal hit ownership or clock");
        game["elapsed"]=15.;
        if (!sample(s).empty() || !sample(s,Json::array({hit})).empty())
            throw std::runtime_error("Expired animal hit");
    }
}
int main(int argc,char **argv) try {
    if (argc==2 && std::string(argv[1])=="--narrow-raid") { narrowRaid(false); narrowRaid(true); narrowRaid(false,true); return 0; }
    checkAnimalStrikeFacts();
    test::farmContacts();
    test::fieldEffects();
    if (argc==3 && std::string(argv[1])=="--farm-saves") {
        const auto dir=std::filesystem::u8path(argv[2]);
        if (!std::filesystem::create_directory(dir)) throw std::runtime_error("Expected a new directory");
        firstWater(worldSites[0][0],{{"enabled",true},{"language","es"},{"seen",Json::array()}},"contact",dir);
        return 0;
    }
    if (argc==3 && std::string(argv[1])=="--first-sowing") {
        testFirstSowing(Json::parse(std::ifstream(argv[2])));
        return 0;
    }
    if (argc==3 && std::string(argv[1])=="--waiting-center") {
        waitingCenterControl(Json::parse(std::ifstream(argv[2])));
        return 0;
    }
    if (argc==2 && std::string(argv[1])=="--farm-contacts") return 0;
    if (argc==2 && std::string(argv[1])=="--guardian") {
        // Build the first hiring checkpoint without a V8 replay or user save.
        FarmReplay setup;
        setup.engine=std::make_unique<NativeSession>("engine",".");
        const Json options{{"enabled",true},{"language","es"},{"seen",Json::array()}};
        setup.send({{"action","start"},{"snapshot",worldSites[0][0]},{"tutorial",options}});
        setup.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
        setup.send({{"action","recommended"}});
        const auto at=setup.send({{"action","tutorialGuide"},{"toolKind","plant"}})
                           .at("guide").at("target").at("position");
        if (setup.send({{"action","plant"},{"crop",0},{"x",at[0]},{"z",at[2]}}).at("hiring")!=true)
            throw std::runtime_error("Missing guardian checkpoint");
        const auto saved=setup.save();
        setup.engine.reset();
        guardianAttacks(saved);
        return 0;
    }
    if (argc==2 && std::string(argv[1])=="--navigation") { test::navigationDraft(); return 0; }
    if (argc==1) { swimmerRoutes(); wallPreviewControl(); enclosureOnCenter(); enclosureAtFacade(); diagonalGate(); }
    harvestGroup();
    if (argc==2 && std::string(argv[1])=="--terrain-access") {
        test::expansionTerrain<FarmReplay>();
        return 0;
    }
    if (argc==3 && std::string(argv[1])=="--export-saves") {
        const auto dir=std::filesystem::u8path(argv[2]);
        if (!std::filesystem::create_directory(dir)) throw std::runtime_error("Expected a new directory");
        const std::string scene=worldSites[0][0];
        const Json options{{"enabled",true},{"language","es"},{"seen",Json::array()}};
        resumeWork(scene,options,dir);
        const auto charges=test::chargeAtDawn<FarmReplay>(firstNight(scene,options,dir));
        exportSave(dir,"awakening-ready",charges.first);
        exportSave(dir,"awakening-spent",charges.second);
        exportGate(dir);
        return 0;
    }
    if ((argc==3 || argc==4) && std::string(argv[2])=="--expansion") {
        std::ifstream input(argv[1]);
        Json snapshots;
        test::expansionControl<FarmReplay>(Json::parse(input).at(0).at("snapshot"),argc==4?&snapshots:nullptr);
        if (argc==4) {
            const auto dir=std::filesystem::u8path(argv[3]);
            if (!std::filesystem::create_directory(dir)) throw std::runtime_error("Expected a new directory");
            Json cases=Json::array();
            test::expansionTerrain<FarmReplay>(&cases);
            std::ofstream terrain;
            terrain.exceptions(std::ios::badbit|std::ios::failbit);
            terrain.open(dir/"expansion-terrain.json",std::ios::binary);
            terrain<<cases.dump();
            terrain.close();
            for (auto it=snapshots.begin();it!=snapshots.end();++it) exportSave(dir,it.key().c_str(),it.value());
        }
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--micro") {
        std::ifstream input(argv[1]);
        test::microControl<FarmReplay>(Json::parse(input).at(0).at("snapshot"));
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--contact") {
        std::ifstream input(argv[1]);
        test::workerContact<FarmReplay>(Json::parse(input).at(0).at("snapshot"));
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--autospeed") {
        std::ifstream input(argv[1]);
        const auto scene=Json::parse(input).at(0).at("snapshot");
        restoredCommute(scene);
        for (const char *species : {"warthog","hyena","lion","buffalo","rhino"})
            restoredEncounter(scene,species);
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--centers") {
        std::ifstream input(argv[1]);
        test::alternateCenter<FarmReplay>(Json::parse(input).at(0).at("snapshot"));
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--urgency") {
        std::ifstream input(argv[1]);
        const auto farm=Json::parse(input).at(0).at("snapshot");
        commute(farm);
        urgentWork(farm);
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--crop") {
        std::ifstream input(argv[1]);
        const auto farm=Json::parse(input).at(0).at("snapshot");
        shiftBoundary(farm);
        test::cropAttack<FarmReplay>(farm);
        return 0;
    }
    if ((argc==3 || argc==4) && std::string(argv[2])=="--lessons") {
        std::ifstream input(argv[1]);
        const auto row=Json::parse(input).at(0);
        test::lessonControl(row.at("snapshot"));
        Json lessons;
        test::lessonSession<FarmReplay>(row.at("snapshot"),row.at("command"),argc==4?&lessons:nullptr);
        if (argc==4) {
            const auto dir=std::filesystem::u8path(argv[3]);
            std::filesystem::create_directories(dir);
            for (const auto &[name,state]:lessons.items()) exportSave(dir,name.c_str(),state);
        }
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--leisure") {
        std::ifstream input(argv[1]);
        test::leisureControl<FarmReplay>(Json::parse(input).at(0).at("snapshot"));
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--removal") {
        std::ifstream input(argv[1]);
        const auto row=Json::parse(input).at(0);
        test::wallControl<FarmReplay>(row.at("snapshot"),row.at("command"));
        return 0;
    }
    if (argc==3 && std::string(argv[2])=="--alarm") {
        std::ifstream input(argv[1]);
        const auto row=Json::parse(input).at(0);
        restoredEncounter(row.at("snapshot"));
        test::combatChecks<FarmReplay>(row.at("snapshot"),row.at("command"));
        test::wallEncounter<FarmReplay>(row.at("snapshot"),row.at("command"));
        test::wallControl<FarmReplay>(row.at("snapshot"),row.at("command"));
        test::blessingControl<FarmReplay>(row.at("snapshot"),row.at("command"));
        test::shieldControl<FarmReplay>(row.at("snapshot"));
        guardianAttacks(row.at("snapshot"));
        for (double at:{test::duringDelivery,55.,290.}) dayAlarm(row.at("snapshot"),row.at("command"),at,at==290.);
        repairAlarm(row.at("snapshot"),row.at("command"));
        dayAlarm(row.at("snapshot"),row.at("command"),test::duringDelivery,false,true);
        return 0;
    }
    narrowRaid(false);
    narrowRaid(true);
    narrowRaid(false,true);
    test::occupiedBoundary(Json::parse(worldSites[0][0]));
    test::collapse(Json::parse(worldSites[0][0]),false,false);
    test::collapse(Json::parse(worldSites[0][0]),true,true);
    test::randomStarts();
    std::set<std::string> sessions;
    test::navigationDraft();
    for (int biome=0; biome<6; ++biome) for (int culture=0; culture<5; ++culture) {
        const std::string scene = worldSites[biome][culture];
        const auto state = Json::parse(scene);
        if (!nativeSlot(state)) throw std::runtime_error("Missing initial slot");
        if (!biome && !culture) {
            for (const auto &invalid : {Json{{"workers",nullptr}}, Json{{"plants",Json::object()}},
                                        Json{{"villages",Json::array({nullptr})}}, Json{{"raid",Json::object()}},
                                        Json{{"time",1}}, Json{{"wildSession",1},{"elapsed",nullptr}}}) {
                auto bad = state;
                bad.update(invalid);
                if (nativeSlot(bad)) throw std::runtime_error("Invalid campaign slot offered");
            }
            auto incomplete = state;
            incomplete.erase("initialPreparation");
            if (nativeSlot(incomplete) || nativeSlot(Json::object()) || nativeSlot(nullptr))
                throw std::runtime_error("Incomplete campaign slot offered");
        }
        const auto openingMoney = std::stoll(state.at("ledger").at("balance").at("n").get<std::string>());
        const bool returning = (biome+culture)%2!=0;
        const Json seen = returning ? Json::array({"basic.complete"}) : Json::array();
        const Json options{{"enabled",true},{"language",returning?"en":"es"},{"seen",seen}};
        const auto label=std::to_string(biome)+"/"+std::to_string(culture);
        if (biome==0 && culture==0) {
            NativeSession engine("engine",".");
            test::preparationClock({{"action","start"},{"snapshot",scene},{"tutorial",options}},[&](const Json &input) {
                const auto bytes=engine.submit(input.dump());
                FrameReader frame;
                if (!frame.append(bytes.data(),bytes.size()) || !frame.ready()) throw std::runtime_error("Bad clock frame");
                return Json::parse(frame.json());
            });
        }
        if (culture==0) mixedWave(state);
        if (biome==0 && culture==0) {
            chapter(Json::parse(scene));
            test::chargeAtDawn<FarmReplay>(firstNight(scene,options));
            resumeWork(scene,options);
        }
        if (!returning) firstWater(scene,options,label);
        test::SessionProbe session({{"action","start"},{"snapshot",scene},{"tutorial",options},
                                    {"nativeAnimals",1},{"traceImpact",1},{"impactMetadataOnly",1}});
        bool collision = false;
        try { NativeSession competing({},{}); }
        catch (const std::logic_error &) { collision=true; }
        if (!collision) throw std::runtime_error("Overlapping owner accepted");
        bool overwritten = false;
        try { wild::terrain::World preview(wild::terrain::World::Use::Frame); }
        catch (const std::logic_error &) { overwritten=true; }
        if (!overwritten) throw std::runtime_error("Preview would reset campaign terrain");
        const auto &view = session.initial;
        const auto &owners = view.at("impactOwners");
        if (!sessions.emplace(owners.at("session").get<std::string>()).second ||
            owners.at("seq") != 1 || view.at("day") != state.at("day") || view.at("money") != openingMoney ||
            view.at("elapsed") != state.at("elapsed") || !view.at("actors").empty() ||
            !view.at("defense").at("canCenter").get<bool>()) throw std::runtime_error("Invalid initial view");
        auto find = [&](const char *type,const char *field) -> Json {
            for (const auto &event : session.observations)
                if (event.at("type")==type && event.value("field","")==field) return event.at("value");
            throw std::runtime_error(std::string("Missing tutorial event: ") + type + " " + field);
        };
        auto introduction = find("transition","tutorial.presentation");
        if (introduction.at("id")!="basic.introduction" || introduction.at("canSkip")!=returning ||
            introduction.at("text").empty()) throw std::runtime_error("Wrong introduction");
        session.send({{"action","tutorialSkip"}});
        if (find("tutorialResult","")!=returning) throw std::runtime_error("Invalid skip");
        if (!returning) {
            session.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
            if (find("profile","")!="basic.introduction" ||
                find("transition","tutorial.presentation").at("id")!="basic.center")
                throw std::runtime_error("Missing center lesson");
            session.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
            if (find("tutorialResult","")!=false) throw std::runtime_error("Stale dismissal accepted");
        } else if (!find("transition","tutorial.presentation").is_null())
            throw std::runtime_error("Skipped lesson still visible");
        const auto rejected = session.send({{"action","hire"},{"crew",{1,1,1,1}}});
        if (rejected.at("workers") != 0 || rejected.at("money") != openingMoney)
            throw std::runtime_error("Hire without center changed the world");
        const auto spot=session.guide("center");
        if (returning!=spot.is_null()) throw std::runtime_error("Center guide: "+label);
        const auto center=session.send({{"action","recommended"}});
        if (!center.at("center").get<bool>()) throw std::runtime_error("Center rejected: "+label);
        const auto repeat=session.send({{"action","recommended"}});
        if (repeat.at("money")!=center.at("money") || repeat.at("placed")!=center.at("placed"))
            throw std::runtime_error("Overlapping centers: "+label);
        if (!returning) {
            const auto first=test::sowAndHire(session,label);
            if (biome==0 && culture==0) {
                session.send({{"action","tutorialDismiss"},{"messageId","basic.work"}});
                auto moving=session.playUntil(.5);
                if (moving.at("actors").at(0).at(2)!="run" || moving.at("money")!=first.at("money"))
                    throw std::runtime_error("Session owner did not drive the first worker");
            }
        }
        session.close();
        if (spatial_body_count()) throw std::runtime_error("Native bodies survived shutdown");
    }
    // Replay checkpoints captured by the V8 oracle on a different architecture.
    // The target only needs a data file, never a JS runtime or a user profile.
    const bool exportControls=argc==4 && std::string(argv[2])=="--export-controls";
    if (argc==2 || exportControls) {
        Json controls;
        auto *out=exportControls?&controls:nullptr;
        std::ifstream input(argv[1]);
        const auto cases = Json::parse(input);
        if (!cases.is_array() || cases.size()!=2 || cases.at(0).at("command").at("action")!="hire" ||
            cases.at(1).at("command").at("action")!="extra")
            throw std::runtime_error("Incomplete reference replay");
        farmPowers(cases.front().at("snapshot"),cases.front().at("command"));
        repairAlarm(cases.front().at("snapshot"),cases.front().at("command"));
        repairCenter(cases.front().at("snapshot"),cases.front().at("command"));
        restoredEncounter(cases.front().at("snapshot"));
        encounterClock(cases.front().at("snapshot"));
        encounterClock(cases.front().at("snapshot"),true);
        test::workerContact<FarmReplay>(cases.front().at("snapshot"),out);
        test::alternateCenter<FarmReplay>(cases.front().at("snapshot"),out);
        test::cropAttack<FarmReplay>(cases.front().at("snapshot"),out);
        test::microControl<FarmReplay>(cases.front().at("snapshot"),out);
        ending(cases.front().at("snapshot"));
        test::expansionControl<FarmReplay>(cases.front().at("snapshot"));
        test::expansionTerrain<FarmReplay>();
        for (double alarm:{55.,test::duringDelivery}) dayAlarm(cases.front().at("snapshot"),cases.front().at("command"),alarm);
        dayAlarm(cases.front().at("snapshot"),cases.front().at("command"),290.,true);
        dayAlarm(cases.front().at("snapshot"),cases.front().at("command"),test::duringDelivery,false,true);
        test::combatChecks<FarmReplay>(cases.front().at("snapshot"),cases.front().at("command"));
        test::lessonControl(cases.front().at("snapshot"));
        test::lessonSession<FarmReplay>(cases.front().at("snapshot"),cases.front().at("command"),out);
        test::leisureControl<FarmReplay>(cases.front().at("snapshot"),out);
        test::wallEncounter<FarmReplay>(cases.front().at("snapshot"),cases.front().at("command"));
        test::wallControl<FarmReplay>(cases.front().at("snapshot"),cases.front().at("command"),out);
        test::blessingControl<FarmReplay>(cases.front().at("snapshot"),cases.front().at("command"));
        commute(cases.front().at("snapshot"));
        urgentWork(cases.front().at("snapshot"));
        shiftBoundary(cases.front().at("snapshot"));
        test::shieldControl<FarmReplay>(cases.front().at("snapshot"));
        guardianAttacks(cases.front().at("snapshot"));
        mixedWave(cases.front().at("snapshot"));
        if (spatial_body_count()) throw std::runtime_error("Wave survived shutdown");
        if (exportControls) {
            const auto dir=std::filesystem::u8path(argv[3]);
            std::filesystem::create_directories(dir);
            for (const char *name:{"field","ticket","crop","centers","wall","fallen","rising","disabled","contact",
                                   "gate-zarzas","gate-empalizada","gate-reforzado",
                                   "rest","watch","stroll","stroll-alarm","crowd",
                                   "lesson-es","lesson-en","lesson-new-es","lesson-new-en"}) exportSave(dir,name,controls.at(name));
        }
        recoverCrate(cases.front().at("snapshot"));
        for (const auto &row : cases) {
            test::SessionProbe session({{"action","start"},{"snapshot",row.at("snapshot").dump()}});
            // The V8 fixture contains 2.0000000000000018. Match every
            // field exactly after migrating its timestamp to the tick grid.
            auto expected=row.at("reply");
            expected.at("time")=wild::simtime::seconds(wild::simtime::ticks(expected.at("time")));
            test::verifyHire(session.send(row.at("command")),expected);
            session.close();
            if (spatial_body_count()) throw std::runtime_error("Leaked worker after replay");
        }
        std::cout << "Native replay: 2 V8 checkpoints matched\n";
    } else if (argc!=1) throw std::runtime_error("Expected at most one replay file");
    std::cout << "Native thread: " << sessions.size() << " starts, rejected orders and drains passed\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
