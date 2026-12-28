#pragma once
#include "native-session.h"
#include "tutorial.h"
#include <iostream>
#include <memory>
#include "../tutorial-presentation.h"

namespace wild::campaign::test {
// Drive the real guide with controlled world cuts. No history or user
// profile is consulted. Integration exercises the same execute() via WGP1.
inline void lessonControl(Json game) {
    auto check=[](bool pass,const char *what) {
        if (!pass) throw std::runtime_error(std::string("Tutorial: ")+what);
    };
    game["pauses"]=Json::array();
    game.erase("events");
    game["tutorial"]={{"basicSkipped",true},{"step","done"}};
    game["hiringPaidDay"]=1;
    game["workers"]=Json::array({Json{{"id","worker-6"}}});
    game.at("plants").front()["water"].front()["status"]="manual";
    game["time"]=game["elapsed"]=40;
    const auto base=game;
    Json spanish;
    for (bool english:{false,true}) {
        Tutorial guide;
        Json profile=Json::array(),answer;
        auto update=[&](Json input=Json{{"action","tutorialUpdate"}}) {
            answer=guide.execute(game,input);
            for (const auto &id:answer.at("profileRecords")) profile.push_back(id);
            game.erase("_commandEvents");
        };
        auto start=[&](Json state) {
            game=std::move(state);
            guide=Tutorial{};
            guide.start(game,{{"enabled",true},{"language",english?"en":"es"},{"seen",profile}});
            update({{"action","start"}});
        };
        auto message=[&]() -> const Json& { return answer.at("presentation"); };
        auto expect=[&](const char *id) {
            if (message().is_null() || message().at("id")!=id)
                throw std::runtime_error(std::string("Expected ")+id+", got "+message().dump());
            check(!message().at("text").empty() && !message().at("blocking").get<bool>(),"blocked hint");
            if (!english) spanish[id]=message().at("text");
            else check(spanish.at(id)!=message().at("text"),"untranslated lesson");
        };
        auto dismiss=[&] {
            auto line=message();
            update({{"action","tutorialDismiss"},{"messageId",line.at("id")},{"variant",line.value("variant","")}});
            check(answer.at("value")==true,"lesson dismissal");
        };
        auto corrupt=base;
        corrupt["tutorial"]["magicReminders"]={{"growthMicros",40000001}};
        bool rejected=false;
        try {start(corrupt);} catch (const std::invalid_argument &) {rejected=true;}
        check(rejected,"future reminder clock");
        start(base);
        expect("magic.growth");
        update({{"action","tutorialDismiss"},{"messageId","magic.growth"},{"variant",false}});
        check(answer.at("value")==false,"malformed variant");
        update({{"action","tutorialPresent"}});
        start(game);
        expect("magic.growth");
        check(message().at("narrate")==false && profile.empty(),"replayed on load");
        TutorialPresentation screen;
        TutorialView v;
        v.id=message().at("id").get<std::string>();
        v.narrate=message().at("narrate");
        screen.apply(v);
        check(!screen.beginVoice(true),"duplicate playback");
        game["_commandEvents"]=Json::array({Json{{"type","SpellActivated"},{"kind","growth"},{"benefited",false}}});
        update();
        expect("magic.growth");
        game["_commandEvents"]=Json::array({Json{{"type","SpellActivated"},{"kind","growth"},{"benefited",true}}});
        update({{"action","tutorialUpdate"},{"narrating","magic.growth"}});
        expect("magic.growth");
        const auto pending=game;
        for (auto action:{"previewVillage","save","previewVillage"}) {
            update({{"action",action}});
            expect("magic.growth");
            check(profile.empty() && game==pending,"query acknowledged narration");
        }
        start(game);
        expect("magic.multiply");
        check(profile==Json::array({"magic.growth"}),"lost completion during narration");
        dismiss();
        check(message().is_null(),"immediate repeat");
        game["time"]=game["elapsed"]=159.999999;
        start(game);
        check(message().is_null(),"early reminder");
        game["time"]=game["elapsed"]=160;
        update();
        expect("reminder.growth");
        dismiss();
        check(answer.at("profileRecords").empty() && profile.size()==2,"reminder in profile");
        start(game);
        check(message().is_null(),"second daily reminder");
        game["time"]=game["elapsed"]=235;
        update();
        expect("reminder.multiply");
        dismiss();
        game["time"]=game["elapsed"]=240;
        update();
        expect("mechanic.defenses");
        dismiss();

        auto alarm=game;
        alarm["time"]=alarm["elapsed"]=329;
        const auto &p=alarm.at("plants").front();
        Json animal={{"status","walking"},{"x",p.at("x")},{"z",p.at("z")},{"hitsRemaining",1}};
        alarm["raid"]={{"id","raid-1-night"},{"animals",Json::array({animal})}};
        alarm["pauses"]=Json::array({"menu"});
        start(alarm);
        check(message().is_null() && game.at("pauses")==Json::array({"menu"}),"menu pause");
        game["pauses"]=Json::array();
        update();
        expect("magic.shield");
        update({{"action","tutorialPresent"}});
        start(game);
        expect("magic.shield");
        check(message().at("narrate")==false,"shield repeated");
        update({{"action","tutorialDismiss"},{"messageId","magic.shield"},{"variant",nullptr}});
        check(answer.at("value")==true,"null variant");
        expect("mechanic.first-raid");
        dismiss();
        check(message().is_null(),"duplicate alarm hint");
        auto second=alarm;
        second["day"]=2;
        second["elapsed"]=935;
        second["pauses"]=Json::array();
        second["raid"]["id"]="raid-2-night";
        start(second);
        expect("reminder.shield");
        dismiss();
        check(answer.at("profileRecords").empty(),"shield reminder persisted");
        start(game);
        check(message().is_null(),"shield reminder reopened");

        game["raid"]=nullptr;
        game["people"]=Json::array({Json{{"recoveryUntil",2}}});
        update();
        expect("worker.recovery");
        dismiss();
        game["awakenings"]["progress"]=100;
        update();
        expect("magic.awakening");
        dismiss();
        game["result"]="victory";
        update();
        expect("campaign.liberation");
        dismiss();
        game["result"]=nullptr;
        game["postgame"]=true;
        update();
        expect("world.expansion");
        dismiss();

        profile=Json::array();
        auto delivery=base;
        delivery["tutorial"]={{"step","harvest"},{"basicSkipped",false}};
        delivery["crates"]=Json::array({Json{{"delivered",false}}});
        start(delivery);
        expect("basic.harvest");
        check(message().at("variant")=="delivery","delivery variant");
        dismiss();
        start(game);
        check(!game.at("tutorial").value("harvestCompleted",false),"acknowledgement sold a crate");
        game["crates"].front()["delivered"]=true;
        update();
        expect("basic.complete");

        auto exhausted=base;
        auto &crop=exhausted.at("plants").front();
        crop["nativeGrowthCommitted"]=workforce::model::farmPower.growthCap;
        crop["multiplyHarvest"]=true;
        start(exhausted);
        check(message().is_null(),"recommended zero benefit");
        exhausted["day"]=2;
        exhausted["elapsed"]=640;
        start(exhausted);
        expect("mechanic.defenses");
        check(message().at("variant")=="after-raid","obsolete first night");
        update({{"action","tutorialDismiss"},{"messageId","mechanic.defenses"}});
        check(answer.at("value")==false,"accepted stale variant");
        dismiss();
        game["result"]="defeat";
        update();
        expect("result.defeat");
    }
    std::cout<<"Lessons: ES/EN, benefit, sale, two alarms, daily reminders, profile and resume passed"<<std::endl;
}
// End-to-end WGP1. Only the worker and the normal growth command can
// satisfy these lessons. Reload twice with no in-memory guide or event list.
template<class Replay> void lessonSession(const Json &scene,const Json &hire,Json *out=nullptr) {
    for (const char *language:{"es","en"}) {
        Replay run;
        auto start=[&](const Json &state) -> Json {
            run.engine.reset();
            run.engine=std::make_unique<NativeSession>("engine",".");
            run.events.clear();
            const Json options={{"language",language},{"enabled",true},{"seen",Json::array()}};
            return run.send({{"action","start"},{"snapshot",state.dump()},{"tutorial",options}});
        };
        auto line=[](const Json &response) -> const Json& {return response.at("tutorial").at("presentation");};
        start(scene);
        const auto hired=run.send(hire);
        if (hired.at("note")!="" || line(hired).at("id")!="basic.work")
            throw std::runtime_error("Worker tutorial not advanced after hire");
        run.send({{"action","tutorialDismiss"},{"messageId","basic.work"}});
        Json slot;
        for (int i=0;i<320;++i) {
            const auto response=run.send({{"action","advance"},{"seconds",.25},{"requestId",i+1}});
            if (line(response).is_null() || line(response).at("id")!="magic.growth") continue;
            if (out) (*out)[std::string("lesson-new-")+language]=run.save();
            const auto shown=run.send({{"action","tutorialPresent"}});
            if (!line(shown).value("narrate",true)) throw std::runtime_error("Missing initial narration");
            slot=run.save();
            break;
        }
        if (slot.is_null() || slot.contains("events") || slot.at("plants").front().at("water").front().at("status")!="manual")
            throw std::runtime_error("Growth lesson not linked to first watering");
        if (out) (*out)[std::string("lesson-")+language]=slot;
        const auto &target=slot.at("plants").front().at("id");
        for (int n=0;n<2;++n) {
            const auto resumed=start(slot);
            if (line(resumed).at("id")!="magic.growth" || line(resumed).at("narrate")!=false ||
                !run.events.empty() || !resumed.at("tutorial").at("profileRecords").empty())
                throw std::runtime_error("Repeated growth effect after reopening");
            const auto saved=run.save();
            if (saved.at("elapsed")!=slot.at("elapsed") || saved.at("ledger")!=slot.at("ledger") ||
                saved.at("tutorial")!=slot.at("tutorial")) throw std::runtime_error("Changed lesson on resume");
        }
        const auto failed=run.send({{"action","growth"},{"targetId","plant-0"}});
        if (failed.at("note")=="" || line(failed).at("id")!="magic.growth")
            throw std::runtime_error("Rejected order advanced tutorial");
        const auto applied=run.send({{"action","growth"},{"targetId",target}});
        const auto saved=run.save();
        if (applied.at("note")!="" || applied.at("tutorial").at("profileRecords")!=Json::array({"magic.growth"}) ||
            saved.at("spells").size()!=1 || saved.at("spells").front().at("power").at("benefited")!=true)
            throw std::runtime_error("Beneficial order did not complete lesson");
        auto fresh=start(saved);
        if (!run.events.empty() || !fresh.at("tutorial").at("profileRecords").empty() ||
            run.save().at("spells")!=saved.at("spells")) throw std::runtime_error("Replayed committed cast");
        bool offered=false;
        for (int i=0;i<200;++i) {
            const auto response=run.send({{"action","advance"},{"seconds",.25}});
            if (line(response).is_null() || line(response).at("id")!="magic.multiply") continue;
            if (!run.save().at("spells").empty()) throw std::runtime_error("Suggested overlapping spell");
            offered=true;
            break;
        }
        if (!offered) throw std::runtime_error("No follow-up after growth");
        std::cout<<"Lesson session "<<language<<" watered, reloaded at "<<slot.at("elapsed")
                 <<", one benefit and eligible follow-up"<<std::endl;
    }
}

} // namespace wild::campaign::test