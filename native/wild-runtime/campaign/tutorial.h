#pragma once
#include "shift.h"
#include "view.h"
#include "lesson-context.h"
#include <optional>

namespace wild::campaign {
// Campaign lessons belong to the simulation. The renderer only reports
// voice activity and explicit player actions. A profile is a separate lifetime
// from shownToday (per day) and seen (per saved game).
class Tutorial {
    using String = std::string;
    Json profile = Json::array(), records = Json::array();
    Json last, value, resumed;
    std::optional<lessons::Farm> farm;
    simtime::Tick review=0;
    bool english = false;

    static const Json &catalog() {
        static const Json messages = Json::parse(workforce::model::lessonData);
        return messages;
    }
    static bool has(const Json &list, const Json &item) {
        return std::find(list.begin(),list.end(),item) != list.end();
    }
    static void append(Json &list, const Json &item) {
        if (!has(list,item)) list.push_back(item);
    }
    static void remove(Json &list, const Json &item) {
        list.erase(std::remove(list.begin(),list.end(),item),list.end());
    }
    static bool hidden(const Json &game) {
        for (const auto &pause : game.at("pauses"))
            if (pause=="menu" || pause=="hidden" || pause=="context-lost" || pause=="hiring") return true;
        return false;
    }
    static bool delivered(const Json &game) {
        if (game.at("tutorial").value("harvestCompleted",false)) return true;
        for (const auto &crate : game.at("crates")) if (crate.value("delivered",false)) return true;
        return false;
    }
    static bool mature(const Json &game) {
        for (const auto &p : game.at("plants"))
            if (p.at("alive").get<bool>() && !workforce::present(p,"blessing") &&
                p.at("growth") >= workforce::duration(p.at("species"))) return true;
        return false;
    }
    static String step(const Json &game) {
        if (delivered(game)) return "done";
        if (!activeCenter(game)) return "center";
        if (!game.at("crates").empty()) return "harvest";
        const auto &plants = game.at("plants");
        if (std::none_of(plants.begin(),plants.end(),[](const Json &p){ return p.at("alive")==true; }))
            return "plant";
        if (game.at("initialPreparation")==true && game.at("hiringPaidDay")!=game.at("day")) return "hire";
        return mature(game) ? "harvest" : "observe";
    }
    static bool completed(const Json &game, const Json &id) {
        if (id=="basic.center") return activeCenter(game)!=nullptr;
        if (id=="basic.plant") return !game.at("plants").empty();
        if (id=="basic.hiring") return workforce::present(game,"hiringPaidDay");
        if (id=="basic.work") return mature(game) || !game.at("crates").empty() || delivered(game);
        return id=="basic.harvest" && delivered(game);
    }
    static Json &today(Json &game) {
        auto &daily = game.at("tutorial")["shownToday"];
        if (!daily.is_object() || daily.value("day",Json(nullptr))!=game.at("day") ||
            !daily.contains("ids") || !daily.at("ids").is_array())
            daily = {{"day",game.at("day")},{"ids",Json::array()}};
        return daily.at("ids");
    }
    bool known(const Json &t,const Json &id) const {
        return has(profile,id) || has(t.at("seen"),id);
    }
    void acknowledge(Json &t) {
        const auto &id=t.at("reading");
        if (!lessons::reminder(id)) {
            append(t.at("seen"),id);
            if (!has(profile,id)) {
                append(profile,id);
                records.push_back(id);
            }
        }
        t.at("reading")=nullptr;
        t.erase("actionCompleted");
        last=nullptr;
        resumed=nullptr;
    }

