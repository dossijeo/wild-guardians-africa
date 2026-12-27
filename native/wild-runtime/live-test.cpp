#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "campaign-session.h"
#include "audio-effects-consumer.h"
#include "session-delivery.h"
#include "session-results.h"
#include "session-sound.h"
#include "guide-tutorial-effects-consumer.h"
#include "field-audio-dispatch.h"
#include "session-command-adapter.h"
#include "world-controls.h"
#include "tutorial-effects-consumer.h"
#include "tutorial-profile.h"
#include "visual-publication.h"
#include <algorithm>
#include "profile.h"
#include <json.hpp>
#include <cstdio>
#include <random>
#include <cmath>

using Json = nlohmann::json;
static void check(bool valid, const char *detail) {
    if (!valid)
        throw std::runtime_error(detail);
}
static Json run(LivePipe &host, const Json &command) {
    std::string text;
    host.send(command.dump());
    while (!host.poll(text))
        SDL_Delay(1);
    auto j = Json::parse(text);
    if (j.contains("error"))
        throw std::runtime_error(j.at("error").get<std::string>());
#ifdef WILD_V8_HOST
    // Preserve frame sequence across the handoff to SessionOwner.
    host.decodeFrame(j);
#endif
    return j;
}
static void test() {
    auto path =
        std::filesystem::temp_directory_path() / ("wild-session-" + std::to_string(std::random_device{}()));
    check(std::filesystem::create_directory(path), "Temporary profile creation");
    Profile profile{path};
    const auto fresh = profile.prepareStart(0, 0, true)->finish();
    const auto point = Json::parse(fresh.snapshot).at("villages").at(0).at("center");
    LivePipe host;
    host.open();
    auto s = run(host, {{"action", "start"}, {"snapshot", fresh.snapshot}});
    check(!s.contains("tutorial") && s.at("day") == 1 && !s.at("center") && s.at("actors").empty(),
          "Unexpected opening");
    s = run(host, {{"action", "recommended"}});
    check(s.at("center") && s.at("note") == "", "Recommended center");
    const auto cash = s.at("money");
    s = run(host, {{"action", "plant"}, {"x", point.at("x")}, {"z", point.at("z")}, {"crop", 0}});
    check(s.at("note") != "" && s.at("money") == cash && s.at("placed").at("plants").empty(),
          "Overlapping plant");
    check(!s.contains("cues") || s.at("cues").empty(), "Rejected crop made a sound");
    for (int z = -8; z <= 8 && s.at("placed").at("plants").empty(); ++z)
        for (int x = -8; x <= 8 && s.at("placed").at("plants").empty(); ++x)
            s = run(host, {{"action", "plant"},
                           {"x", point.at("x").get<double>() + x * 1.5},
                           {"z", point.at("z").get<double>() + z * 1.5},
                           {"crop", 0}});
    check(s.at("hiring") && s.at("placed").at("plants").size() == 1, "Plant and hire");
    check(std::count(s.at("cues").begin(), s.at("cues").end(), "ui_buy") == 1, "Missing crop purchase");
    auto paused = run(host, {{"action", "advance"}, {"seconds", .15}, {"requestId", 1}});
    check(paused.at("advanceAck").at("requestId") == 1 &&
              paused.at("advanceAck").at("inputSecondsConsumed") == 0 &&
              paused.at("elapsed") == s.at("elapsed"),
          "Hiring pause consumed time");
    s = run(host, {{"action", "hire"}, {"crew", {1, 0, 0, 1}}});
    check(!s.at("hiring") && s.at("note") == "", "Hiring confirmation");
    Json first;
    bool moved = false;
    for (int i = 0; i < 80; i++) {
        s = run(host, {{"action", "advance"}, {"seconds", .15}});
        for (auto &a : s.at("actors")) {
            auto id = a[0].get<std::string>();
            if (first.contains(id)) {
                auto &b = first.at(id);
                moved |= std::hypot(a[3].get<double>() - b[3].get<double>(),
                                    a[4].get<double>() - b[4].get<double>()) > .1;
            } else
                first[id] = a;
        }
        if (moved && first.size() == 2)
            break;
    }
    check(moved && first.size() == 2, "Workers never moved");
    // Hand the open pipe to the owner. Defer the consumer until after close.
    VisualPublication frames;
    ResponseEffects ordered(1);
    SessionOwner<LivePipe> owner(host, frames, ordered, 1);
    owner.paused(true);
    check(owner.save(), "Queue real save");
    owner.step(0);
    while (owner.pending() && !owner.faulted()) {
        SDL_Delay(1);
        owner.step(0);
    }
    owner.close();
    check(owner.state() == SessionOwner<LivePipe>::State::Closing, "Closing must wait for queue space");
    auto result = ordered.take();
    check(result && result->action == "save", "Missing ordered save");
    Json saved;
    for (const auto &e : result->events)
        if (e.at("type") == "save")
            saved["save"] = e.at("value");
    check(saved.contains("save"), "No save produced");
    auto frame = frames.read(1);
    check(frame && !Json::parse(frame->latest->payload).contains("save"), "Save leaked into visual channel");
    auto second = profile.saveCopy(saved.at("save"));
    check(ordered.ack(1, 1), "Save receipt");
    owner.flush();
    auto terminal = ordered.take();
    check(terminal && terminal->action == "sessionClose" && ordered.ack(1, 2) &&
              owner.state() == SessionOwner<LivePipe>::State::Closed,
          "Terminal missing");
    check(fresh.id != second.id && profile.load(fresh.id).snapshot == fresh.snapshot, "Source slot changed");
    host.open();
    auto resumed = run(host, {{"action", "start"}, {"snapshot", profile.load(second.id).snapshot}});
    check(resumed.at("elapsed") == s.at("elapsed") && resumed.at("money") == s.at("money") &&
              resumed.at("placed") == s.at("placed"),
          "Checkpoint did not restore");
    auto later = run(host, {{"action", "advance"}, {"seconds", .15}});
    check(later.at("elapsed") > s.at("elapsed"), "Resumed clock did not advance");
    const auto &defense = later.at("defense");
    check(defense.at("canWall") && defense.at("enabled") == Json::array({false, true, true, false}),
          "Daytime defense permissions");
    auto plant = defense.at("crops").at(0).at(0);
    WorldControls defenseControls;
    std::uint64_t defenseId = 0;
    auto defensePayload = [&](const char *action) {
        defenseControls.action = action;
        auto next = SessionCommandAdapter::controls(2, ++defenseId, defenseControls);
        check(bool(next.command), "Defense command rejected by adapter");
        return next.command->payload;
    };
    defenseControls.targetId = plant.get<std::string>();
    auto growth = run(host, defensePayload("growth"));
    check(growth.at("note") == "" && growth.at("defense").at("effects").at(0).at(0) == "growth",
          "Growth must target a live crop");
    auto overlap = run(host, defensePayload("multiply"));
    check(overlap.at("note") != "" &&
              overlap.at("defense").at("effects") == growth.at("defense").at("effects") &&
              overlap.at("cues").empty(),
          "Overlap charged or replayed a cue");
    const auto x = point.at("x").get<double>(), z = point.at("z").get<double>();
    auto field = run(host, {{"action", "plant"}, {"x", x - 6}, {"z", z - 6}, {"crop", 0}});
    check(field.at("defense").at("crops").size() == 2, "Second plot unavailable");
    defenseControls.targetId = field.at("defense").at("crops").back().at(0).get<std::string>();
    auto multiply = run(host, defensePayload("multiply"));
    check(multiply.at("note") == "" && multiply.at("defense").at("effects").size() == 2,
          "Multiply on separate crop");
    defenseControls.material = 1;
    defenseControls.startX = x;
    defenseControls.startZ = z + 6;
    defenseControls.pointX = x + 4.4;
    defenseControls.pointZ = z + 6;
    auto chain = defensePayload("wall");
    auto built = run(host, chain);
    const auto price = defense.at("cost").at(1).get<int>();
    check(built.at("note") == "" && built.at("placed").at("structures").size() == 4 &&
              built.at("money") == field.at("money").get<double>() - 3 * price &&
              built.at("cues") == Json::array({"build_wood"}),
          "Expected three paid palisade segments");
    auto duplicate = run(host, chain);
    check(duplicate.at("note") != "" && duplicate.at("money") == built.at("money") &&
              duplicate.at("placed") == built.at("placed") && duplicate.at("cues").empty(),
          "Duplicate wall changed state");
    run(host, {{"action", "advance"}, {"seconds", .15}});
    auto defended = run(host, {{"action", "save"}});
    host.close();
    host.open();
    auto restored = run(host, {{"action", "start"}, {"snapshot", defended.at("save")}});
    check(restored.at("defense") == defended.at("defense") && restored.at("placed") == defended.at("placed"),
          "Defenses changed after loading");
    host.close();
    // Damage only a temporary copy of the real checkpoint. Keep the centre
    // operational, with its geometry, worker assignments and ledger unchanged.
    {
        // Preserve key order in the serialized spatial checkpoint.
        auto damaged = nlohmann::ordered_json::parse(saved.at("save").get<std::string>());
        auto &center = damaged.at("structures").at(0);
        check(center.at("kind") == "center" && center.at("status") == "intact", "Repair fixture");
        const int maxHp = center.at("maxHp");
        center["hp"] = maxHp / 2;
        host.open();
        auto state = run(host, {{"action", "start"}, {"snapshot", damaged.dump()}});
        const auto cashBefore = state.at("money");
        const auto &targets = state.at("defense").at("repairs");
        check(state.at("defense").at("canRepair") && targets.size() == 1 &&
                  targets.at(0).at(0) == center.at("id").get<std::string>() && targets.at(0).at(4).get<bool>(),
              "Damaged centre missing from repair targets");
        defenseControls.targetId = center.at("id").get<std::string>();
        const auto order = defensePayload("repair");
        state = run(host, order);
        check(state.at("note") == "" && state.at("money") == cashBefore, "Repair request charged or rejected");
        const int expectedPrice = (center.at("cost").get<int>() * (maxHp - maxHp / 2) + maxHp - 1) / maxHp;
        bool digging = false;
        for (int i = 0; i < 300 && state.at("placed").at("structures").at(0).at("hp") != maxHp; ++i) {
            check(state.at("defense").at("repairs").empty(), "Pending repair offered twice");
            check(state.at("money") == cashBefore, "Repair charged before completion");
            state = run(host, {{"action", "advance"}, {"seconds", .15}});
            for (const auto &actor : state.at("actors"))
                digging |= actor.at(2) == "Dig";
        }
        check(digging, "Repair did not publish Dig");
        check(state.at("placed").at("structures").at(0).at("hp") == maxHp &&
                  state.at("defense").at("repairs").empty() && state.at("money") == cashBefore.get<int>() - expectedPrice,
              "Repair did not finish and settle");
        const auto rejected = run(host, order);
        check(rejected.at("note") != "" && rejected.at("money") == state.at("money") &&
                  rejected.at("placed") == state.at("placed"), "Stale repair accepted or charged");
        host.close();
    }
    std::string firstLanguage;
    for (const char *language : {"es", "en"}) {
        host.open();
        const Json options = {{"enabled", true}, {"seen", Json::array()}, {"language", language}};
        auto state = run(host, {{"action", "start"}, {"snapshot", fresh.snapshot}, {"tutorial", options}});
        const auto intro = state.at("tutorial").at("presentation");
        const auto text = intro.at("text").get<std::string>();
        check(intro.at("id") == "basic.introduction" && !text.empty() && text != firstLanguage,
              "Tutorial translation");
        firstLanguage = text;
        auto stale = run(host, {{"action", "tutorialDismiss"}, {"messageId", "basic.center"}});
        const auto &rejected = stale.at("tutorial");
        check(rejected.at("value") == false && rejected.at("presentation") == intro &&
                  rejected.at("profileRecords").empty(),
              "Stale tutorial identity");
        auto accepted = run(host, {{"action", "tutorialDismiss"}, {"messageId", intro.at("id")}});
        const auto &confirmed = accepted.at("tutorial");
        check(confirmed.at("value") == true &&
                  confirmed.at("profileRecords") == Json::array({"basic.introduction"}) &&
                  confirmed.at("presentation").at("id") == "basic.center",
              "Tutorial continuation");
        // Use the successful seed position from the non-tutorial session.
        const auto planted = Json::parse(saved.at("save").get<std::string>()).at("plants").at(0);
        auto center = run(host, {{"action", "recommended"}});
        check(center.at("center") == true, "Tutorial center");
        auto hiring =
            run(host, {{"action", "plant"}, {"x", planted.at("x")}, {"z", planted.at("z")}, {"crop", 0}});
        const auto &guide = hiring.at("tutorial");
        check(hiring.at("hiring") == true && guide.at("presentation").is_null() &&
                  guide.at("hiringNarration").at("id") == "basic.hiring",
              "Initial hiring narration");
        auto work = run(host, {{"action", "hire"}, {"crew", {1, 0, 0, 1}}});
        check(work.at("workers") == 2 && work.at("tutorial").at("hiringNarration").is_null() &&
                  work.at("tutorial").at("presentation").at("id") == "basic.work",
              "Hiring must retire the old line");
        // A tutorial update issues a second command after the advance. The
        // acknowledgement must belong to the first, even with a legacy authority.
        const auto tick = run(host, {{"action", "advance"}, {"seconds", .15}, {"requestId", 7}});
        const bool known = tick.contains("advanceAck");
        check(known != tick.contains("advanceUnconfirmed") &&
                  tick.at(known ? "advanceAck" : "advanceUnconfirmed").at("requestId") == 7,
              "Lost advance identity during tutorial update");
        ResponseEffects events;
        VisualPublication views;
        check(events.begin(1) && views.begin(1), "Session start");
        auto publish = [&](unsigned seq, const char *action, const Json &reply) {
            check(events.submit(1, seq, std::to_string(seq), action, reply) ==
                      ResponseEffects::Status::accepted,
                  "Event delivery");
            check(views.publish(1, seq, reply.at("actors").dump()), "Actor delivery");
        };
        publish(1, "start", state);
        publish(2, "tutorialDismiss", stale);
        publish(3, "tutorialDismiss", accepted);
        publish(4, "recommended", center);
        publish(5, "plant", hiring);
        publish(6, "hire", work);
        publish(7, "advance", tick);
        const auto pair = views.read(1);
        check(pair && pair->previous->sequence == 6 && pair->latest->sequence == 7, "Visual pair");
        unsigned purchases = 0, intros = 0, batches = 0;
        TutorialPresentation reading;
        TutorialFlow flow;
        TutorialEffectsConsumer consumer(1, language, reading, flow);
        TutorialProfileStore store(path);
        std::vector<std::string> recorded;
        auto persist = [&](uint64_t, uint64_t, const auto &values) {
            store.add(values);
            recorded.insert(recorded.end(), values.begin(), values.end());
            return true;
        };
        while (auto batch = events.take()) {
            if (batch->action == "tutorialDismiss") {
                auto ticket = reading.dismiss(false);
                check(ticket && consumer.trackSent(batch->requestId, *ticket), "Ticket correlation");
            }
            check(consumer.apply(*batch, persist) == TutorialEffectsConsumer::Status::applied,
                  "Tutorial consumer");
            if (batch->action == "tutorialDismiss") {
                auto outcome = consumer.takeOutcome();
                check(outcome && outcome->accepted.has_value() &&
                          *outcome->accepted == (batch->sequence == 3),
                      "Dismiss outcome");
            }
            if (batch->sequence == 1)
                check(reading.view() && reading.view()->text == text, "Intro projection");
            if (batch->sequence == 5)
                check(reading.view() && reading.view()->id == "basic.hiring", "Hiring projection");
            if (batch->sequence == 6)
                check(reading.view() && reading.view()->id == "basic.work", "Work projection");
            check(batch->sequence == ++batches, "Event sequence");
            for (const auto &event : batch->events) {
                if (event.at("type") == "cue" && event.at("value") == "ui_buy")
                    ++purchases;
                if (event.at("type") == "profile" && event.at("value") == "basic.introduction")
                    ++intros;
            }
            check(events.ack(1, batch->sequence), "Batch ack");
        }
        check(std::count(recorded.begin(), recorded.end(), "basic.introduction") == 1, "Intro profile count");
        auto persisted = TutorialProfileStore(path).read();
        check(std::count(persisted.begin(), persisted.end(), "basic.introduction") == 1,
              "Reopen intro profile");
        for (const auto &id : recorded)
            check(std::count(persisted.begin(), persisted.end(), id) == 1, "Profile persistence");
        check(profile.load(fresh.id).snapshot == fresh.snapshot, "Tutorial changed source slot");
        check(batches == 7 && purchases == 1 && intros == 1, "Slow reader lost or replayed effects");
        host.close();
    }
    // Optional skip is delegated to the real tutorial authority.
    host.open();
    auto cannotSkip =
        run(host, {{"action", "start"},
                   {"snapshot", fresh.snapshot},
                   {"tutorial", {{"enabled", true}, {"seen", Json::array()}, {"language", "es"}}}});
    check(cannotSkip.at("tutorial").at("presentation").at("canSkip") == false,
          "Fresh skip must be unavailable");
    auto rejectedSkip = run(host, {{"action", "tutorialSkip"}});
    check(rejectedSkip.at("tutorial").at("value") == false &&
              rejectedSkip.at("tutorial").at("presentation").at("id") == "basic.introduction" &&
              rejectedSkip.at("tutorial").at("profileRecords").empty(),
          "Invalid skip changed tutorial");
    auto acceptedIntro = run(host, {{"action", "tutorialDismiss"}, {"messageId", "basic.introduction"}});
    check(acceptedIntro.at("tutorial").at("value") == true, "Intro dismissal");
    const auto beforeGuide = acceptedIntro.at("elapsed");
    auto guide = run(host, {{"action", "tutorialGuide"}, {"toolKind", "center"}});
    check(guide.at("elapsed") == beforeGuide && guide.at("guide").at("toolKind") == "center" &&
              guide.at("guide").at("target").at("target") == "center-site" &&
              guide.at("guide").at("target").at("position").size() == 3,
          "Confirmed center guide");
    auto timed = run(host, {{"action", "advance"}, {"seconds", .15}});
    check(timed.at("elapsed") > beforeGuide, "Guide stalled clock");
    host.close();
    host.open();
    auto allowed = run(
        host,
        {{"action", "start"},
         {"snapshot", fresh.snapshot},
         {"tutorial", {{"enabled", true}, {"seen", Json::array({"basic.complete"})}, {"language", "en"}}}});
    check(allowed.at("tutorial").at("presentation").at("canSkip") == true, "Expected eligible skip");
    auto skipped = run(host, {{"action", "tutorialSkip"}});
    check(skipped.at("tutorial").at("value") == true && skipped.at("tutorial").at("profileRecords").empty(),
          "Skip fabricated profile record");
    auto skippedGuide = run(host, {{"action", "tutorialGuide"}, {"toolKind", "center"}});
    check(skippedGuide.at("guide").at("target").is_null(), "Skipped tutorial fabricated guide");
    host.close();
    auto waitUntil = [](auto ready) {
        const auto deadline = SDL_GetTicks() + 15000;
        while (!ready()) {
            check(SDL_GetTicks() < deadline, "Thread response timeout");
            SDL_Delay(1);
        }
    };
    {
        ResponseEffects events(1);
        VisualPublication views;
        auto engine = openCampaignSession(
            views, events, 9,
            {{"action", "start"},
             {"snapshot", fresh.snapshot},
             {"tutorial", {{"enabled", true}, {"seen", Json::array()}, {"language", "en"}}}});
        using T = SessionThread<LivePipe>;
        waitUntil([&] { return engine->status().phase != T::Phase::Starting; });
        check(engine->status().phase == T::Phase::Running, "English startup failed");
        TutorialPresentation reading;
        TutorialFlow flow;
        using Controller = ThreadTutorialController;
        Controller controller(9, "en", reading, flow);
        int writes = 0, saveWrites = 0, notifications = 0;
        std::string slot;
        DefenseSound effects;
        std::optional<WaterSound> water;
        SessionSound sound(effects, water);
        sound.open(.5f);
        AudioEffectsConsumer audio(9);
        SessionDelivery delivery(9, controller, audio);
        using Delivery = SessionDelivery::Status;
        SessionResults::Notice last;
        SessionResults results(
            9,
            [&](const std::string &save) {
                ++saveWrites;
                slot = profile.saveCopy(save).id;
                return SessionResults::SaveResult::written;
            },
            [&](const SessionResults::Notice &notice) {
                last = notice;
                if (notice.action == "save" && ++notifications == 1)
                    return false;
                return true;
            });
        auto pump = [&](bool denyProfile = false) {
            return delivery.pump(
                events, 0, 0, sound,
                [&](auto, auto, const auto &) {
                    if (denyProfile)
                        return false;
                    ++writes;
                    return true;
                },
                results);
        };
        auto receive = [&](uint64_t seq, const std::string &action, bool retry = false) {
            waitUntil([&] { return events.pending() || engine->status().phase != T::Phase::Running; });
            if (retry) {
                check(pump(true) == Delivery::retry && reading.waiting() && !delivery.takeOutcome() &&
                          events.pending() == 1,
                      "Premature tutorial completion");
            }
            if (action == "save") {
                check(pump() == Delivery::retry && saveWrites == 1 && notifications == 1 &&
                          events.pending() == 1,
                      "Save must wait for notification");
            }
            check(pump() == Delivery::ready && last.sequence == seq && last.action == action &&
                      last.error.empty() && last.note.empty(),
                  "English command delivery");
            check(!events.pending() && !controller.batch(), "English release");
            sound.pump();
        };
        receive(1, "start");
        check(reading.view() && reading.view()->language == "en" &&
                  reading.view()->id == "basic.introduction",
              "English introduction");
        auto ticket = reading.dismiss(false);
        const Json user = {{"action", "recommended"}};
        check(ticket && controller.queueDismiss(*ticket) &&
                  controller.dispatch(*engine, 1, {}, user) == Controller::Dispatch::admitted,
              "Prioritize dismissal");
        receive(2, "tutorialDismiss", true);
        auto result = delivery.takeOutcome();
        check(result && result->accepted.value_or(false) && writes == 1 && !reading.waiting(),
              "Retry lost tutorial result");
        uint64_t id = 1;
        auto execute = [&](const Json &payload) {
            for (int attempt = 0; attempt < 3; attempt++) {
                TutorialScheduler::Inputs inputs;
                inputs.hiring = results.hiring();
                auto d = controller.dispatch(*engine, ++id, inputs, payload);
                if (d == Controller::Dispatch::userAdmitted) {
                    receive(id + 1, payload.at("action").get_ref<const std::string &>());
                    return;
                }
                check(d == Controller::Dispatch::admitted, "User command dropped");
                receive(id + 1, attempt == 0 ? "tutorialPresent" : "tutorialUpdate");
            }
            throw std::runtime_error("Deferred command starvation");
        };
        execute(user);
        auto view = views.read(9);
        check(view && Json::parse(view->latest->payload).at("center") == true,
              "Latest view lost confirmed center");
        const auto planted = Json::parse(saved.at("save").get_ref<const std::string &>()).at("plants").at(0);
        execute({{"action", "plant"}, {"x", planted.at("x")}, {"z", planted.at("z")}, {"crop", 0}});
        check(results.hiring() && reading.view() && reading.view()->id == "basic.hiring",
              "Missed hiring transition");
        execute({{"action", "hire"}, {"crew", {1, 0, 0, 1}}});
        check(!results.hiring() && reading.view() && reading.view()->id == "basic.work",
              "Missed work transition");
        execute({{"action", "save"}});
        check(saveWrites == 1 && notifications == 2 && last.save == SessionResults::SaveResult::written &&
                  slot != fresh.id && slot != second.id && profile.load(slot).workers == 2 &&
                  profile.load(fresh.id).snapshot == fresh.snapshot,
              "Save notification repeated write or changed source");
        profile.erase(slot);
        engine->requestStop();
        waitUntil([&] { return engine->joinIfFinished(); });
        check(engine->status().phase == T::Phase::Closed && pump() == Delivery::terminal && audio.closed() &&
                  results.closed() && !events.pending(),
              "English shutdown");
    }
    // Open and operate the real host only on its session thread. The clock stays
    // paused so this also tests operation without a single visual snapshot read.
    {
        ResponseEffects events(1);
        VisualPublication views;
        using Thread = SessionThread<LivePipe>;
        auto engine = openCampaignSession(
            views, events, 8,
            {{"action", "start"},
             {"snapshot", fresh.snapshot},
             {"tutorial", {{"enabled", true}, {"seen", Json::array()}, {"language", "es"}}}});
        auto &session = *engine;
        struct Listener {
            int purchases = 0, stops = 0;
            void cue(const std::string &name) {
                if (name == "ui_buy")
                    ++purchases;
            }
            void field(const std::string &, const std::string &, const std::string &, const std::string &,
                       float) {}
            void close() { ++stops; }
        } listener;
        AudioEffectsConsumer audio(8);
        waitUntil([&] { return session.status().phase != Thread::Phase::Starting; });
        check(session.status().phase == Thread::Phase::Running, "Session failed to open");
        uint64_t id = 0;
        const auto opened = session.status();
        check(opened.clockAvailable && opened.clock.paused && opened.clockRevision, "Missing initial clock");
        TutorialPresentation reading;
        TutorialFlow flow;
        GuideTutorialEffectsConsumer combined(8, "es", reading, flow);
        auto &guideResults = combined.guide();
        TutorialProfileStore records(path);
        auto persist = [&](uint64_t, uint64_t, const auto &seen) {
            records.add(seen);
            return true;
        };
        auto receiveBatch = [&](const std::string &action) {
            waitUntil([&] { return events.pending() || session.status().phase != Thread::Phase::Running; });
            auto batch = events.take();
            check(batch && batch->requestId == (id ? "cmd:" + std::to_string(id) : "start") &&
                      batch->action == action && batch->sequence == id + 1,
                  "Owner command result identity");
            for (const auto &item : batch->events)
                check(item.at("type") != "error" && item.value("note", std::string{}).empty(),
                      "Unexpected command failure");
            check(combined.adopt(std::move(*batch)), "Adopt live batch");
            check(audio.apply(*combined.batch(), 0, 0, listener).status ==
                          AudioEffectsConsumer::Status::applied &&
                      audio.apply(*combined.batch(), 0, 0, listener).status ==
                          AudioEffectsConsumer::Status::duplicate,
                  "Audio delivered twice");
            const auto delivery = combined.apply(persist);
            check(delivery.status == GuideTutorialEffectsConsumer::Status::ready &&
                      delivery.guide == GuideEffectsConsumer::Apply::applied,
                  "Combined effects delivery");
            // Retain just the small assertions for this command before releasing the batch.
            Json observed = Json::array();
            for (const auto &event : combined.batch()->events)
                if (event.at("type") != "save")
                    observed.push_back(event);
                else {
                    check(action == "save" && Json::parse(event.at("value").get_ref<const std::string &>())
                                                      .at("workers")
                                                      .size() == 2,
                          "Invalid threaded save");
                    observed.push_back({{"type", "save"}, {"value", true}});
                }
            check(events.ack(8, id + 1) && combined.released(8, id + 1), "Owner effect acknowledgement");
            return observed;
        };
        auto execute = [&](const Json &request) {
            check(session.command(++id, request), "Owner rejected valid command");
            return receiveBatch(request.at("action").get<std::string>());
        };
        auto has = [](const Json &events, const char *type, const Json &value, const char *field = "") {
            return std::any_of(events.begin(), events.end(), [&](const Json &item) {
                return item.at("type") == type && item.at("value") == value &&
                       item.value("field", std::string{}) == field;
            });
        };
        receiveBatch("start");
        check(reading.view() && reading.view()->id == "basic.introduction" &&
                  reading.view()->language == "es",
              "Lost initial tutorial");
        execute({{"action", "tutorialPresent"}});
        execute({{"action", "tutorialUpdate"}});
        auto ticket = reading.dismiss(false);
        TutorialScheduler scheduler(8, reading, flow, combined.tutorial());
        check(ticket && scheduler.queue(*ticket), "Queue live intro");
        const auto choice = scheduler.choose({});
        auto send = [&](const auto &decision, uint64_t next) {
            auto mapped = SessionCommandAdapter::tutorial(8, next, decision, reading);
            return mapped.command && session.command(next, mapped.command->payload);
        };
        check(scheduler.admit(choice, ++id, send) == TutorialScheduler::Admission::accepted &&
                  reading.waiting(),
              "Admit live intro once");
        check(!scheduler.complete(8, id, false, {}) && reading.waiting(), "Premature completion");
        auto dismissed = receiveBatch("tutorialDismiss");
        check(scheduler.complete(8, id, false, {}) && !reading.waiting() && !scheduler.uncertain(),
              "Resolve live intro");
        check(!scheduler.complete(8, id, false, {}), "Repeated completion");
        auto outcome = combined.tutorial().takeOutcome();
        check(outcome && outcome->accepted.value_or(false), "Intro outcome");
        check(has(dismissed, "tutorialResult", true) && has(dismissed, "profile", "basic.introduction"),
              "Owner intro dismissal");
        // Use the real process with no reader of the replaceable visual state.
        auto observe = [&](const char *tool) {
            guideResults.setTool(tool);
            check(guideResults.offer(session, ++id) == GuideEffectsConsumer::Offer::admitted,
                  "Guide admission");
            auto response = receiveBatch("tutorialGuide");
            check(response.size() == 1 && response.at(0).at("type") == "guide" && guideResults.target() &&
                      !guideResults.pending(),
                  "Missing guide target");
        };
        observe("center");
        WorldControls controls;
        auto act = [&](const char *action) {
            controls.action = action;
            auto next = SessionCommandAdapter::controls(8, id + 1, controls);
            check(next.command && next.command->session == 8 && next.command->id == id + 1,
                  "Bad control mapping");
            return execute(next.command->payload);
        };
        check(has(act("recommended"), "transition", true, "center"), "Owner center");
        observe("plant");
        const auto planted = Json::parse(saved.at("save").get<std::string>()).at("plants").at(0);
        controls.pointX = planted.at("x");
        controls.pointZ = planted.at("z");
        controls.crop = 0;
        const auto beforeBuy = listener.purchases;
        auto purchase = act("plant");
        check(listener.purchases == beforeBuy + 1, "Duplicate or missing purchase");
        check(has(purchase, "cue", "ui_buy") && has(purchase, "transition", true, "hiring"), "Owner plant");
        controls.crew = {1, 0, 0, 1};
        check(reading.view() && reading.view()->id == "basic.hiring", "Thread hiring narration");
        check(has(act("hire"), "transition", false, "hiring"), "Owner hire");
        check(reading.view() && reading.view()->id == "basic.work", "Thread work narration");
        const auto savedEvents = act("save");
        check(has(savedEvents, "save", true), "Save rejected");
        session.requestStop();
        waitUntil([&] { return session.joinIfFinished(); });
        check(session.status().phase == Thread::Phase::Closed, "Owner thread failed to close");
        auto end = events.take();
        check(session.status().clockRevision > opened.clockRevision &&
                  !session.status().clock.transportPending,
              "Final clock");
        check(end && combined.adopt(std::move(*end)), "Adopt terminal");
        const auto terminalId = combined.batch()->sequence;
        check(audio.apply(*combined.batch(), 0, 0, listener).status ==
                      AudioEffectsConsumer::Status::applied &&
                  listener.stops == 1,
              "Audio teardown");
        check(combined.apply(persist).status == GuideTutorialEffectsConsumer::Status::ready &&
                  combined.tutorial().closed() && guideResults.closed() &&
                  has(combined.batch()->events, "sessionClosed", "normal") && events.ack(8, terminalId) &&
                  combined.released(8, terminalId),
              "Owner shutdown");
    }
    // Follow the original single planting job from its actual checkpoint.
    host.open();
    run(host, {{"action", "start"}, {"snapshot", profile.load(second.id).snapshot}});
    WaterSound sound;
    sound.open(1.f);
    std::vector<std::string> contacts;
    for (int i = 0; i < 200 && (contacts.empty() || contacts.back() != "plant-stop"); ++i) {
        auto step = run(host, {{"action", "advance"}, {"seconds", .15}});
        if (!step.contains("sowAudio"))
            continue;
        for (const auto &event : step.at("sowAudio")) {
            auto kind = event.at("kind").get<std::string>();
            const double x = event.at("x").get<double>(), z = event.at("z").get<double>();
            dispatchFieldAudio(
                Json::array({event}), x + 24, z,
                [&](const auto &k, const auto &w, const auto &t, const auto &p, float attenuation) {
                    check(sound.play(k, w, t, p, attenuation), "SDL contact rejected");
                    contacts.push_back(k);
                });
            // Wait only in this test so the accelerated simulation cannot cancel a queued voice.
            if (kind == "farm_sow" || kind == "farm_seeds_drop") {
                const auto deadline = SDL_GetTicks() + 2000;
                while (SDL_GetTicks() < deadline) {
                    const auto stats = sound.stats();
                    if (kind == "farm_sow" ? stats.sowStarted : stats.seedsStarted)
                        break;
                    SDL_Delay(1);
                }
            }
        }
    }
    host.close();
    check(contacts == std::vector<std::string>{"plant-start", "farm_sow", "farm_seeds_drop", "plant-stop"},
          "Sowing contact sequence");
    const auto stats = sound.stats();
    check(!stats.active && stats.sowStarted == 1 && stats.seedsStarted == 1 &&
              std::abs(stats.lastSowGain - .175f) < .0001f && std::abs(stats.lastSeedsGain - .06f) < .0001f,
          "Sowing SDL gain");
    sound.shutdown();
    // Sale and crate creation keep their own event channel. A pickup is a separate task.
    Json samples = Json::array();
    for (const char *k : {"contact-start", "farm_harvest_pick", "farm_plant_pull", "eco_item_pickup",
                          "contact-stop", "farm_crop_to_crate", "eco_crop_sold"})
        samples.push_back({{"kind", k},
                           {"workerId", "w"},
                           {"taskId", "t"},
                           {"targetId", "p"},
                           {"x", 24},
                           {"z", 0},
                           {"gain", .35}});
    std::vector<std::string> dispatched;
    dispatchFieldAudio(
        samples, 0, 0, [&](const auto &k, const auto &w, const auto &t, const auto &target, float factor) {
            check(w == "w" && t == "t" && target == "p", "Contact identity");
            check(std::abs(factor - (k == "contact-stop" ? 1.f : .5f)) < .0001f, "Contact factor");
            dispatched.push_back(k);
        });
    check(dispatched == std::vector<std::string>({"contact-start", "farm_harvest_pick", "farm_plant_pull",
                                                  "eco_item_pickup", "contact-stop"}),
          "Contact filtering");
    profile.erase(second.id);
    profile.erase(fresh.id);
    std::filesystem::remove(path / "tutorial-profile.json");
    std::filesystem::remove(path / "slots");
    std::filesystem::remove(path);
}
int main() {
    SDL_SetMainReady();
    try {
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        test();
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr, "Live test: %s (%s)\n", e.what(), SDL_GetError());
        SDL_Quit();
        return 1;
    }
}
