#pragma once
#include "expansion.h"
#include "shift.h"
#include <cmath>
#include "world-sites.h"
#include <iostream>

namespace wild::campaign::test {
// Give a real first center the resources and calendar of postgame. No
// injected navigation data, preapproved site or bypass of the purchase.
template<class Replay>
void expansionTerrain(nlohmann::json *samples=nullptr) {
    using Json=nlohmann::json;
    struct Request { int biome,culture; double x,z; bool adjust,isolated=false; };
    const Request cases[]={
        {0,0,108,24,false},{1,0,12,24,true},
        {2,1,34,-2,false},{2,2,79,-17,false},
        {3,2,24,84,true},{4,0,-87,18,false,true},{5,0,72,48,false}
    };
    for (auto [biome,culture,x,z,adjust,isolated]:cases) {
        Replay run;
        Json initial=Json::parse(worldSites[biome][culture]);
        const auto label=initial.at("biome").get<std::string>()+"/"+initial.at("culture").get<std::string>();
        auto check=[&](bool ok,const char *reason) {
            if (!ok) throw std::runtime_error(label+": "+reason);
        };
        run.start(initial);
        check(run.send({{"action","recommended"}}).at("center")==true,"missing work center");
        Json state=run.save();
        state.update({{"initialPreparation",false},{"postgame",true},{"day",101},{"hiringPaidDay",101},
            {"completedNights",100},{"time",4.},{"elapsed",60004.},{"pauses",Json::array()},
            {"nightPlan",nullptr},{"dayPlan",nullptr}});
        workforce::post(state.at("ledger"),"profit",200000);
        run.start(state);
        const auto before=run.save();
        auto request=[&](bool confirm,double px,double pz) -> Json {
            return run.send(Json{{"action",confirm?"foundVillage":"previewVillage"},{"culture",initial.at("culture")},
                {"x",px},{"z",pz}}).at("expansion");
        };
        auto unchanged=[&](const Json &a,const Json &b) {
            for (auto key:{"villages","ledger","structures","workers","suppressed","nextId","elapsed","time"})
                check(a.at(key)==b.at(key),key);
        };
        const Json plan=request(false,x,z);
        if (samples) samples->push_back({{"snapshot",before},{"x",x},{"z",z},{"plan",plan}});
        if (isolated) {
            check(plan.at("valid")==false && request(true,x,z).at("valid")==false,
                  "accepted disconnected bank");
            unchanged(before,run.save());
            std::cout<<"Expansion "<<label<<" isolated, no charge\n";
            continue;
        }
        check(plan.at("valid")==true && plan.at("affordable")==true,"preview rejected");
        const auto &site=plan.at("site");
        const double px=site.at("x"),pz=site.at("z");
        const auto &units=site.at("buildings");
        // Compare with a separately generated compact reference, not with
        // the proposal itself or with the original riverbank layout.
        const Json reference=Json::parse(worldSites[0][culture]).at("villages").front();
        const double ox=reference.at("x"),oz=reference.at("z");
        const auto &design=reference.at("buildings");
        check(units.size()==design.size(),"model count");
        double minX=0,maxX=0,minZ=0,maxZ=0;
        for (size_t i=0;i<units.size();++i) {
            const auto &built=units[i], &local=design[i];
            check(!built.contains("yaw") && built.at("key")==local.at("key") &&
                std::abs(built.at("x").get<double>()-px-local.at("x").get<double>()+ox)<1e-8 &&
                std::abs(built.at("z").get<double>()-pz-local.at("z").get<double>()+oz)<1e-8,
                "inherited riverbank layout");
            const auto &polygon=built.at("footprint");
            check(polygon.size()==local.at("footprint").size(),"incomplete polygon");
            for (size_t j=0;j<polygon.size();++j) {
                const auto &p=local.at("footprint")[j];
                const double dx=p.at("x").get<double>()-ox,dz=p.at("z").get<double>()-oz;
                check(std::abs(polygon[j].at("x").get<double>()-px-dx)<1e-8 &&
                      std::abs(polygon[j].at("z").get<double>()-pz-dz)<1e-8,"wrong footprint");
                minX=std::min(minX,dx); maxX=std::max(maxX,dx);
                minZ=std::min(minZ,dz); maxZ=std::max(maxZ,dz);
            }
        }
        const double moved=std::hypot(px-x,pz-z);
        check(adjust ? moved>0 && moved<=.2*std::max(maxX-minX,maxZ-minZ)+1e-8 : moved==0,
              "bad correction distance");
        check(request(false,px,pz).at("site")==site,"unstable preview");
        unchanged(before,run.save());
        const auto result=request(true,x,z);
        check(result.at("valid")==true && result.at("site")==site,"purchase differs from preview");
        Json saved=run.save();
        check(saved.at("villages").size()==2 && saved.at("villages").back()==site &&
              workforce::coins(saved.at("ledger"))==workforce::coins(before.at("ledger"))-50000,"ledger or site");
        for (int pass=0;pass<2;++pass) {
            run.start(saved);
            check(request(true,px,pz).at("valid")==false,"overlapping purchase");
            auto copy=run.save();
            unchanged(saved,copy);
            saved=std::move(copy);
        }
        std::cout<<"Expansion "<<label<<" shift="<<moved<<" purchased and reloaded twice\n";
    }
}
} // namespace wild::campaign::test