    // Offers are derived from the live world. Never replay a queue of
    // obsolete hints when crossing a day boundary or restoring a save.
    void update(Json &game,const Json &voice) {
        using namespace workforce;
        auto &t=game.at("tutorial"), &reading=t.at("reading"), &pauses=game.at("pauses");
        auto &shown=today(game);
        remove(pauses,"tutorial-reading");
        remove(pauses,"intro");
        if (t.at("basicSkipped")==true) {
            t.at("step")="done";
            remove(pauses,"tutorial-action");
        } else if (t.at("step")!="done" && (t.at("step")!="intro" || has(t.at("seen"),"basic.introduction")))
            t.at("step")=step(game);

        // Only a benefit committed by this command can complete the lesson.
        // Preserve the fact if the guide is still speaking at the save cut.
        if (lessons::farming(reading) && game.contains("_commandEvents")) {
            for (const auto &event:game.at("_commandEvents")) {
                if (event.at("type")!="SpellActivated" || !event.value("benefited",false)) continue;
                const auto kind=event.at("kind").get<String>();
                if (reading=="magic."+kind || reading=="reminder."+kind) t["actionCompleted"]=reading;
            }
        }
        if (!reading.is_null() && reading==voice) return;
        if (!reading.is_null() && (completed(game,reading) ||
            (t.contains("actionCompleted") && t.at("actionCompleted")==reading))) acknowledge(t);
        const auto clear=[&] {
            reading=nullptr; last=nullptr; resumed=nullptr;
            t.erase("actionCompleted");
        };
        if (game.at("result")=="defeat") {
            clear();
            remove(pauses,"tutorial-action");
            return;
        }
        const bool victory=game.at("result")=="victory";
        const bool expansion=game.value("postgame",false);
        const bool raid=present(game,"raid");
        const bool basic=t.at("basicSkipped")!=true &&
            (t.at("step")=="done"?delivered(game):game.at("day")==1);
        const auto &next=catalog().at("steps").at(t.at("step").get<String>());
        const bool teach=basic && !has(t.at("seen"),next) && !has(shown,next);
        if (!reading.is_null() && (has(t.at("seen"),reading) ||
            (victory && reading!="campaign.liberation") || (!victory && reading=="campaign.liberation") ||
            (expansion && reading=="mechanic.defenses") ||
            (!raid && (reading=="mechanic.first-raid" || reading=="magic.shield" || reading=="reminder.shield")) ||
            (raid && lessons::farming(reading)) ||
            (!raid && teach && next!=reading && (next=="basic.complete" ||
                (next=="basic.harvest" && lessons::farming(reading)))))) clear();
        if (hidden(game)) return;
        const Permissions rules(game);
        const auto now=simtime::ticks(game.at("elapsed"));
        auto &memo=t.at("magicReminders");
        const bool shield=raid && shieldReady(game,rules);
        const bool urgent=shield && memo.value("shieldRaid","")!=game.at("raid").at("id") &&
            lessons::nearFarm(game);
        if (reading=="reminder.shield" && !shield) clear();
        if (urgent && !reading.is_null() && reading!="magic.shield" && reading!="reminder.shield" &&
            reading!="basic.introduction" && reading!="basic.center" && reading!="basic.plant" &&
            reading!="basic.hiring") clear();
        if (!reading.is_null()) return;

        auto offer=[&](const char *id,bool local=false) {
            if (!reading.is_null() || has(shown,id) || has(t.at("seen"),id) || (!local && has(profile,id))) return;
            reading=id;
        };
        if (victory) offer("campaign.liberation",true);
        else if (teach) reading=next;
        else {
            if (urgent) offer(known(t,"magic.shield")?"reminder.shield":"magic.shield");
            if (raid) offer("mechanic.first-raid");
            if (shield) offer("magic.shield");
            if (expansion) offer("world.expansion");
            if (!expansion && !raid && (game.at("day")>1 || game.at("time")>=240)) offer("mechanic.defenses");
            if (blessingReady(game,rules)) offer("magic.awakening");
            if (reading.is_null() && !known(t,"worker.recovery") && lessons::recovering(game))
                offer("worker.recovery");
            if (reading.is_null() && rules.work()) {
                if (!farm || now>=review || now<review-2*simtime::second) {
                    farm.emplace(game);
                    review=now+2*simtime::second;
                }
                const bool ready=game.at("day")>1 || (farm->watered && game.at("hiringPaidDay")==game.at("day")
                    && !game.at("workers").empty());
                if (ready && farm->growing) offer("magic.growth");
                if (ready && farm->multiplying && known(t,"magic.growth")) offer("magic.multiply");
                const auto due=[&](const char *field) {
                    return now-memo.value(field,simtime::Tick{})>=120*simtime::second &&
                           now-memo.value("lastMicros",simtime::Tick{})>=75*simtime::second;
                };
                if (farm->growing && known(t,"magic.growth") && due("growthMicros")) offer("reminder.growth");
                if (farm->multiplying && known(t,"magic.multiply") && due("multiplyMicros")) offer("reminder.multiply");
            }
        }
        if (reading.is_null()) return;
        if (reading=="magic.shield" || reading=="reminder.shield") memo["shieldRaid"]=game.at("raid").at("id");
        else if (lessons::farming(reading)) {
            memo[reading.get<String>().find("growth")!=String::npos?"growthMicros":"multiplyMicros"]=now;
            memo["lastMicros"]=now;
        }
        publishEvent(game,{{"type","TutorialMessageStarted"},{"messageId",reading}});
    }
    Json presentation(const Json &game,const Json &voice) const {
        if (hidden(game)) return nullptr;
        if (!last.is_null() && last.at("id")==voice) return last;
        const auto &t=game.at("tutorial");
        const bool reading=!t.at("reading").is_null();
        const bool end=workforce::present(game,"result");
        if (!reading && !end && (t.at("basicSkipped")==true || t.at("step")=="done" || game.at("day")!=1))
            return nullptr;
        const auto id=reading?t.at("reading").get<String>():end?
            (game.at("result")=="victory"?String("campaign.liberation"):String("result.defeat")):
            catalog().at("steps").at(t.at("step").get<String>()).get<String>();
        String variant;
        if (id=="basic.harvest" && !workforce::present(game,"raid") && !delivered(game) &&
            !game.at("crates").empty() && !mature(game)) variant="delivery";
        if (id=="mechanic.defenses" && (game.at("day")>1 || workforce::present(game,"raid") ||
            (workforce::present(game,"nightPlan") && game.at("nightPlan").value("done",false) &&
             !game.at("nightPlan").at("group").empty()))) variant="after-raid";
        if (!reading && (has(t.at("dismissed"),id+":"+variant) ||
            (!end && variant.empty() && has(t.at("shownToday").at("ids"),id) && (last.is_null() || last.at("id")!=id)))) return nullptr;
        const auto key=variant.empty()?id:id+":"+variant;
        Json result=catalog().at("messages").at(key);
        if (english) result.at("text")=catalog().at("english").at(key);
        result["id"]=id;
        result["blocking"]=false;
        if (!variant.empty()) result["variant"]=variant;
        if (end) result["result"]=true;
        if (resumed==id || variant=="delivery" || id=="result.defeat") result["narrate"]=false;
        if (reading) {
            result["reading"]=true;
            result["canSkip"]=id=="basic.introduction" && has(profile,"basic.complete");
        }
        return result;
    }
    bool dismiss(Json &game,const Json &input,const Json &voice) {
        const auto message = presentation(game,voice);
        const auto variant=input.contains("variant") && !input.at("variant").is_null()?input.at("variant"):Json("");
        if (message.is_null() || message.at("id")!=input.at("messageId") ||
            variant!=message.value("variant","")) return false;
        const auto id = message.at("id").get<String>();
        auto &t = game.at("tutorial");
        append(today(game),id);
        if (message.value("reading",false) && t.at("reading")==id) {
            acknowledge(t);
            if (id=="basic.introduction") t.at("step") = step(game);
            update(game,voice);
        }
        append(t.at("dismissed"),id+":"+message.value("variant",""));
        auto &guide = t.at("guideAfterAuto");
        remove(guide,id);
        if (!input.value("automatic",false)) remove(game.at("pauses"),"tutorial-action");
        else if (id=="basic.center" || id=="basic.plant") guide.push_back(id);
        last = nullptr;
        return true;
    }

