#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "session-owner.h"
#include <json.hpp>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <iostream>
#include <iterator>
#include <optional>
#include <stdexcept>
#include <string>
using J = nlohmann::json;
using Owner = SessionOwner<LivePipe>;
static void check(bool ok, const char *why) {
    if (!ok)
        throw std::runtime_error(why);
}
struct Outcome {
    J effects = J::array(), checkpoints = J::array(), view, saved, resumedView, resumedEffects = J::array();
    Owner::InputTotals totals, resumedTotals;
    double backlog = 0, resumedBacklog = 0;
    bool raidSignal = false, resumedBoundary = false;
    std::string copyId;
    int advances = 0, groups = 0, presentationReads = 0;
};
static void normalizeSave(J &save) {
    save.erase("slotId");
    save.erase("savedAt");
}
static Outcome run(const std::string &snapshot, bool interrupted) {
    const J original = J::parse(snapshot);
    Outcome out;
    LivePipe pipe;
    pipe.open();
    VisualPublication visual;
    ResponseEffects effects;
    Owner owner(pipe, visual, effects, 1);
    auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(120);
    auto checkTime = [&] { check(std::chrono::steady_clock::now() < deadline, "real host timeout"); };
    uint64_t lastBatch = 0;
    std::optional<J> latestSave;
    // Keep the host's property order for bootstrap verification, as Profile::saveCopy does.
    std::string savedText;
    std::string saveNote;
    auto drain = [&](ResponseEffects &queue, J &log, uint64_t &last, bool captureSignal) {
        while (auto b = queue.take(1)) {
            check(b->sequence > last, "duplicate or out-of-order effect batch");
            last = b->sequence;
            J kept = J::array();
            for (const auto &event : b->events) {
                const auto type = event.at("type").get<std::string>();
                check(type != "advanceUnconfirmed" && type != "error",
                      "host returned error or unknown advance");
                if (type == "advanceAck")
                    continue;
                if (captureSignal && type == "transition" && event.value("field", std::string{}) == "raid" &&
                    event.at("value") == true)
                    out.raidSignal = true;
                if (type == "commandResult" && b->action == "save")
                    saveNote = event.value("note", std::string{});
                if (type == "save") {
                    check(!latestSave, "duplicate save event");
                    savedText = event.at("value").get_ref<const std::string &>();
                    latestSave = J::parse(savedText);
                    kept.push_back({{"type", "save"}});
                } else
                    kept.push_back(event);
            }
            if (!kept.empty())
                log.push_back({{"sequence", b->sequence},
                               {"requestId", b->requestId},
                               {"action", b->action},
                               {"events", std::move(kept)}});
            check(queue.ack(1, b->sequence), "effects acknowledgement failed");
        }
    };
    auto flush = [&] { drain(effects, out.effects, lastBatch, true); };
    auto wait = [&](Owner &session, bool service) {
        while (session.pending() && session.state() == Owner::State::Running) {
            if (service)
                flush();
            else
                check(!session.hasLocalReply(), "backpressure during interrupted presentation group");
            checkTime();
            SDL_Delay(1);
            session.step(0);
        }
        check(session.state() == Owner::State::Running, "session stopped or outcome unknown");
    };
    const J start = {{"action", "start"}, {"snapshot", snapshot}};
    while (!owner.startCampaign(start)) {
        checkTime();
        SDL_Delay(1);
    }
    flush();
    auto readView = [&] {
        auto pair = visual.read(1);
        check(pair && pair->latest, "view missing");
        ++out.presentationReads;
        return J::parse(pair->latest->payload);
    };
    (void)readView();
    auto save = [&] {
        latestSave.reset();
        saveNote.clear();
        check(owner.save(), "save request was not admitted");
        owner.step(0);
        wait(owner, true);
        flush();
        check(latestSave || !saveNote.empty(), "checkpoint has neither copy nor rejection");
        out.checkpoints.push_back(
            {{"afterAdvance", out.advances}, {"accepted", bool(latestSave)}, {"note", saveNote}});
        std::cerr << "CHECKPOINT mode=" << (interrupted ? "interrupted" : "ordinary")
                  << " advance=" << out.advances << " result=" << (latestSave ? "accepted" : saveNote)
                  << '\n';
        return bool(latestSave);
    };
    bool checkpointAvailable = save();
    std::cerr << "INITIAL_CHECKPOINT " << (checkpointAvailable ? "accepted" : saveNote) << '\n';
    constexpr int groupSize = 8, maxAdvances = 120;
    bool savedAfterSignal = false;
    while (out.advances < maxAdvances && !savedAfterSignal) {
        // Both runs execute identical group boundaries and inputs. Only the
        // presentation schedule differs; owner.step(0) merely services pipe.
        const int group = out.raidSignal || !checkpointAvailable ? 1 : groupSize;
        for (int i = 0; i < group && out.advances < maxAdvances; ++i) {
            const auto before = owner.inputTotals().count;
            owner.step(.1);
            wait(owner, !interrupted);
            check(owner.inputTotals().count == before + 1, "advance not confirmed exactly once");
            ++out.advances;
            if (!interrupted) {
                flush();
                (void)readView();
            }
            if (owner.boundaryBlocked()) {
                std::cerr << "BOUNDARY afterAdvance=" << out.advances << " backlog=" << owner.backlog()
                          << '\n';
                if (interrupted)
                    flush();
                throw std::runtime_error("authority boundary: no speculative resume");
            }
        }
        ++out.groups;
        if (interrupted) {
            flush();
            (void)readView();
        }
        if (!out.raidSignal && !checkpointAvailable)
            checkpointAvailable = save();
        if (out.raidSignal) {
            if (save()) {
                check(latestSave && latestSave->contains("slotId") && latestSave->at("slotId").is_string(),
                      "copy identity missing");
                out.saved = *latestSave;
                out.copyId = out.saved.at("slotId").get<std::string>();
                check(!out.copyId.empty() && out.copyId != original.value("slotId", std::string{}),
                      "copy identity reused");
                savedAfterSignal = true;
            }
        }
    }
    check(out.raidSignal, "no real raid transition in bounded segment");
    if (!savedAfterSignal) {
        std::cerr << "NO_ADMISSIBLE_CHECKPOINT afterSignal through advance=" << out.advances
                  << " lastReason=" << saveNote << '\n';
        throw std::runtime_error("no admissible checkpoint observed within limit");
    }
    out.totals = owner.inputTotals();
    out.backlog = owner.backlog();
    out.view = readView();
    owner.close();
    flush();
    while (owner.state() == Owner::State::Closing) {
        owner.flush();
        flush();
        checkTime();
    }
    check(owner.state() == Owner::State::Closed && !owner.faulted(), "first close failed");

    // Reopen the exact returned copy in a fresh real host. No profile is touched.
    LivePipe restoredPipe;
    restoredPipe.open();
    VisualPublication restoredVisual;
    ResponseEffects restoredEffects;
    Owner restored(restoredPipe, restoredVisual, restoredEffects, 1);
    uint64_t restoredLast = 0;
    auto drainRestored = [&] { drain(restoredEffects, out.resumedEffects, restoredLast, false); };
    const J resume = {{"action", "start"}, {"snapshot", savedText}};
    check(J::parse(resume.at("snapshot").get<std::string>()).at("slotId") == out.copyId,
          "wrong copy supplied");
    while (!restored.startCampaign(resume)) {
        checkTime();
        SDL_Delay(1);
    }
    drainRestored();
    const auto reopened = restoredVisual.read(1);
    check(reopened && reopened->latest, "reopened view missing");
    const auto first = J::parse(reopened->latest->payload);
    check(first.at("day") == out.saved.at("day") && first.at("time") == out.saved.at("time"),
          "reopened day/time differs from copy");
    restored.step(.1);
    while (restored.pending() && restored.state() == Owner::State::Running) {
        drainRestored();
        checkTime();
        SDL_Delay(1);
        restored.step(0);
    }
    check(restored.state() == Owner::State::Running, "reopened advance outcome unknown");
    drainRestored();
    out.resumedTotals = restored.inputTotals();
    out.resumedBacklog = restored.backlog();
    out.resumedBoundary = restored.boundaryBlocked();
    check(out.resumedTotals.count == 1 && out.resumedTotals.lastRequestId == 1 &&
              out.resumedTotals.consumed > 0,
          "reopened copy did not confirm progress");
    const auto next = restoredVisual.read(1);
    check(next && next->latest, "resumed view missing");
    out.resumedView = J::parse(next->latest->payload);
    restored.close();
    drainRestored();
    while (restored.state() == Owner::State::Closing) {
        restored.flush();
        drainRestored();
        checkTime();
    }
    check(restored.state() == Owner::State::Closed && !restored.faulted(), "reopened close failed");
    return out;
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(0)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    try {
        const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
        const auto initial = J::parse(snapshot);
        check(initial.at("biome") == "sabana" && initial.at("day") == 2 && initial.at("raid").is_null() &&
                  initial.at("pauses").empty() && initial.contains("workerNativeAuthorityCheckpoint") &&
                  initial.at("workerNativeAuthorityCheckpoint").is_object() &&
                  (!initial.contains("workerPhysicsCheckpoint") ||
                   initial.at("workerPhysicsCheckpoint").is_null()) &&
                  initial.at("nightPlan").is_object() && initial.at("nightPlan").at("done") == false &&
                  initial.at("nightPlan").at("at").get<double>() > initial.at("time").get<double>() &&
                  initial.at("nightPlan").at("at").get<double>() - initial.at("time").get<double>() < 2,
              "fixture is not the selected checkpoint before raid");
        const auto normal = run(snapshot, false), grouped = run(snapshot, true);
        check(normal.raidSignal && grouped.raidSignal, "raid signal missing");
        check(normal.advances == grouped.advances && normal.groups == grouped.groups &&
                  normal.presentationReads > grouped.presentationReads,
              "presentation schedules did not differ");
        check(normal.effects == grouped.effects && normal.checkpoints == grouped.checkpoints,
              "mandatory effects, identities or checkpoint decisions differ");
        check(normal.view == grouped.view, "confirmed state differs");
        check(normal.totals.count == grouped.totals.count &&
                  normal.totals.lastRequestId == grouped.totals.lastRequestId &&
                  normal.totals.lastConsumed == grouped.totals.lastConsumed &&
                  normal.totals.consumed == grouped.totals.consumed && normal.backlog == grouped.backlog,
              "clock differs");
        auto a = normal.saved, b = grouped.saved;
        normalizeSave(a);
        normalizeSave(b);
        check(a == b && normal.copyId != grouped.copyId, "copy contents or identity differ");
        check(normal.resumedView == grouped.resumedView && normal.resumedEffects == grouped.resumedEffects &&
                  normal.resumedTotals.count == grouped.resumedTotals.count &&
                  normal.resumedTotals.lastRequestId == grouped.resumedTotals.lastRequestId &&
                  normal.resumedTotals.consumed == grouped.resumedTotals.consumed &&
                  normal.resumedBacklog == grouped.resumedBacklog &&
                  normal.resumedBoundary == grouped.resumedBoundary,
              "reopened progress or effects differ");
        std::cout << "PASS raid=1 advances=" << normal.advances << " confirmed=" << normal.totals.consumed
                  << " backlog=" << normal.backlog << " reads=" << normal.presentationReads << "/"
                  << grouped.presentationReads << " checkpoints=" << normal.checkpoints.dump()
                  << " resumed=" << normal.resumedTotals.consumed << '\n';
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
