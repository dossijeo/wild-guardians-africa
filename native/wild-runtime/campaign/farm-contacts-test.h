#pragma once
#include "farm-contacts.h"
#include <iostream>

namespace wild::campaign::test {
inline void farmContacts() {
    using namespace workforce;
    for (const auto &profile:model::workers) {
        Arrivals arrivals;
        presentation::FarmContacts sounds;
        Json task={{"id","task-1"},{"targetId","plant-1"},{"kind","initial"}};
        Json worker={{"id","worker-1"},{"x",1.},{"z",2.},{"profile",profile.profile},
                     {"status","acting"},{"taskId","task-1"}};
        Json plant={{"id","plant-1"},{"species","mijo"},{"alive",true},
                    {"growth",growthSeconds("mijo")},{"harvestRequested",true}};
        Json box={{"id","box-1"},{"delivered",false},{"carrierId",nullptr}};
        Json game={{"workers",{worker}},{"plants",{plant}},{"crates",{box}},
                   {"pauses",Json::array()},{"tasks",{task}}};
        std::uint64_t next=1;
        arrivals.restore(worker,next);
        auto &w=game.at("workers").front();
        auto &t=game.at("tasks").front();
        double now=0;
        auto sample=[&](double remaining,const char *expected,double step=.1) {
            game["elapsed"]=now+=step;
            w["actionRemaining"]=remaining/profile.speed;
            const auto before=game;
            Json out=Json::object();
            sounds.project(game,arrivals,out);
            std::string heard;
            for (auto k:{"sowAudio","waterAudio","harvestAudio"}) if (out.contains(k))
                for (const auto &event:out.at(k)) {
                    if (event.at("workerId")!="worker-1" || event.at("taskId")!="task-1")
                        throw std::runtime_error("Wrong sound owner");
                    if (!heard.empty()) heard+=" ";
                    heard+=event.at("kind").get<std::string>();
                }
            if (heard!=expected || game!=before)
                throw std::runtime_error(std::string(profile.profile)+" heard ["+heard+"] expected ["+expected+"]");
        };
        sample(7.2,"plant-start");
        sample(6.2,"");
        sample(5.96,"farm_sow farm_seeds_drop");
        sample(5.96,"",0.);
        sample(3.4,"plant-stop");
        sample(2.9,"");
        sample(2.75,"can-start soil");
        game["pauses"]={"user"};
        sample(2.75,"can-stop",0.);
        game["pauses"]=Json::array();
        sample(2.75,"can-start",0.);
        sample(.3,"can-stop");
        t["kind"]="water";
        sample(3.4,"");
        sample(2.7,"can-start",.5); // Seek into an active pour, no historical soil hit.
        w["gateWaiting"]=true;
        sample(2.6,"can-stop");
        w["gateWaiting"]=false;
        t["kind"]="harvest";
        sample(2.2,"contact-start");
        sample(1.95,"farm_harvest_pick");
        sounds={}; // Reopen after contact.
        sample(1.95,"contact-start");
        sample(1.9,"");
        game.at("plants").front()["species"]="yuca";
        game.at("plants").front()["growth"]=growthSeconds("yuca");
        sample(2.1,"contact-stop contact-start");
        sample(1.9,"farm_plant_pull");
        t["kind"]="crate";
        t["targetId"]="box-1";
        sample(.6,"contact-stop contact-start");
        sample(.5,"eco_item_pickup");
        w["status"]="carrying";
        w["taskId"]=nullptr;
        w["crateId"]="box-1";
        game.at("crates").front()["carrierId"]="worker-1";
        sample(0.,"");
        game.at("crates").front()["delivered"]=true;
        sample(0.,"contact-stop");
        sample(0.,"");
    }
    std::cout<<"Farm contacts: four profiles, pause, seek, reopen, root crop and box tail\n";
}
} // namespace wild::campaign::test
