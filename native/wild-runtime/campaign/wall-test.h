#pragma once
#include "wall-passage.h"
#include "repair.h"
#include "wall-defense.h"

namespace wild::campaign::test {
// Locate the actual spawn, then buy a perpendicular defense across the
// observed approach. Never insert an attack target into the fixture.
template<class Replay> void wallEncounter(nlohmann::json game,const nlohmann::json &order) {
    using Json=nlohmann::json;
    const spatial::BarrierSpan axis{{0,0},0,2};
    for (const auto &span:{spatial::BarrierSpan{{2.09,0},0,2},{{0,0},1.57079632679,2},{{0,1.05},1.57079632679,2}})
        if (!walls::contiguous(axis,span)) throw std::runtime_error("Missed direct defense neighbor");
    if (walls::contiguous(axis,{{2.11,0},0,2}) || walls::contiguous(axis,{{0,.11},0,2}))
        throw std::runtime_error("Blessing crossed an open gap");
    Replay run;
    run.start(game);
    run.send(order);
    game=run.save();
    constexpr double alarm=8.125;
    game["dayPlan"]={{"at",alarm},{"done",false},{"group",Json::array({"warthog"})},
                      {"actors",Json::array({Json{{"species","warthog"},{"hits",2}}})}};
    auto next=[&](int i) {
        return run.send({{"action","advance"},{"seconds",.25},{"requestId",i+1}});
    };
    run.start(game);
    Json birth;
    for (int i=0;i<42 && birth.is_null();++i) {
        const auto frame=next(i);
        if (frame.at("raid")==true) birth=frame;
    }
    if (birth.is_null() || birth.at("elapsed")!=alarm) throw std::runtime_error("Missing unguarded invasion");
    const auto &center=game.at("structures").front();
    const auto &beast=birth.at("actors").back();
    const double x=center.at("x"),z=center.at("z");
    const double dx=beast.at("x").get<double>()-x,dz=beast.at("z").get<double>()-z;
    const auto length=std::hypot(dx,dz),ux=dx/length,uz=dz/length;
    Json site;
    run.start(game);
    for (double back:{3.,2.5,3.5,4.,4.5}) {
        const auto a=x+ux*(length-back),b=z+uz*(length-back);
        const auto placed=run.send({{"action","wall"},{"material",0},{"startX",a+uz},{"startZ",b-ux},
                                    {"x",a-uz},{"z",b+ux}});
        if (placed.at("note")!="") continue;
        site=run.save();
        break;
    }
    if (site.is_null()) throw std::runtime_error("Blocked defense purchase");
    for (int mode:{0,1,2,3,4,5,6,7}) {
        auto prepared=site;
        const bool penetrates=mode==2 || mode==3 || mode==6;
        if (mode==7) {
            run.start(site);
            const auto &outer=site.at("structures").back();
            const auto a=outer.at("x").get<double>()-ux*2,b=outer.at("z").get<double>()-uz*2;
            if (run.send({{"action","wall"},{"material",0},{"startX",a+uz},{"startZ",b-ux},
                          {"x",a-uz},{"z",b+ux}}).at("note")!="") throw std::runtime_error("Second defense unavailable");
            prepared=run.save();
            if (prepared.at("structures").size()!=3) throw std::runtime_error("Second wall count");
        }
        auto &defense=prepared.at("structures").at(1);
        if (mode==1 || mode==3) {
            if (mode==3) defense["hp"]=35;
            prepared["awakenings"]["progress"]=100;
        } else if (mode==2 || mode==7) defense["hp"]=40;
        else if (mode>=4) {
            defense["gate"]=true;
            defense["autoGate"]=true;
            defense["maxHp"]=walls::materialOf(defense.at("material")).gateHp;
            defense["hp"]=mode==4?60:mode==5?40:32;
        }
        run.start(prepared);
        if ((mode==1 || mode==3) && run.send({{"action","bless"},{"targetId",defense.at("id")}}).at("note")!="")
            throw std::runtime_error("Cannot protect barrier");
        double hit=0,ruin=0,followUp=0;
        bool started=false,ended=false;
        for (int i=0;i<320;++i) {
            const Json frame=next(i);
            const auto &objects=frame.at("placed").at("structures");
            if (objects.front().at("hp")!=center.at("hp") && !penetrates) throw std::runtime_error("Hit behind wall");
            if (!followUp && (objects.front().at("hp")!=center.at("hp") || (mode==7 && objects.back().at("hp")!=100))) {
                followUp=frame.at("elapsed");
                if (!ruin || followUp<=ruin) throw std::runtime_error("Attack crossed falling wall");
            }
            const auto &target=objects.at(1);
            if (target.at("status")=="collapsing" && !hit) {
                hit=frame.at("elapsed");
                if (walls::movingLeaf(defense)) {
                    Json stopped=run.save();
                    stopped["structures"][1]["gateTravel"]=300000;
                    const Json paused=run.start(stopped);
                    if (paused.at("placed").at("structures")[1].at("gateTravel")!=300000)
                        throw std::runtime_error("Lost interrupted gate movement");
                    const Json falling=next(i);
                    if (falling.at("placed").at("structures")[1].at("gateTravel")!=300000)
                        throw std::runtime_error("Door turned while falling");
                    stopped["structures"][1].erase("gateTravel");
                    run.start(stopped);
                }
                for (int pass=0;pass<2;++pass) {
                    const Json again=run.start(run.save());
                    if (again.at("elapsed")!=hit || again.at("placed")!=frame.at("placed") || again.at("actors")!=frame.at("actors"))
                        throw std::runtime_error("Wall collapse changed after resume");
                }
            }
            if (target.at("status")=="ruined" && !ruin) {
                ruin=frame.at("elapsed");
                if (target.contains("gateTravel")) throw std::runtime_error("Gate motion after ruin");
                if ((penetrates || mode==7) && run.start(run.save()).at("actors")!=frame.at("actors"))
                    throw std::runtime_error("Lost new approach on restore");
            }
            if (frame.at("raid")==true) {
                if (!started && frame.at("elapsed")!=alarm) throw std::runtime_error("Late guarded alarm");
                started=true;
            } else if (started) {
                ended=true;
                break;
            }
        }
        if (!ended) throw std::runtime_error("Wall encounter did not end");
        const Json saved=run.save();
        const auto &wall=saved.at("structures").at(1);
        if ((penetrates && (saved.at("structures").front().at("hp")!=580 || !followUp)) ||
            (mode==7 && (saved.at("structures").back().at("hp")!=80 || !followUp)))
            throw std::runtime_error("Lost attack budget after breach "+std::to_string(mode));
        const auto expected=mode==0?60:mode==1?70:mode==4?20:0;
        if (wall.at("hp")!=expected || (!expected && (hit==0 || ruin==0 || std::abs(ruin-hit-1.4)>1e-8)))
            throw std::runtime_error("Wall damage "+std::to_string(hit)+" -> "+std::to_string(ruin)+" "+wall.dump());
        if (mode==3 && (saved.at("awakenings").at("destroyed")!=1 || wall.contains("blessing")))
            throw std::runtime_error("Lost barrier blessing census");
        const auto view=run.start(saved);
        if (view.at("placed").at("structures").at(1).at("hp")!=expected)
            throw std::runtime_error("Restored health mismatch");
        std::cout<<"Wall contact mode="<<mode<<" HP="<<expected<<" fall="<<hit<<" ruin="<<ruin<<" next hit="<<followUp<<std::endl;
    }
}
// Issue the four ordinary wall orders around the first real crop. A missing
// gate can mean a clipped side, so retry on a new owner with a wider stroke.
template<class Replay>
nlohmann::json encloseCrop(Replay &run,const nlohmann::json &before,int material) {
    using Json=nlohmann::json;
    const auto &plant=before.at("plants").front();
    const double x=plant.at("x"),z=plant.at("z");
    for (double half:{2.15,3.2,4.2}) {
        run.start(before);
        bool closed=true;
        const double xx[]={x-half,x+half,x+half,x-half,x-half};
        const double zz[]={z-half,z-half,z+half,z+half,z-half};
        for (int i=0;i<4;++i) {
            const Json view=run.send({{"action","wall"},{"material",material},{"startX",xx[i]},{"startZ",zz[i]},
                                      {"x",xx[i+1]},{"z",zz[i+1]}});
            if (view.at("note")!="") { closed=false; break; }
        }
        if (!closed) continue;
        auto layout=run.save();
        int gates=0;
        for (const auto &s:layout.at("structures")) if (s.value("gate",false)) ++gates;
        if (gates>1) throw std::runtime_error("Redundant door");
        if (gates==1) return layout;
    }
    throw std::runtime_error("Cannot enclose crop");
}

// Build in the real generated farm, then restore the layout on a new
// spatial owner. All purchases go through the public controller contract.
template<class Replay> void wallControl(nlohmann::json game,const nlohmann::json &order,nlohmann::json *out=nullptr) {
    using Json=nlohmann::json;
    const auto &plant=game.at("plants").front();
    const double x=plant.at("x"),z=plant.at("z");
    auto line=[](double x,double z,double length,int material=0)->Json {
        return {{"action","wall"},{"startX",x},{"startZ",z},{"x",x+length},{"z",z},{"material",material}};
    };
    Replay run;
    run.start(game);
    if (run.send(line(x,z+3,4)).at("note")!="rejected")
        throw std::runtime_error("Wall built during hiring");
    const auto opened=run.send(order);
    const auto balance=opened.at("money").template get<int>();
    const auto before=run.save();
    for (const auto &bad:{line(x,z,0),line(x-.5,z,1),line(x,z+3,1,5),line(x,z+3,1,-1)}) {
        const auto response=run.send(bad);
        if (response.at("note")!="rejected" || response.at("money")!=balance)
            throw std::runtime_error("Rejected wall debit");
    }
    const auto denied=run.save();
    for (const auto *key:{"ledger","structures","nextId","sequence","suppressed","workers","tasks"})
        if (before.at(key)!=denied.at(key)) throw std::runtime_error("Rejected wall mutated state");
    Json built,request;
    for (int j=0;j<12;++j) {
        request=line(x-2,z+2+j,4);
        const auto frame=run.send(request);
        if (frame.at("note")!="") continue;
        built=run.save();
        break;
    }
    if (built.is_null()) throw std::runtime_error("No buildable wall near farm");
    const size_t count=built.at("structures").size()-before.at("structures").size();
    if (count<1 || count>2) throw std::runtime_error("Incorrect wall count");
    const auto &spec=workforce::model::wallMaterials[0];
    const int left=balance-int(count)*spec.price;
    const auto again=run.send(request);
    if (again.at("note")!="rejected" || again.at("money")!=left) throw std::runtime_error("Duplicate wall");
    for (const auto &bad:Json::array({Json{{"material","unknown"}},Json{{"baseScaleX",0}},
        Json{{"cost",0}},Json{{"hp",spec.hp+1}},Json{{"id",built.at("structures").front().at("id")}}})) {
        Json invalid=built;
        invalid.at("structures").back().update(bad);
        bool rejected=false;
        try { run.start(invalid); } catch (const std::invalid_argument &) { rejected=true; }
        if (!rejected) throw std::runtime_error("Accepted malformed defense");
    }
    const auto restored=run.start(built);
    if (restored.at("money")!=left || restored.at("placed").at("structures").size()!=count+1)
        throw std::runtime_error("Wall restoration");
    const auto &wall=built.at("structures").back();
    const auto blocked=run.send({{"action","plant"},{"x",wall.at("x")},{"z",wall.at("z")},{"crop",0}});
    if (blocked.at("note")!="rejected" || blocked.at("money")!=left)
        throw std::runtime_error("Wall absent from spatial owner");
    const auto tip=walls::physicalSpan(wall).end(1);
    const auto beside=run.send({{"action","plant"},{"x",tip[0]+.2},{"z",tip[1]},{"crop",0}});
    if (beside.at("note")!="rejected" || beside.at("money")!=left)
        throw std::runtime_error("Crop overlapped wall end");
    bool reachable=false;
    for (double offset:{-1.5,1.5,-3.,3.}) {
        const auto row=run.send({{"action","plant"},{"x",x+offset},{"z",z},{"crop",0}});
        if (row.at("note")!="") continue;
        if (row.at("money")!=left-workforce::model::crops[0].cost)
            throw std::runtime_error("Reachable crop debit");
        reachable=true;
        break;
    }
    if (!reachable) throw std::runtime_error("Accessible crop rejected near wall");

    // Integer attack damage with 25% or 10% protection can leave amounts
    // spaced by 1/20 HP. Check the full economic grid for walls and gates.
    int refundsChecked=0;
    for (const auto &m:workforce::model::wallMaterials) for (int hp:{m.hp,m.gateHp}) {
        Json row={{"kind","wall"},{"status","intact"},{"maxHp",hp},{"cost",m.price}};
        for (int n=0;n<=hp*20;++n) {
            row["hp"]=n/20.;
            if (walls::refund(row)!=(n*m.price+20*hp-1)/(20*hp)) throw std::runtime_error("Refund rounding");
            ++refundsChecked;
        }
        row["status"]="collapsing";
        if (walls::refund(row)!=0) throw std::runtime_error("Refund on collapse");
    }
    std::cout<<"Refund grid: "<<refundsChecked<<" amounts"<<std::endl;
    auto remove=[&](const Json &wall,int expected,bool blessed=false) {
        const Json quote=run.send({{"action","save"}});
        const auto &list=quote.at("defense").at("removals");
        const auto item=std::find_if(list.begin(),list.end(),[&](const Json &r){return r.at(0)==wall.at("id");});
        if (item==list.end() || item->at(4)!=true || item->at(5)!=expected-quote.at("money").get<int>() ||
            item->at(6)!=blessed)
            throw std::runtime_error("HUD removal quote differs from settlement");
        const Json command={{"action","removeWall"},{"targetId",wall.at("id")}};
        const auto start=run.events.size();
        const Json frame=run.send(command);
        if (frame.at("note")!="" || frame.at("money")!=expected) throw std::runtime_error("Wrong wall refund");
        const auto span=walls::physicalSpan(wall);
        const bool gate=wall.value("gate",false);
        const auto depth=gate?walls::materialOf(wall.at("material")).gateScale:1.;
        if (spatial::solidBarrierAt(span.at[0],span.at[1],span.width*.5,.22*depth,-span.angle,gate))
            throw std::runtime_error("Removed defense still blocks path");
        if (run.send(command).at("note")!="rejected") throw std::runtime_error("Repeated removal");
        const Json removed=run.save();
        for (auto &row:removed.at("structures")) if (row.at("id")==wall.at("id"))
            throw std::runtime_error("Defense still present");
        for (auto &task:removed.at("tasks")) if (task.at("targetId")==wall.at("id"))
            throw std::runtime_error("Repair still scheduled");
        int refunds=0,losses=0;
        for (auto i=start;i<run.events.size();++i) {
            const auto &event=run.events.at(i);
            if (event.at("type")=="WallRemoved") ++refunds;
            if (event.at("type")=="BlessingRemoved") ++losses;
        }
        if (refunds!=1 || losses!=int(blessed) || (blessed && removed.at("awakenings").at("destroyed")!=1))
            throw std::runtime_error("Removal effects duplicated or missing");
        return removed;
    };
    auto magic=built;
    magic["awakenings"]["progress"]=100;
    run.start(magic);
    if (run.send({{"action","removeWall"},{"targetId",built.at("structures").front().at("id")}}).at("note")!="rejected")
        throw std::runtime_error("Center removed as wall");
    const auto &piece=magic.at("structures").back();
    if (run.send({{"action","bless"},{"targetId",piece.at("id")}}).at("note")!="")
        throw std::runtime_error("Blessing unavailable before removal");
    if (out) (*out)["wall"]=run.save();
    const auto released=remove(piece,left+spec.price,true);
    // A stroke is atomic. Replaying all four metres would also duplicate
    // the surviving part. Rebuild only the span that was just refunded.
    const auto missing=walls::physicalSpan(piece);
    const auto a=missing.end(-1),b=missing.end(1);
    const Json redoSpan={{"action","wall"},{"material",0},{"startX",a[0]},{"startZ",a[1]},{"x",b[0]},{"z",b[1]}};
    if (run.start(released).at("money")!=left+spec.price ||
        (count>1 && run.send(request).at("note")!="rejected") || run.send(redoSpan).at("money")!=left)
        throw std::runtime_error("Released plot unavailable after save");
    for (bool ruin:{false,true}) {
        auto scenario=built;
        auto &target=scenario.at("structures").back();
        target["hp"]=ruin?0:60;
        target["status"]=ruin?"ruined":"intact";
        scenario["dayPlan"]={{"at",250},{"done",true}};
        const Json repair{{"action","repair"},{"targetId",target.at("id")}};
        run.start(scenario);
        if (ruin) {
            if (run.send(repair).at("note")!="" || run.send(redoSpan).at("note")!="")
                throw std::runtime_error("Cannot replace ruined wall");
            const Json replacement=run.save();
            if (replacement.at("structures").size()!=built.at("structures").size() ||
                std::any_of(replacement.at("tasks").begin(),replacement.at("tasks").end(),
                    [&](const Json &t){return t.at("targetId")==target.at("id");}) ||
                run.start(replacement).at("money")!=left-spec.price)
                throw std::runtime_error("Replaced ruin retained repair or refunded twice");
            run.start(scenario);
        }
        const auto cues=run.repairCues;
        if (run.send(repair).at("note")!="" || run.send(repair).at("note")!="")
            throw std::runtime_error("Wall repair unavailable");
        const Json accepted=run.save();
        const auto task=accepted.at("tasks").back().at("id");
        const auto payment="repair:"+task.get<std::string>();
        auto cancelService=[&](const Json &resume) {
            const auto expected=left+(ruin?0:6);
            const Json after=remove(target,expected);
            for (const auto &w:after.at("workers")) if (w.at("taskId")==task)
                throw std::runtime_error("Repair retained by worker");
            for (int reload=0;reload<2;++reload) {
                if (reload) run.start(after);
                run.send({{"action","advance"},{"seconds",8.}});
                const Json continued=run.save();
                if (continued.at("ledger").at("entries").contains(payment) || run.repairCues!=cues)
                    throw std::runtime_error("Cancelled repair paid");
            }
            run.start(resume);
        };
        bool walking=false,working=false,done=false;
        for (int i=1;i<=480;++i) {
            const Json frame=run.send({{"action","advance"},{"seconds",.25},{"requestId",i}});
            const Json state=run.save();
            if (state.at("ledger").at("entries").contains(payment)) {
                if (!walking || !working || frame.at("money")!=left-(ruin?10:4) || run.repairCues!=cues+1 ||
                    state.at("structures").back().at("hp")!=100 || state.at("structures").back().at("status")!="intact")
                    throw std::runtime_error("Wall repair settlement");
                run.start(state);
                if (run.send(repair).at("note")!="No necesita reparación" || run.repairCues!=cues+1 ||
                    run.save().at("ledger")!=state.at("ledger")) throw std::runtime_error("Wall repair replay");
                done=true;
                break;
            }
            if (frame.at("money")!=left || run.repairCues!=cues) throw std::runtime_error("Early repair charge");
            for (const auto &w:state.at("workers")) if (w.at("taskId")==task) {
                if (!walking && w.at("status")=="walking") { walking=true; cancelService(state); }
                if (!working && w.at("status")=="acting") {
                    working=true;
                    cancelService(state);
                    if (!ruin) {
                        auto alarm=state;
                        const double due=state.at("elapsed").get<double>()+.0625;
                        alarm["dayPlan"]={{"at",due},{"done",false},{"group",Json::array({"warthog"})}};
                        run.start(alarm);
                        const Json alert=run.send({{"action","advance"},{"seconds",.25},{"requestId",i+1}});
                        if (alert.at("raid")!=true || alert.at("elapsed")!=due)
                            throw std::runtime_error("Wall repair delayed alarm");
                        const Json frozen=run.save();
                        if (frozen.at("ledger").at("entries").contains(payment) || run.repairCues!=cues ||
                            std::any_of(frozen.at("tasks").begin(),frozen.at("tasks").end(),
                                [&](const Json &t){return t.at("id")==task;}))
                            throw std::runtime_error("Wall job survived evacuation");
                        run.start(frozen);
                        std::cout<<"Wall service interrupted on alarm at "<<due<<std::endl;
                    } else {
                        auto obstruction=run.send({{"action","plant"},{"x",target.at("x")},{"z",target.at("z")},{"crop",0}});
                        if (obstruction.at("note")!="") throw std::runtime_error("Cannot occupy open footprint");
                        for (int j=1;j<=24;++j)
                            run.send({{"action","advance"},{"seconds",.25},{"requestId",i+j}});
                        const Json blocked=run.save();
                        if (blocked.at("structures").back().at("status")!="ruined" ||
                            blocked.at("ledger").at("entries").contains(payment) || run.repairCues!=cues ||
                            std::any_of(blocked.at("tasks").begin(),blocked.at("tasks").end(),
                                [&](const Json &t){return t.at("id")==task;}))
                            throw std::runtime_error("Occupied footprint charged or rebuilt");
                        std::cout<<"Ruin: replacement and blocked gesture without extra debit"<<std::endl;
                    }
                    run.start(state);
                }
            }
        }
        if (!done) throw std::runtime_error("Wall repair stalled "+std::to_string(ruin)+" "+run.save().at("tasks").dump());
        std::cout<<"Wall repair ruin="<<ruin<<" walk and gesture resumed, one payment"<<std::endl;
    }
    // Close all four sides around a real crop. A normal work assignment
    // must reach it from the village even after retiring the first owner.
    auto *gateSaves=out;
    for (int material=0;material<5;++material) {
        const auto &type=workforce::model::wallMaterials[material];
        auto funded=before;
        funded["ledger"]["balance"]["n"]="5000";
        const auto layout=encloseCrop(run,funded,material);
        Json door;
        for (const auto &s:layout.at("structures")) if (s.value("gate",false)) door=s;
        if (door.at("maxHp")!=type.gateHp || door.at("hp")!=type.gateHp) throw std::runtime_error("Door health");
        bool enclosed=false;
        const walls::Passage opening(door);
        const auto from=opening.point(0,-.8),to=opening.point(0,.8);
        if (spatial::lineOfEffect(from,to,0))
            throw std::runtime_error("Worker portal leaked animal damage");
        if (material==0) {
            auto alert=layout;
            alert["dayPlan"]={{"at",2.5},{"done",false},{"group",Json::array({"warthog"})},
                {"actors",Json::array({Json{{"species","warthog"},{"hits",1}}})}};
            run.start(alert);
            bool arrived=false,retired=false;
            for (int n=0;n<240;++n) {
                run.send({{"action","advance"},{"seconds",.25}});
                const Json now=run.save();
                if (now.at("plants").front().at("alive")!=true) throw std::runtime_error("Crop lost behind gate");
                if (workforce::present(now,"raid")) {
                    if (now.at("raid").at("animals").front().at("targetId")==plant.at("id"))
                        throw std::runtime_error("Enclosed crop reserved");
                    arrived=true;
                } else if (arrived) { retired=true; break; }
            }
            if (!retired) throw std::runtime_error("Enclosed raid stalled");
        }
        auto partial=layout;
        for (auto &row:partial.at("structures")) if (row.at("id")==door.at("id"))
            row["hp"]=type.gateHp*.5+.125;
        run.start(partial);
        auto openedLayout=remove(door,int(workforce::coins(layout.at("ledger")))+type.price/2+1);
        run.start(openedLayout);
        const Json reopened=run.save();
        for (const auto &s:reopened.at("structures")) if (s.value("gate",false))
            throw std::runtime_error("Removed gate regenerated");
        if (!spatial::lineOfEffect(from,to,.1) ||
            spatial::lineOfEffect(from,to,std::min(2.,opening.span.width*.5+.15)))
            throw std::runtime_error("Incorrect clearance after gate removal "+std::to_string(opening.span.width));
        const auto &span=opening.span;
        const double c=std::cos(span.angle),s=std::sin(span.angle);
        auto local=[&](const Json &w) {
            const double dx=w.at("x").get<double>()-opening.portal[0],dz=w.at("z").get<double>()-opening.portal[1];
            return spatial::Point{c*dx+s*dz,-s*dx+c*dz};
        };
        const bool mobile=walls::movingLeaf(door)!=0;
        // Preserve the actual leaf pose on a change of direction. A fallen
        // worker occupies the threshold even when no path can request it.
        auto gateRow=[&](auto &state)->auto& {
            for (auto &s:state.at("structures")) if (s.at("id")==door.at("id")) return s;
            throw std::runtime_error("Missing gate");
        };
        if (mobile) {
            Json idle=layout;
            gateRow(idle)["gateTravel"]=450000;
            run.start(idle);
            run.send({{"action","advance"},{"seconds",.15}});
            Json closing=run.save();
            if (gateRow(closing).at("gateTravel")!=300000) throw std::runtime_error("Door did not close");
            run.start(closing);
            run.send({{"action","advance"},{"seconds",.2}});
            Json again=run.save();
            if (gateRow(again).at("gateTravel")!=100000) throw std::runtime_error("Restarted gate movement");
            gateRow(idle)["gateTravel"]=spatial::gateTravelMicros;
            auto &fallen=idle.at("workers").front();
            fallen.erase("nativeRouteAdmission");
            fallen.update(Json{{"x",opening.portal[0]},{"z",opening.portal[1]},{"status","returning"},
                               {"hits",1},{"injury",{{"phase","fall"},{"remainingMicros",400000}}}});
            run.start(idle);
            run.send({{"action","advance"},{"seconds",.2}});
            Json held=run.save();
            if (gateRow(held).at("gateTravel")!=spatial::gateTravelMicros)
                throw std::runtime_error("Closed on fallen worker");
            // The broad-phase circle reaches behind the hinge. A body
            // outside the leaf's actual travel must allow it to close.
            const double yaw=door.at("yaw");
            fallen["x"]=door.at("x").get<double>()-1.08*std::sin(yaw);
            fallen["z"]=door.at("z").get<double>()-1.08*std::cos(yaw);
            run.start(idle);
            run.send({{"action","advance"},{"seconds",.2}});
            auto clear=run.save();
            if (gateRow(clear).at("gateTravel")!=spatial::gateTravelMicros-200000)
                throw std::runtime_error("Door held behind hinge");
            gateRow(held)["gateTravel"]=spatial::gateTravelMicros+1;
            bool rejected=false;
            try {run.start(held);} catch(const std::invalid_argument &) {rejected=true;}
            if (!rejected) throw std::runtime_error("Invalid gate travel accepted");
        }
        // A reconstruction is a new physical obstacle. It cannot consume
        // money or close the way over a worker still in the opening.
        Json rubble=layout;
        auto &wreck=gateRow(rubble);
        wreck["hp"]=0;
        wreck["status"]="ruined";
        wreck.erase("gateTravel");
        auto &stopped=rubble.at("workers").front();
        stopped.erase("nativeRouteAdmission");
        stopped.update(Json{{"x",opening.portal[0]},{"z",opening.portal[1]},{"status","returning"}});
        run.start(rubble);
        const auto balanceBefore=workforce::coins(rubble.at("ledger"));
        workforce::completeRepair(rubble,stopped,Json{{"id","task-9999"}},wreck);
        if (wreck.at("status")!="ruined" || workforce::coins(rubble.at("ledger"))!=balanceBefore ||
            !spatial::lineOfEffect(from,to,0))
            throw std::runtime_error("Door rebuilt over a worker");
        rubble["workers"]=layout.at("workers");
        run.start(rubble);
        workforce::completeRepair(rubble,rubble.at("workers").front(),Json{{"id","task-9999"}},wreck);
        if (wreck.at("status")!="intact" || wreck.at("hp")!=type.gateHp ||
            workforce::coins(rubble.at("ledger"))!=balanceBefore-type.price ||
            spatial::lineOfEffect(from,to,0))
            throw std::runtime_error(std::string("Gate not repaired ")+type.id);
        // Opposing orders use the ordinary reservation system. Start a
        // return in the enclosure while the rest of the crew approaches.
        Json twoWays=layout;
        const double side=local(plant)[1]>=0?1.:-1.;
        auto &inbound=twoWays.at("workers").front();
        inbound.erase("nativeRouteAdmission");
        inbound["x"]=opening.portal[0]+s*side*2.7+c*1.6;
        inbound["z"]=opening.portal[1]-c*side*2.7+s*1.6;
        inbound["status"]="idle";
        for (size_t j=1;j+1<twoWays.at("workers").size();++j) {
            twoWays["workers"][j]["status"]="home";
            twoWays["workers"][j].erase("nativeRouteAdmission");
        }
        auto &outbound=twoWays.at("workers").back();
        outbound.erase("nativeRouteAdmission");
        outbound["x"]=opening.portal[0]-s*side*.85;
        outbound["z"]=opening.portal[1]+c*side*.85;
        outbound["status"]="returning";
        const auto who=outbound.at("id");
        run.start(twoWays);
        bool in=false,out=false;
        int crossings=0;
        for (int n=0;n<48 && !(in&&out);++n) {
            run.send({{"action","advance"},{"seconds",.25}});
            const Json after=run.save();
            crossings=n+1;
            const auto &a=after.at("workers").front(),&b=after.at("workers").back();
            if (std::hypot(a.at("x").get<double>()-b.at("x").get<double>(),a.at("z").get<double>()-b.at("z").get<double>())<.55999)
                throw std::runtime_error("Worker overlap at gate");
            for (const auto &w:after.at("workers")) {
                const auto p=local(w);
                if (w.at("id")==who && side*p[1]<-.1) out=true;
                if (w.at("id")!=who && side*p[1]>.1 && std::abs(p[0])<opening.clearance*.5) in=true;
            }
        }
        if (!in||!out) throw std::runtime_error(std::string("Unresolved opposing orders ")+type.id+" in "+std::to_string(in)+" out "+std::to_string(out));
        bool crossed=false,reloaded=false,waiting=false;
        Json prior=layout.at("workers");
        const auto reset=run.start(layout);
        if (reset.at("money")!=5000-type.price*int(layout.at("structures").size()-before.at("structures").size()))
            throw std::runtime_error("Door charged twice");
        for (int i=1;i<=360;++i) {
            run.send({{"action","advance"},{"seconds",.25},{"requestId",i}});
            const Json state=run.save();
            auto travel=[&](const Json &slot) {
                for (const auto &s:slot.at("structures")) if (s.at("id")==door.at("id"))
                    return s.value("gateTravel",simtime::Tick{});
                throw std::runtime_error("Missing door");
            };
            const auto open=travel(state);
            for (const auto &w:state.at("workers")) waiting|=w.value("gateWaiting",false);
            if (open && !mobile) throw std::runtime_error("Moving stone arch");
            if (open && open<spatial::gateTravelMicros && !reloaded) {
                if (gateSaves) (*gateSaves)[std::string("gate-")+type.id]=state;
                run.start(state);
                if (travel(run.save())!=open) throw std::runtime_error("Lost gate travel");
                reloaded=true;
            }
            for (const auto &w:state.at("workers")) for (const auto &prev:prior) {
                if (w.at("id")!=prev.at("id")) continue;
                const auto a=local(prev),b=local(w);
                if (a[1]*b[1]>0 || a[1]==b[1]) continue;
                const double lateral=a[0]+(b[0]-a[0])*a[1]/(a[1]-b[1]);
                if (std::abs(lateral)+workforce::model::workerRadius<=opening.clearance*.5+1e-4) {
                    if (mobile && open!=spatial::gateTravelMicros)
                        throw std::runtime_error(std::string("Closed door ")+type.id+" "+std::to_string(open));
                    crossed=true;
                }
            }
            prior=state.at("workers");
            if (state.at("plants").front().at("water").front().at("status")=="manual") {
                if (mobile && !(reloaded && waiting)) throw std::runtime_error("No timed passage");
                if (!crossed) throw std::runtime_error(std::string("No crossing through ")+type.id);
                if (mobile) {
                    const double scale=walls::materialOf(door.at("material")).gateScale;
                    const spatial::WorkerGate gate(1,walls::movingLeaf(door),door.at("x"),door.at("z"),door.at("yaw"),
                                                   scale*door.value("baseScaleX",1.),scale);
                    for (const auto &w:state.at("workers"))
                        if (w.at("status")=="idle" && gate.sweeps(w.at("x"),w.at("z"),workforce::model::workerRadius))
                            throw std::runtime_error(std::string("Resting in gate ")+type.id);
                    bool cleared=false;
                    for (int j=0;j<90 && !cleared;++j) {
                        run.send({{"action","advance"},{"seconds",.25}});
                        const Json later=run.save();
                        cleared=travel(later)==0;
                    }
                    if (!cleared) throw std::runtime_error(std::string("Gate held until harvest ")+type.id);
                }
                enclosed=true;
                std::cout<<"Gate "<<type.id<<": opposing crossings by "<<crossings*.25<<", first watering after restore at "<<state.at("elapsed")<<std::endl;
                break;
            }
        }
        if (!enclosed) throw std::runtime_error("Worker stalled outside gate");
    }
    // A work order or newly placed barrier must never move a scheduled alarm.
    constexpr double alarm=8.125;
    built["dayPlan"]={{"at",alarm},{"done",false},{"group",Json::array({"warthog"})}};
    run.start(built);
    bool began=false,ended=false;
    for (int tick=1;tick<=320;++tick) {
        const auto frame=run.send({{"action","advance"},{"seconds",.25},{"requestId",tick}});
        if (frame.at("raid")==true) {
            if (!began && frame.at("elapsed")!=alarm) throw std::runtime_error("Wall shifted raid entry");
            began=true;
        } else if (began) {
            ended=true;
            break;
        }
    }
    if (!ended) throw std::runtime_error("Raid stalled after wall placement");
    std::cout<<"Wall: "<<count<<" members built, one debit, duplicate and overlap rejected after restore\n";
}
} // namespace wild::campaign::test