  public:
    void start(Json &game,const Json &options) {
        const auto &language = options.at("language");
        if (options.at("enabled")!=true || (language!="en" && language!="es") || !options.at("seen").is_array())
            throw std::invalid_argument("Invalid tutorial options");
        english = language=="en";
        const auto &known = catalog().at("messages");
        for (const auto &id : options.at("seen"))
            if (id.is_string() && known.contains(id.get<String>()) && !lessons::reminder(id)) append(profile,id);
        auto &t = game["tutorial"];
        for (auto key : {"seen","pending","guideAfterAuto","dismissed"}) {
            Json unique = Json::array();
            if (t[key].is_array()) for (const auto &id : t.at(key)) {
                if (!id.is_string() || (String(key)=="seen" && lessons::reminder(id))) continue;
                if (String(key)=="guideAfterAuto" && id!="basic.center" && id!="basic.plant") continue;
                if (String(key)=="dismissed" || known.contains(id.get<String>())) append(unique,id);
            }
            t[key].swap(unique);
        }
        if (!t["step"].is_string() || !catalog().at("steps").contains(t.at("step").get<String>())) t["step"]="intro";
        if (!t["reading"].is_string() || !known.contains(t.at("reading").get<String>()) ||
            t.at("reading").get_ref<const String &>().find(':')!=String::npos) t["reading"]=nullptr;
        t["basicSkipped"] = t["basicSkipped"]==true;
        // Daily visibility and a pending reading belong to this save.
        // The profile records durable lessons only, never reminders.
        t["pending"]=Json::array();
        if (!t["magicReminders"].is_object()) t["magicReminders"]=Json::object();
        auto &memo=t.at("magicReminders");
        if (memo.contains("shieldRaid") && !memo.at("shieldRaid").is_string()) memo.erase("shieldRaid");
        const auto now=simtime::ticks(game.at("elapsed"));
        for (const char *name:{"lastMicros","growthMicros","multiplyMicros"})
            if (memo.contains(name) && (!memo.at(name).is_number_integer() || memo.at(name)<0 || memo.at(name)>now))
                throw std::invalid_argument("Invalid lesson timer");
        auto &daily=today(game);
        if (delivered(game)) t["harvestCompleted"]=true;
        if (!t.at("reading").is_null() && has(daily,t.at("reading"))) resumed=t.at("reading");
        if (!lessons::farming(t.at("reading")) || t.value("actionCompleted",Json(nullptr))!=t.at("reading"))
            t.erase("actionCompleted");
        remove(game.at("pauses"),"tutorial-action");
    }

