#pragma once
#include "shift.h"
#include "view.h"

namespace wild::campaign {
// Basic campaign lessons belong to the simulation. The renderer only reports
// voice activity and explicit player actions. A profile is a separate lifetime
// from shownToday (per day) and seen (per saved game).
class Tutorial {
    using String = std::string;
    Json profile = Json::array(), records = Json::array();
    Json last, value;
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
        for (const auto &event : game.at("events")) if (event.at("type")=="CrateDelivered") return true;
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
        if (!daily.is_object() || daily.value("day",-1)!=game.at("day"))
            daily = {{"day",game.at("day")},{"ids",Json::array()}};
        return daily.at("ids");
    }
    void acknowledge(Json &t) {
        const auto &id = t.at("reading");
        append(t.at("seen"),id);
        append(profile,id);
        records.push_back(id);
        t.at("reading") = nullptr;
        last = nullptr;
    }
    void update(Json &game,const Json &voice) {
        auto &t = game.at("tutorial"), &reading = t.at("reading"), &pauses = game.at("pauses");
        auto &shown = today(game);
        remove(pauses,"tutorial-reading");
        remove(pauses,"intro");
        if (t.at("basicSkipped")==true) {
            t.at("step") = "done";
            remove(pauses,"tutorial-action");
        } else if (t.at("step")!="done" && (t.at("step")!="intro" || has(t.at("seen"),"basic.introduction")))
            t.at("step") = step(game);
        if (!reading.is_null() && reading==voice) return;
        if (completed(game,reading)) acknowledge(t);
        if (has(t.at("seen"),reading)) reading = nullptr;
        if (!reading.is_null() || hidden(game) || t.at("basicSkipped")==true) return;
        if (t.at("step")=="done" ? !delivered(game) : game.at("day")!=1) return;
        const auto &next = catalog().at("steps").at(t.at("step").get<String>());
        if (has(t.at("seen"),next) || has(shown,next)) return;
        reading = next;
        remove(t.at("pending"),next);
        workforce::publishEvent(game,{{"type","TutorialMessageStarted"},{"messageId",next}});
    }
    Json presentation(Json &game, const Json &voice) const {
        if (hidden(game)) return nullptr;
        if (!last.is_null() && last.at("id")==voice) return last;
        const auto &t = game.at("tutorial");
        const bool reading = !t.at("reading").is_null();
        if (!reading && (t.at("basicSkipped")==true || t.at("step")=="done" || game.at("day")!=1))
            return nullptr;
        const auto id = (reading ? t.at("reading") : catalog().at("steps").at(t.at("step").get<String>())).get<String>();
        if (!reading && (has(t.at("dismissed"),id+":") ||
            (has(today(game),id) && (last.is_null() || last.at("id")!=id)))) return nullptr;
        Json result = catalog().at("messages").at(id);
        result["id"] = id;
        result["blocking"] = false;
        if (reading) {
            result["reading"] = true;
            result["canSkip"] = id=="basic.introduction" && has(profile,"basic.complete");
        }
        return result;
    }
    bool dismiss(Json &game,const Json &input,const Json &voice) {
        const auto message = presentation(game,voice);
        if (message.is_null() || message.at("id")!=input.at("messageId") ||
            (workforce::present(input,"variant") && input.at("variant")!="")) return false;
        const auto id = message.at("id").get<String>();
        auto &t = game.at("tutorial");
        append(today(game),id);
        if (message.value("reading",false) && t.at("reading")==id) {
            acknowledge(t);
            if (id=="basic.introduction") t.at("step") = step(game);
            update(game,voice);
        }
        append(t.at("dismissed"),id+":");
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
            if (id.is_string() && known.contains(id.get<String>())) append(profile,id);
        auto &t = game["tutorial"];
        for (auto key : {"seen","pending","guideAfterAuto","dismissed"}) {
            Json unique = Json::array();
            if (t[key].is_array()) for (const auto &id : t.at(key)) {
                if (!id.is_string()) continue;
                if (String(key)=="guideAfterAuto" && id!="basic.center" && id!="basic.plant") continue;
                if (String(key)=="dismissed" || known.contains(id.get<String>())) append(unique,id);
            }
            t[key].swap(unique);
        }
        if (!t["step"].is_string() || !catalog().at("steps").contains(t.at("step").get<String>())) t["step"]="intro";
        if (!t["reading"].is_string() || !known.contains(t.at("reading").get<String>())) t["reading"]=nullptr;
        t["basicSkipped"] = t["basicSkipped"]==true;
        if (delivered(game) || has(t.at("seen"),"basic.harvest")) t["harvestCompleted"]=true;
        remove(game.at("pauses"),"tutorial-action");
    }

    Json execute(Json &game,const Json &input) {
        const auto &action = input.at("action");
        const Json voice = input.value("narrating",Json(nullptr));
        value = nullptr;
        records.clear();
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
        } else update(game,voice);
        auto message = presentation(game,voice);
        if (english && !message.is_null())
            message.at("text") = catalog().at("english").at(message.at("id").get<String>());
        return {{"presentation",std::move(message)},{"hiringNarration",nullptr},
                {"profileRecords",records},{"value",value}};
    }
};
} // namespace wild::campaign
