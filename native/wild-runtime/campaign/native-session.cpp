#include "native-session.h"
#include "work-routes.h"
#include "shift.h"
#include "tutorial.h"
#include "placement.h"
#include "../campaign-physics/frame-writer.h"
#include "identity.h"
#include "../world-terrain-state.h"
#include <optional>

namespace wild::campaign {
namespace {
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
    std::optional<Tutorial> tutorial;
    Json hiringNarration;
    Placement placement{map};
    workforce::Arrivals arrivals;
    workforce::WorkRoutes routes;
    std::uint64_t nextBody = 1, sequence = 0;

    void start(const Json &input) {
        if (sequence || !game.is_null()) throw std::logic_error("Repeated campaign start");
        auto snapshot = Json::parse(input.at("snapshot").get_ref<const std::string &>());
        if (snapshot.at("saveVersion") != 1 || snapshot.at("villages").empty() ||
            input.value("generateVillage",false) || snapshot.at("villages").front().at("buildings").empty())
            throw std::invalid_argument("Expected a resolved campaign site");
        if (workforce::present(snapshot,"raid") || workforce::present(snapshot,"workerPhysicsCheckpoint"))
            throw std::invalid_argument("Combat restoration unavailable");
        map.open(snapshot);
        // Saved roster order is not authority over a doorway. Occupants
        // with confirmed positions take precedence over a queue on restore.
        for (bool queued : {false,true})
            for (const auto &w : snapshot.at("workers"))
                if ((w.value("nativeRouteAdmission","")=="pending-farm-arrival-resources")==queued)
                    arrivals.restore(w,nextBody);
        if (input.contains("tutorial")) tutorial.emplace().start(snapshot,input.at("tutorial"));
        game.swap(snapshot);
    }

    bool hire(const Json &input, bool extra) {
        const auto *center = activeCenter(game);
        if (!center) return false;
        const auto id = identity + "-" + std::to_string(sequence + 1);
        workforce::HireOrder order{id,readCrew(input),extra,center->at("id")};
        Json draft = game;
        if (workforce::hire(draft,order,workforce::model::terms) != workforce::HireResult::accepted)
            return false;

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

    std::string_view submit(const Json &input) {
        const auto &action = input.at("action").get_ref<const std::string &>();
        std::string note;
        Json extra = Json::object();
        if (action == "start") start(input);
        else if (!sequence) throw std::logic_error("Campaign not started");
        else if (action=="tutorialGuide") {
            if (!tutorial) throw std::invalid_argument("Tutorial not enabled");
            const auto &tool=input.at("toolKind").get_ref<const std::string &>();
            extra["guide"]={{"toolKind",tool},{"sequence",sequence+1},{"target",placement.guide(game,tool)}};
        } else if (action=="recommended" || action=="center" || action=="plant") {
            if (!placement.place(game,input,identity+"-"+std::to_string(sequence+1))) note="rejected";
            else routes.changed();
        } else if (action == "hire" || action == "extra") {
            if (!hire(input,action == "extra")) note = "rejected";
        } else if (action=="tutorialDismiss" || action=="tutorialPresent" || action=="tutorialUpdate" ||
                   action=="tutorialSkip") {
            if (!tutorial) throw std::invalid_argument("Tutorial not enabled");
        } else if (action == "advance") {
            double consumed=0;
            if (game.at("pauses").empty() && !workforce::present(game,"result")) {
                consumed=input.at("seconds");
                if (!game.at("workers").empty()) placement.prepareMotion(game);
                routes.advance(game,arrivals,nextBody,consumed);
            }
            if (input.contains("requestId"))
                extra["advanceAck"] = {{"requestId",input.at("requestId")},{"inputSecondsConsumed",consumed}};
        } else if (action == "save") {
            // A checkpoint owned by another planner cannot describe new routes.
            note = "save-unavailable";
        } else throw std::invalid_argument("Unsupported native campaign command: " + action);

        // Present the hiring prompt before the modal hides the guide. The
        // player's choice (not the end of narration) releases this pause.
        const bool openHiring=action=="plant" && note.empty() && game.at("initialPreparation")==true &&
            game.at("hiringPaidDay")!=game.at("day") && !workforce::contains(game.at("pauses"),"hiring");
        Json records=Json::array();
        if (openHiring) {
            if (tutorial) {
                auto before=tutorial->execute(game,{{"action","tutorialUpdate"}});
                records=before.at("profileRecords");
                const auto &line=before.at("presentation");
                if (!line.is_null() && line.at("id")=="basic.hiring")
                    hiringNarration=tutorial->execute(game,{{"action","tutorialPresent"}}).at("presentation");
            }
            game.at("pauses").push_back("hiring");
        }
        if (!workforce::contains(game.at("pauses"),"hiring")) hiringNarration=nullptr;
        if (tutorial && action!="tutorialGuide") {
            auto lesson=tutorial->execute(game,input);
            auto &out=lesson.at("profileRecords");
            out.insert(out.begin(),records.begin(),records.end());
            lesson["hiringNarration"]=hiringNarration;
            extra["tutorial"]=std::move(lesson);
        }
        auto reply = workdayView(game,arrivals.visibleRows(game));
        reply.update(extra);
        reply["note"] = note;
        reply["nativeAnimals"] = 1;
        reply["gesture"] = nullptr;
        reply["palettes"] = Json::array();
        reply["cues"] = Json::array();
        reply["impactOwners"] = {{"session",identity},{"seq",sequence+1},{"rows",Json::array()}};
        const auto result = writer.write(reply.dump());
        ++sequence;
        return result;
    }
};

NativeSession::NativeSession(const std::filesystem::path &,const std::filesystem::path &)
    : state_(std::make_unique<State>()) {}
NativeSession::~NativeSession() = default;
void NativeSession::close() noexcept { state_.reset(); }

std::string_view NativeSession::submit(std::string_view command) {
    if (!state_) throw std::logic_error("Native campaign closed");
    try {
        if (command.empty() || command.size() > FrameReader::maxJson ||
            command.find('\n') != std::string_view::npos)
            throw std::invalid_argument("Invalid campaign input");
        return state_->submit(Json::parse(command));
    } catch (...) {
        // Never allow a second command after a failed physical transition.
        close();
        throw;
    }
}
} // namespace wild::campaign