    Json execute(Json &game,const Json &input) {
        const auto &action = input.at("action");
        const Json voice = input.value("narrating",Json(nullptr));
        value = nullptr;
        records.clear();
        // A hover has no narration receipt. Like a save, it must not
        // acknowledge a completed action or select the next reminder.
        const bool inspect=action=="save" || action=="previewVillage";
        if (!inspect && action!="advance" && action!="tutorialUpdate" && action!="tutorialPresent") farm.reset();
        if (action=="tutorialDismiss") value = dismiss(game,input,voice);
        else if (action=="tutorialSkip") {
            auto &t = game.at("tutorial");
            const bool allowed = t.at("step")=="intro" && t.at("reading")=="basic.introduction" &&
                has(profile,"basic.complete") && !hidden(game);
            if (allowed) {
                t["basicSkipped"]=true;
                t["reading"]=nullptr;
                update(game,voice);
            }
            value = allowed;
        } else if (action=="tutorialPresent") {
            last = presentation(game,voice);
            if (!last.is_null()) append(today(game),last.at("id"));
            value = last;
        } else if (!inspect) update(game,voice);
        auto message = presentation(game,voice);
        return {{"presentation",std::move(message)},{"hiringNarration",nullptr},
                {"profileRecords",records},{"value",value}};
    }
};
} // namespace wild::campaign
