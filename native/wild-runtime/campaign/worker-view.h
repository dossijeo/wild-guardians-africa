#pragma once
#include "hiring.h"
#include "../simulation-time.h"

namespace wild::campaign::workforce::model {
enum Action : unsigned { idle, walk, run, plant, water, harvest, carry, alert, fall, getUp, dig, count };
struct Clip { double duration; bool loop; };
struct FarmMarkers { double sow, drop, pick, pour, end; };
struct WorkerClips { const char *profile; double speed; bool bonus; Clip clips[count]; FarmMarkers markers; };
#include "hiring-data.inc"
inline constexpr int wageFloor=minimumWage(terms.young,terms.older);
// The lightweight quotation header is also used by clients without campaign data.
static_assert(ends[0]==calendar::maleEnd && ends[2]==calendar::maleEnd &&
              ends[1]==calendar::femaleEnd && ends[3]==calendar::femaleEnd,
              "Update the shared hiring schedule and invoice denominator");

// The same work duration drives the task and its animation. Picking up an
// existing crate uses the harvest clip, but has a shorter service time.
struct Job { Action action; double seconds; };
inline Job job(const Json &kind) {
    if (kind=="initial") return {plant,workTimes.initial};
    if (kind=="water") return {water,workTimes.water};
    if (kind=="harvest") return {harvest,workTimes.harvest};
    if (kind=="crate") return {harvest,workTimes.pickup};
    if (kind=="repair") return {dig,workTimes.repair};
    throw std::invalid_argument("Unknown field job");
}

inline const Crop &cropSpec(const Json &species) {
    for (const auto &row:crops) if (species==row.species) return row;
    throw std::invalid_argument("Unknown crop species");
}

inline const WorkerClips &library(const std::string &profile) {
    for (auto &row : workers) if (row.profile == profile) return row;
    throw std::invalid_argument("Unknown worker profile");
}

// Campaign person identifiers are ASCII. Appearance stays attached to the
// person across changes of contract, without drawing from campaign randomness.
inline std::uint32_t temperament(const std::string &id) {
    std::uint32_t h = 0x4f1bbcdc;
    for (unsigned char c : id) h = (h ^ c) * 16777619u;
    h = (h ^ (h >> 16)) * 0x85ebca6bu;
    h = (h ^ (h >> 13)) * 0xc2b2ae35u;
    return (h ^ (h >> 16)) & 0xffffffu;
}

struct ContactPhase {
    Action action=idle;
    double fraction=0.;
    const FarmMarkers *markers=nullptr;
};
inline Json actor(const Json &w, const Json *task, double elapsed, ContactPhase &phase) {
    static constexpr const char *labels[count] = {
        "idle","walk","run","plant","water","harvest","carry","alert","fall","getup","Dig"
    };
    const auto &data = library(w.at("profile").get_ref<const std::string &>());
    const auto &status = w.at("status").get_ref<const std::string &>();
    const auto *injury=present(w,"injury") ? &w.at("injury") : nullptr;
    const bool down = injury && injury->at("phase")=="fall";
    const bool recovering = injury && injury->at("phase")=="rise";
    const double leftInPose = injury ? simtime::seconds(injury->at("remainingMicros")) : 0.;
    const bool hurt = w.value("incapacitated",false);
    auto action = idle;
    double time = elapsed;
    if (recovering) {
        action = getUp;
        time = std::max(0., data.clips[getUp].duration - leftInPose);
    } else if (down) {
        action = fall;
        time = std::max(0., data.clips[fall].duration - leftInPose);
    } else if ((hurt && status != "returning") || status == "fleeing") {
        if (w.value("running",true)) {
            action = run;
            time = w.value("runPhase",elapsed * (hurt ? .35 : 1.));
        }
    } else if (status == "carrying") {
        action = carry;
        time = w.value("carryPhase",elapsed);
    } else if (status == "walking" || status == "arriving" || status == "returning") {
        action = w.value("running",false) ? run : walk;
        time = w.value(action == run ? "runPhase" : "walkPhase",elapsed);
    } else if (status == "acting" && task) {
        const auto &kind = task->at("kind");
        const auto left = w.at("actionRemaining").get<double>() * data.speed;
        const auto work = job(kind);
        if (work.action == plant) {
            time = std::max(0.,work.seconds - left);
            action = time < workTimes.plant ? plant : water;
            if (action == water) time -= workTimes.plant;
        } else {
            action = work.action;
            time = std::max(0.,work.seconds - left) * data.clips[action].duration / work.seconds;
        }
        if (left>0 && action!=dig && !hurt && !present(w,"gateWaiting")) {
            const double fraction = work.action==plant ? time/(action==plant ? workTimes.plant : workTimes.water)
                                                       : std::max(0.,work.seconds-left)/work.seconds;
            phase={action,fraction,&data.markers};
        }
    } else if ((status == "idle" || status == "waiting") && present(w,"idleState")) {
        const auto &state = w.at("idleState");
        const auto &mode = state.at("mode");
        action = mode == "watch" ? alert : mode == "walk" ? walk : idle;
        time = action == walk ? w.value("walkPhase",0.) : state.contains("elapsedMicros") ?
            simtime::seconds(state.at("elapsedMicros")) : state.at("elapsed").get<double>();
    }
    const auto admission = w.find("nativeRouteAdmission");
    const bool waitingForPath = status == "arriving" && admission != w.end() &&
        (*admission == "pending-farm-arrival-resources" || *admission == "native-farm-arrival-held");
    if ((present(w,"gateWaiting") || waitingForPath) && !hurt && !down && !recovering) {
        action = status == "carrying" ? carry : idle;
        time = action == carry ? w.value("carryPhase",0.) : elapsed;
    }
    const auto &clip = data.clips[action];
    // A field action completes once per task. The next task supplies its own clock.
    const bool field = (action == plant || action == water || action == harvest) &&
                       w.at("actionRemaining").get<double>() >= 0;
    time = clip.loop && !field ? std::fmod(time,clip.duration) : std::min(time,clip.duration);
    const auto &person = (present(w,"personId") ? w.at("personId") : w.at("id")).get_ref<const std::string &>();
    double yaw = (down || recovering) && present(w,"downHeading") ? w.at("downHeading").get<double>() :
                 w.value("heading",0.);
    const double blend = down || recovering ? 0. : std::clamp(leftInPose/exitSeconds,0.,1.);
    return Json::array({w.at("id"),w.at("profile"),labels[action],w.at("x"),w.at("z"),yaw,
                        time,blend,person,temperament(person)});
}

struct IgnoreContacts { void operator()(const Json &,const Json *,ContactPhase) const {} };
template<class Visible,class Observe=IgnoreContacts>
inline Json workerRows(const Json &game, Visible visible, Observe observe={}) {
    std::unordered_map<std::string,const Json *> tasks;
    for (const auto &t : game.at("tasks")) tasks.emplace(t.at("id").get<std::string>(),&t);
    Json rows = Json::array();
    const double elapsed = game.at("elapsed");
    for (const auto &w : game.at("workers")) {
        if (w.at("status") == "home" || w.at("status") == "gone") continue;
        if (!visible(w.at("id").get_ref<const std::string &>())) continue;
        auto found = present(w,"taskId") ? tasks.find(w.at("taskId").get_ref<const std::string &>()) : tasks.end();
        const auto *task=found == tasks.end() ? nullptr : found->second;
        ContactPhase phase;
        rows.push_back(actor(w,task,elapsed,phase));
        observe(w,task,phase);
    }
    return rows;
}
inline Json workerRows(const Json &game) {
    return workerRows(game, [](const std::string &){ return true; });
}
} // namespace wild::campaign::workforce::model
