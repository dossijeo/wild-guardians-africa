#include "session-owner.h"
#include <atomic>
#include <chrono>
#include <iostream>
#include <limits>
#include <thread>
using J = ResponseEffects::Json;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct Fake {
    int sends = 0;
    bool busy = false, closed = false, unconfirmed = false, wrong = false, never = false;
    bool partial = false;
    bool custom = false, marked = false;
    std::string reason = "loop-residue";
    double consumed = 0;
    J extra = J::object();
    J command;
    void send(std::string s) {
        check(!busy, "overlap");
        command = J::parse(s);
        busy = true;
        sends++;
    }
    bool poll(std::string &out) {
        if (!busy || never)
            return false;
        busy = false;
        J j = {{"money", sends}};
        if (command.at("action") == "advance") {
            auto id = command.at("requestId").get<int>();
            if (unconfirmed)
                j["advanceUnconfirmed"] = {{"requestId", id}};
            else
                j["advanceAck"] = {{"requestId", id + (wrong ? 1 : 0)},
                                   {"inputSecondsConsumed",
                                    custom ? J(consumed) : (partial ? J(.05) : command.at("seconds"))}};
            if (marked && j.contains("advanceAck"))
                j["advanceAck"]["inputStopReason"] = reason;
        } else
            j["save"] = "snapshot";
        j.update(extra);
        out = j.dump();
        return true;
    }
    void close() {
        closed = true;
        busy = false;
    }
};
static void drain(ResponseEffects &q) {
    auto b = q.take();
    check(bool(b), "missing batch");
    check(q.ack(b->session, b->sequence), "ack");
}
static void chapterBoundary(bool victory, int fault) {
    Fake t;
    VisualPublication v;
    ResponseEffects q;
    SessionOwner<Fake> o(t, v, q, 1);
    const int day = victory ? 101 : 11;
    t.partial = true;
    t.extra = {{"day", day}, {"hiring", !victory}, {"raid", false}, {"note",""},
               {"result", victory ? J("victory") : J(nullptr)},
               {"pauses", victory ? J::array() : J::array({"hiring"})}};
    o.step(.1);
    o.step(0, false);
    check(o.boundaryBlocked(), "missing boundary before chapter");
    uint64_t id = 0;
    auto command = [&](J input) {
        check(o.command(++id, input), "chapter command rejected");
        o.step(0);
        o.step(0, false);
    };
    const int act = victory ? 10 : 1;
    t.extra["pauses"].push_back("campaign-cinematic");
    if (fault == 1) t.extra["pauses"].push_back("unrelated");
    command({{"action", "cinematicStart"}, {"act", act}});
    check(o.boundaryBlocked(), "chapter start resumed clock");
    t.extra["pauses"] = victory ? J::array() : J::array({"hiring"});
    command({{"action", "cinematicFinish"}, {"act", act}});
    check(o.boundaryBlocked(), "chapter end resumed clock");
    if (victory) {
        t.extra["result"] = nullptr;
        t.extra["hiring"] = true;
        t.extra["pauses"] = J::array({"hiring"});
        if (fault == 2) t.extra["note"] = "unavailable";
        if (fault == 3) t.extra["day"] = day + 1;
        if (fault == 4) t.extra["pauses"].push_back("campaign-cinematic");
        command({{"action", "continuePostgame"}});
        check(o.boundaryBlocked(), "postgame bypassed hiring");
    }
    t.extra = {{"day", day}, {"hiring", false}, {"raid", false}, {"note", ""},
               {"result", nullptr}, {"pauses", J::array()}};
    command({{"action", "hire"}, {"crew", J::array({0, 0, 0, 0})}});
    check(o.boundaryBlocked() == (fault != 0), "invalid post-chapter resume");
    o.close();
}

// The simulation can finish planting before the HUD sees the hiring screen.
// Account for work already elapsed but never send time into a known pause.
static void initialHiring(bool manual) {
    Fake t;
    VisualPublication v;
    ResponseEffects q;
    SessionOwner<Fake> o(t, v, q, 1);
    check(o.command(1, {{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 0}}), "plant rejected");
    o.step(0);
    t.extra = {{"day", 1}, {"hiring", true}, {"raid", false}, {"result", nullptr},
               {"pauses", J::array({"hiring"})}, {"note", ""}};
    o.step(.08);
    check(t.sends == 1 && !o.pending(), "advanced into initial hiring before HUD pause");
    o.step(1);
    check(t.sends == 1 && std::abs(o.clockStatus().backlog - .08) < 1e-12, "charged hiring wait");
    if (manual) o.paused(true);
    check(o.command(2, {{"action", "hire"}, {"crew", J::array({1, 1, 1, 1})}}), "hire rejected");
    o.step(0);
    t.extra["hiring"] = false;
    t.extra["pauses"] = J::array();
    o.step(.5);
    if (manual) {
        check(t.sends == 2, "hiring bypassed manual pause");
        o.paused(false);
        o.step(0);
    }
    check(t.sends == 3 && t.command.at("action") == "advance" &&
          std::abs(t.command.at("seconds").get<double>() - .08) < 1e-12,
          "hiring did not resume once with the original debt");
}
static void lateRaid(bool raid, bool manual, double consumed, bool pause, bool switchSpeed) {
    Fake t;
    VisualPublication v;
    ResponseEffects q;
    SessionOwner<Fake> o(t, v, q, 1);
    t.extra = {{"idleField", true}, {"holdFastForward", false}, {"raid", false}, {"actors", J::array()}};
    o.automaticSpeed();
    o.step(.04);
    o.step(0, false);
    drain(q);
    if (manual) o.speed(5);
    o.step(.041); // 205 ms, 150 reserved, 55 already owed
    check(t.command.at("micros") == 150000, "fast dispatch");
    t.never = true;
    o.step(.120, false);
    if (pause) {
        o.paused(true);
        o.step(1., false);
        o.paused(false);
    }
    if (switchSpeed) o.speed(2);
    t.extra["raid"] = raid;
    t.extra["idleField"] = !raid;
    t.custom = true;
    t.consumed = consumed;
    t.never = false;
    o.step(.003, false);
    const int rate = raid && !manual ? 1 : 5;
    const double expected = .205 - consumed + .120 * rate + .003 * (switchSpeed ? 2 : rate);
    check(!o.pending() && std::abs(o.backlog()-expected) < 1e-12, "fast wait balance");
    check(o.clockStatus().speed == (switchSpeed ? 2 : rate), "wrong post-raid speed");
    o.step(0, false);
    check(std::abs(o.backlog()-expected) < 1e-12 && t.sends == 2, "double charge");
    o.close();
}

static void automaticSpeed() {
    Fake t;
    VisualPublication v;
    ResponseEffects q;
    SessionOwner<Fake> o(t, v, q, 1);
    auto publish = [&](bool idle, bool hold, int expected) {
        t.extra = {{"idleField", idle}, {"holdFastForward", hold}, {"raid",false}, {"actors",J::array()}};
        const auto sends = t.sends;
        const int before = o.clockStatus().speed;
        if (before == 5)
            o.observeField({{"speed",1},{"blocked",false},{"moving",false},{"visible",J::array()}});
        const int interval = before == 5 ? 20000 : 40000;
        o.step(interval / 1e6);
        check(t.sends == sends + 1 && t.command.at("micros") == interval * before, "wrong wall interval");
        if (before == 5) check(t.command.at("microView").at("speed") == 5, "stale field sample");
        o.step(0, false);
        check(!o.pending() && t.sends == sends + 1 && o.clockStatus().speed == expected,
              "extra input or stale clock speed");
        drain(q);
    };
    o.automaticSpeed();
    publish(true, false, 5);
    publish(true, true, 1);   // Ticket before the UI can consume this view.
    publish(true, false, 5);
    publish(false, false, 1); // Arrival/raid; stale speed control cannot override it.
    o.automaticSpeed();
    check(o.clockStatus().speed == 1, "stale automatic speed");
    o.speed(2);
    publish(true, false, 2);
    o.close();
}
static void authorityPause() {
    Fake t;
    VisualPublication v;
    ResponseEffects q;
    SessionOwner<Fake> o(t, v, q, 1);
    auto send = [&](int id, J command, J reply) {
        check(o.command(id, command), "command refused during authority pause");
        o.step(0);
        t.extra = std::move(reply);
        o.step(.05);
        drain(q);
    };
    send(1, {{"action", "cinematicStart"}, {"act", 1}}, {{"pauses", J::array({"campaign-cinematic"})}});
    check(t.sends == 1 && !o.pending(), "advanced into cinematic");
    send(2, {{"action", "save"}}, J::object());
    check(t.sends == 2 && !o.pending(), "partial reply released cinematic");
    send(3, {{"action", "cinematicFinish"}, {"act", 1}}, {{"pauses", J::array({"tutorial"})}});
    check(t.sends == 3 && !o.pending(), "advanced into tutorial");
    send(4, {{"action", "tutorialDismiss"}, {"messageId", "basic.work"}}, {{"pauses", J::array()}});
    check(t.sends == 5 && t.command.at("action") == "advance" &&
          std::abs(t.command.at("seconds").get<double>() - .05) < 1e-12, "invalid resumed time");
}
int main() {
    try {
        for (auto gate : {"waitingForCenter","waitingForFirstHire"})
        for (bool unpaid : {false,true}) for (double consumed : {0., .05, .15}) {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t,v,q,94);
            t.custom=true; t.consumed=consumed;
            t.extra={{"result",nullptr},{"pauses",J::array()},{"hiring",false},{"raid",false},
                     {gate,true}};
            o.step(.41);
            o.step(.2);
            drain(q);
            for (int i=0;i<5;++i) o.step(.15);
            check(t.sends==1 && o.clockStatus().backlog==0, "center wait leaked a tick");
            auto build=[&](uint64_t id,bool accepted) {
                t.extra[gate]=!accepted;
                t.extra["note"]=accepted?"":"rejected";
                check(o.command(id,{{"action","recommended"}}), "blocked center command");
                o.step(.1);
                o.step(.1);
                drain(q);
            };
            build(1,false);
            o.step(1);
            check(t.sends==2 && o.clockStatus().backlog==0, "rejected build resumed clock");
            o.paused(true);
            if (unpaid) {
                t.extra["hiring"]=true;
                t.extra["pauses"]=J::array({"hiring"});
            }
            build(2,true);
            o.step(.2);
            check(t.sends==3 && o.clockStatus().paused, "manual pause lost on center");
            o.paused(false);
            if (unpaid) {
                o.step(4);
                check(t.sends==3 && o.clockStatus().backlog==0, "advanced into deferred payroll");
                check(o.command(3,{{"action","hire"},{"crew",J::array({0,0,2,0})}}), "deferred payroll blocked");
                o.step(.1);
                t.extra["hiring"]=false;
                t.extra["pauses"]=J::array();
                o.step(.1);
                drain(q);
            }
            o.step(.04);
            check(t.sends==(unpaid?5:4) && t.command.at("seconds")==.04, "old debt after center");
            t.custom=false;
            o.step(0);
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t,v,q,71);
            J field={{"speed",1},{"blocked",false},{"moving",false},{"visible",J::array({"wheat"})}};
            auto completed=field;
            completed["completed"]="micro:17";
            o.observeField(std::move(completed));
            field["speed"]=5;
            field["visible"]=J::array({"tree"});
            o.observeField(field);
            field["completed"]="micro:17";
            o.step(.1);
            check(t.sends==1 && t.command.at("action")=="advance" && t.command.at("microView")==field,
                  "camera samples added commands or sent old target");
            o.step(0,false);
            o.step(.1);
            check(t.sends==2 && !t.command.contains("microView"),"repeated camera observation");
        }
        // A contradictory integer receipt must not commit or retry.
        for (auto count : {J(140000),J(140001),J(139999),J(.14),J(-1)}) {
            Fake t;
            t.extra={{"advanceAck",{{"requestId",1},{"inputMicrosConsumed",count},{"inputSecondsConsumed",.14}}}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t,v,q,70);
            o.step(.1400000000372529);
            check(t.command.at("micros")==140000 && t.command.at("seconds")==.14,"Edge packet");
            o.step(0);
            check(t.sends==1 && o.faulted()==(count!=140000),"integer receipt validation");
            o.close();
        }
        automaticSpeed();
        for (bool raid : {false,true})
            for (bool manual : {false,true})
                for (double consumed : {0., .025469, .15})
                    for (bool pause : {false,true})
                        for (bool change : {false,true})
                            lateRaid(raid,manual,consumed,pause,change);
        authorityPause();
        initialHiring(false);
        initialHiring(true);
        for (int fault = 0; fault <= 4; ++fault)
            chapterBoundary(true, fault);
        chapterBoundary(false, 0);
        chapterBoundary(false, 1);
        {
            Fake transport;
            VisualPublication visual;
            ResponseEffects events;
            SessionOwner<Fake> owner(transport, visual, events, 1);
            owner.step(.08);
            check(transport.sends == 1, "first advance");
            owner.step(.07, false);
            owner.paused(true);
            owner.step(1);
            check(transport.sends == 1 && !owner.pending() &&
                      std::abs(owner.clockStatus().backlog - .07) < 1e-12,
                  "pause turn sent a second advance or lost accrued time");
            owner.step(1, false);
            owner.paused(false);
            owner.step(0);
            check(transport.sends == 2 &&
                      std::abs(transport.command.at("seconds").get<double>() - .07) < 1e-12,
                  "resume changed accrued time");
            owner.step(0);
            owner.close();
        }

        {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 91);
            check(!o.restorePausedBoundary(.05), "restore without pause");
            o.paused(true);
            check(!o.restorePausedBoundary(-.05) &&
                      !o.restorePausedBoundary(std::numeric_limits<double>::infinity()) &&
                      !o.restorePausedBoundary(std::numeric_limits<double>::quiet_NaN()),
                  "invalid debt");
            check(o.restorePausedBoundary(.05) && !o.restorePausedBoundary(.05), "single transfer");
            o.speed(5);
            o.step(0);
            check(t.sends == 0 && o.boundaryBlocked() && std::abs(o.backlog() - .05) < 1e-14,
                  "paused transfer");
            o.paused(false);
            o.step(0);
            check(t.sends == 0 && o.boundaryBlocked(), "boundary requires explicit resume");
            o.resumeBoundary();
            o.step(0);
            check(t.sends == 1 && t.command.at("action") == "advance" &&
                      std::abs(t.command.at("seconds").get<double>() - .05) < 1e-14,
                  "unscaled debt transfer");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 92);
            o.paused(true);
            o.step(0);
            check(!o.restorePausedBoundary(.05), "transfer after step");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 93);
            check(o.acceptsCommand({{"action","harvest"},{"targetId","plant-1"}}) &&
                  !o.acceptsCommand({{"action","harvest"}}) &&
                  !o.acceptsCommand({{"action","harvest"},{"targetId",""}}) &&
                  !o.acceptsCommand({{"action","harvest"},{"targetId","plant-1"},{"money",100}}),
                  "harvest command schema");
            o.paused(true);
            check(!o.command(0, {{"action", "save"}}) && !o.restorePausedBoundary(.05),
                  "transfer after command attempt");
            o.close();
        }
        {
            Fake t;
            t.custom = true;
            t.marked = true;
            t.consumed = .14999999997281974;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 61);
            o.step(.15);
            o.paused(true);
            o.step(0);
            double rest = .15 - t.consumed;
            check(o.boundaryBlocked() && t.sends == 1 && std::abs(o.backlog() - rest) < 1e-14,
                  "paused certified debt");
            o.step(1);
            check(t.sends == 1 && o.boundaryBlocked(), "advanced during local pause");
            o.speed(2);
            o.paused(false);
            check(!o.boundaryBlocked(), "explicit local resume lost certified residue");
            o.paused(false);
            o.step(.016);
            check(t.sends == 2 && t.command.at("micros") == 32000 && o.backlog() == rest,
                  "resume doubled or lost debt after speed change");
            o.close();
        }
        {
            Fake t;
            t.custom = true;
            t.marked = true;
            t.consumed = .14999999997281974;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 62);
            o.step(.15);
            o.step(0);
            check(!o.boundaryBlocked(), "normal certified continuation");
            o.paused(true);
            o.step(.5);
            check(t.sends == 1, "pause after receipt");
            o.paused(false);
            o.step(.032);
            check(t.sends == 2, "resume after receipt");
            o.close();
        }
        {
            Fake t;
            t.custom = t.marked = true;
            t.consumed = .14999999997281974;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 69);
            o.step(.15);
            check(o.save(), "save during unpaused advance");
            o.step(0);
            check(!o.boundaryBlocked() && t.sends == 2 && t.command.at("action") == "save",
                  "queued save stranded unpaused clock");
            o.step(.05);
            check(t.sends == 3 && t.command.at("action") == "advance" &&
                      t.command.at("micros") == 50000 && o.backlog() == .15 - t.consumed,
                  "lost credit after unpaused save");
            o.close();
        }
        for (int mode = 0; mode < 5; mode++) {
            Fake t;
            t.custom = true;
            t.marked = true;
            t.consumed = .14999999997281974;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            if (mode == 0)
                t.marked = false;
            if (mode == 1)
                t.consumed = .10;
            if (mode == 2)
                t.extra["pauses"] = J::array({"hiring"});
            if (mode == 3)
                t.extra["raid"] = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 70 + mode);
            o.step(.15);
            o.paused(true);
            if (mode == 4)
                check(o.save(), "queued mutation before receipt");
            o.step(0);
            check(o.boundaryBlocked(), "invalid or changed-state certificate unblocked");
            o.paused(false);
            check(o.boundaryBlocked(), "uncertified debt resumed on local unpause");
            o.close();
        }
        {
            Fake t;
            t.custom = true;
            t.marked = true;
            t.consumed = .14999999997281974;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 80);
            o.step(.15);
            o.paused(true);
            o.step(0);
            check(o.boundaryBlocked(), "certificate pending");
            check(o.save(), "queue intervening command");
            o.paused(false);
            check(o.boundaryBlocked(), "intervening command failed to invalidate certificate");
            o.step(0);
            check(t.sends == 2 && t.command.at("action") == "save", "queued command priority");
            o.step(0);
            check(o.boundaryBlocked(), "command reply released boundary");
            o.close();
        }
        {
            Fake t;
            t.unconfirmed = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 81);
            o.step(.15);
            o.paused(true);
            o.step(0);
            o.paused(false);
            check(o.faulted() && o.state() == SessionOwner<Fake>::State::Unknown && t.sends == 1,
                  "unknown resumed");
            o.close();
        }
        {
            Fake t;
            t.custom = true;
            t.marked = true;
            t.consumed = .14999999997281974;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 82);
            o.step(.15);
            o.paused(true);
            o.step(0);
            o.close();
            o.paused(false);
            o.step(1);
            check(o.boundaryBlocked() && t.sends == 1, "closed certificate resumed");
        }
        {
            Fake t;
            t.custom = true;
            t.marked = true;
            t.consumed = .14999999997281974;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 30);
            o.step(.15);
            check(t.sends == 1, "residue first request");
            o.speed(2);
            o.step(.05);
            // A sub-microsecond residue survives even across changes of speed.
            const double remainder = .15 - t.consumed;
            check(!o.boundaryBlocked() && t.sends == 2 && t.command.at("seconds") == .1 &&
                      .1 + o.backlog() == .1 + remainder && o.backlog() > 0,
                  "certified residue debt or speed change");
            auto b = q.take();
            check(bool(b), "receipt event");
            bool reason = false;
            for (auto &e : b->events)
                if (e.at("type") == "advanceAck")
                    reason = e.at("value").at("inputStopReason") == "loop-residue";
            check(reason && q.ack(30, b->sequence), "reason preserved");
            t.custom = t.marked = false;
            o.step(.055);
            check(!o.boundaryBlocked() && t.sends == 3 && o.backlog() == remainder &&
                      t.command.at("seconds") == .11 && t.command.at("micros") == 110000,
                  "certified residue not carried into the next usable frame");
            o.speed(1);
            o.step(.032001 - remainder + 1e-12);
            check(t.sends == 4 && t.command.at("micros") == 32001 && o.backlog() < 2e-12,
                  "fraction failed to become a whole tick");
            o.close();
        }
        {
            // A migrated save can enter a raid at the very start of a packet.
            // Trust only a single transition certified by both clocks and views.
            for (int mode = 0; mode < 7; ++mode) {
                Fake t;
                t.extra = {{"pauses", J::array()}, {"hiring", false}, {"result", nullptr},
                           {"elapsed", 55.}, {"raid", mode == 1}};
                VisualPublication v;
                ResponseEffects q;
                SessionOwner<Fake> o(t, v, q, 180 + mode);
                o.step(.04);
                o.step(0);
                o.step(.032);
                const auto id = t.command.at("requestId");
                t.extra["raid"] = mode != 2;
                t.extra["advanceAck"] = {{"requestId", id}, {"inputSecondsConsumed", 0.},
                                         {"inputMicrosConsumed", 0}, {"inputStopReason", "raid-entry"}};
                if (mode == 3) t.extra["elapsed"] = 55.000001;
                if (mode == 4) t.extra["advanceAck"].erase("inputMicrosConsumed");
                if (mode == 5) t.extra["pauses"].push_back("hiring");
                if (mode == 6) t.extra["advanceAck"]["inputStopReason"] = "raid-transition";
                o.step(0);
                if (mode == 0) {
                    check(t.sends == 3 && t.command.at("micros") == 32000, "lost whole entry packet");
                    t.extra["advanceAck"]["requestId"] = t.command.at("requestId");
                    o.step(0);
                }
                check(t.sends == (mode ? 2 : 3) && o.boundaryBlocked() &&
                      std::abs(o.backlog() - .032) < 1e-12, "invalid or repeated entry released debt");
                o.close();
            }
        }
        {
            // The native simulation presents a contact before spending the rest
            // of the frame. Only a confirmed cut can release that debt.
            for (int mode = 0; mode < 9; ++mode) {
                Fake t;
                t.custom = t.marked = true;
                t.reason = "raid-transition";
                t.consumed = mode == 3 ? 0. : .04;
                t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", mode != 1}, {"result", nullptr}};
                if (mode == 4) t.extra["pauses"] = J::array({"tutorial-action"});
                if (mode == 5) t.extra["hiring"] = true;
                if (mode == 6) t.extra["result"] = "defeat";
                if (mode == 7) t.extra.erase("raid");
                if (mode == 8) t.extra["raid"] = "true";
                VisualPublication v;
                ResponseEffects q;
                SessionOwner<Fake> o(t, v, q, 120 + mode);
                o.step(.15);
                if (mode == 2) o.paused(true);
                o.step(0);
                if (mode >= 2) check(t.sends == 1 && o.boundaryBlocked(), "raid overrode pause");
                if (mode == 2) {
                    o.paused(false);
                    o.step(0);
                }
                if (mode <= 2)
                    check(t.sends == 2 && !o.boundaryBlocked() &&
                          std::abs(t.command.at("seconds").get<double>() - .11) < 1e-14,
                          "lost time after raid publication");
                o.close();
            }
        }
        {
            // These replies must not cause automatic boundary resumption.
            for (int mode = 0; mode < 12; mode++) {
                Fake t;
                t.custom = true;
                t.marked = true;
                t.consumed = .14999999997281974;
                t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
                if (mode == 0)
                    t.marked = false;
                if (mode == 1)
                    t.consumed = .10;
                if (mode == 2)
                    t.extra["pauses"] = J::array({"menu"});
                if (mode == 3)
                    t.extra["hiring"] = true;
                if (mode == 4)
                    t.extra["result"] = "victory";
                if (mode == 5)
                    t.extra.erase("pauses");
                if (mode == 6)
                    t.extra["hiring"] = "false";
                if (mode == 8)
                    t.reason = "other";
                if (mode == 9)
                    t.consumed = .1499999989;
                if (mode == 10)
                    t.extra["raid"] = true;
                if (mode == 11)
                    t.extra.erase("raid");
                VisualPublication v;
                ResponseEffects q;
                SessionOwner<Fake> o(t, v, q, 40 + mode);
                o.step(.15);
                if (mode == 7)
                    o.paused(true);
                o.step(0);
                check(o.boundaryBlocked() && t.sends == 1, "uncertified or paused remainder resumed");
                o.step(.1);
                check(t.sends == 1, "blocked remainder resent");
                o.close();
            }
        }
        {
            Fake t;
            t.unconfirmed = true;
            t.marked = true;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 50);
            o.step(.15);
            o.step(0);
            check(o.state() == SessionOwner<Fake>::State::Unknown && o.faulted(), "unknown residue");
            o.step(1);
            check(t.sends == 1, "unknown retried");
            o.close();
        }
        for (int mode = 0; mode < 2; mode++) {
            Fake t;
            t.custom = true;
            t.marked = true;
            t.consumed = mode ? .151 : .14999999997281974;
            t.wrong = mode == 0;
            t.extra = {{"pauses", J::array()}, {"hiring", false}, {"raid", false}, {"result", nullptr}};
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 51 + mode);
            o.step(.15);
            o.step(0);
            check(o.state() == SessionOwner<Fake>::State::Unknown && o.faulted(), "invalid marked ack");
            o.step(1);
            check(t.sends == 1, "invalid ack retried");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(2, 8192);
            SessionOwner<Fake> o(t, v, q, 20);
            o.paused(true);
            check(!o.command(1, {{"action", "advance"}, {"seconds", 1}}) &&
                      !o.command(1, {{"action", "save"}, {"requestId", 44}}) &&
                      !o.command(1, {{"action", "start"}}),
                  "forbidden envelope");
            check(!o.command(1, {{"action", "hire"}}) &&
                      !o.command(1, {{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 8}}) &&
                      !o.command(1, {{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 0}, {"keepPlanting", 1}}) &&
                      !o.command(1, {{"action", "openInitialHiring"}, {"day", 1}}) &&
                      !o.command(1, {{"action", "tutorialDismiss"}}) &&
                      !o.command(1, {{"action", "cinematicStart"}, {"act", 0}}) &&
                      !o.command(1, {{"action", "cinematicStart"}, {"act", 1.5}}) &&
                      !o.command(1, {{"action", "cinematicFinish"}, {"act", 11}}) &&
                      !o.command(1, {{"action", "continuePostgame"}, {"act", 1}}),
                  "malformed input");
            J commands = J::array({J{{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 0}},
                                   J{{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 0}, {"keepPlanting", true}},
                                   J{{"action", "openInitialHiring"}},
                                   J{{"action", "hire"}, {"crew", J::array({1, 0, 0, 1})}},
                                   J{{"action", "recommended"}},
                                   J{{"action", "cinematicStart"}, {"act", 1}},
                                   J{{"action", "cinematicFinish"}, {"act", 10}},
                                   J{{"action", "continuePostgame"}},
                                   J{{"action", "tutorialDismiss"}, {"messageId", "basic"}},
                                   J{{"action", "tutorialSkip"},
                                     {"messageId", "basic.introduction"},
                                     {"variant", ""},
                                     {"automatic", false}},
                                   J{{"action", "save"}}});
            for (uint64_t id = 1; id <= commands.size(); ++id) {
                check(o.command(id, commands.at(id - 1)), "command accepted");
                check(!o.command(id, commands.at(id - 1)), "queue bounded");
                o.step(0);
                o.step(0);
                auto b = q.take();
                check(b && b->requestId == "cmd:" + std::to_string(id) &&
                          b->action == commands.at(id - 1).at("action"),
                      "command identity");
                check(q.ack(20, b->sequence), "command ack");
            }
            check(!o.command(commands.size(), {{"action", "save"}}), "stale command id");
            o.close();
        }
        {
            Fake t;
            t.never = true;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            SessionOwner<Fake> o(t, v, q, 21);
            o.paused(true);
            check(o.command(1, {{"action", "plant"}, {"x", 1}, {"z", 2}, {"crop", 0}}), "first command");
            o.step(0);
            check(t.sends == 1 && o.command(2, {{"action", "hire"}, {"crew", J::array({1, 0, 0, 1})}}),
                  "queued behind slow reply");
            o.close();
            auto first = q.take();
            check(first && first->requestId == "cmd:1" &&
                      first->events.at(0).at("value") == "session-outcome-unknown",
                  "inflight identity");
            o.flush();
            check(o.state() == SessionOwner<Fake>::State::Closing, "must wait for effect ack");
            check(q.ack(21, first->sequence), "first ack");
            o.flush();
            auto second = q.take();
            check(second && second->requestId == "cmd:2" &&
                      second->events.at(0).at("value") == "session-closed-before-send",
                  "queued cancellation");
            check(q.ack(21, second->sequence), "second ack");
            o.flush();
            auto end = q.take();
            check(end && end->action == "sessionClose" && end->events.at(0).at("value") == "unknown" &&
                      t.sends == 1,
                  "terminal and no retry");
            check(q.ack(21, end->sequence), "terminal ack");
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            SessionOwner<Fake> o(t, v, q, 1);
            o.speed(5);
            o.step(.04);
            check(t.sends == 1, "first advance");
            o.step(.04);
            check(t.sends == 2, "second advance");
            o.step(.04);
            check(o.hasLocalReply() && t.sends == 2, "full must retain reply");
            check(o.save(), "queue save");
            o.step(.04);
            check(t.sends == 2, "no resend while full");
            drain(q);
            o.step(0);
            check(t.sends == 3 && t.command.at("action") == "save", "priority");
            o.step(0);
            check(o.hasLocalReply(), "save blocked");
            drain(q);
            o.step(0);
            auto b = q.take();
            check(bool(b), "save batch");
            bool saved = false;
            for (auto &e : b->events)
                if (e.at("type") == "save")
                    saved = true;
            check(saved && q.ack(1, b->sequence), "save delivery");
            o.close();
            check(t.closed, "close");
        }
        {
            Fake t;
            t.partial = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 7);
            bool rejected = false;
            std::thread wrong([&] {
                try {
                    o.step(1);
                } catch (const std::logic_error &) {
                    rejected = true;
                }
            });
            wrong.join();
            check(rejected && t.sends == 0, "foreign thread used pipe");
            o.step(.15);
            o.step(0);
            o.step(10);
            check(o.boundaryBlocked() && std::abs(o.backlog() - .10) < 1e-10 && t.sends == 1,
                  "boundary debt");
            o.resumeBoundary();
            o.step(0);
            check(t.sends == 2 && std::abs(t.command.at("seconds").get<double>() - .10) < 1e-10,
                  "resume remainder");
            check(o.save(), "queued before close");
            o.close();
            drain(q);
            auto cancelled = q.take();
            check(cancelled && cancelled->action == "save" &&
                      cancelled->events.at(0).at("value") == "session-closed-before-send" && q.ack(7, 2),
                  "silent cancellation");
            auto terminal = q.take();
            check(terminal && terminal->events.at(0).at("value") == "unknown" && t.sends == 2 && q.ack(7, 3),
                  "uncertain advance at close");
        }
        {
            Fake t;
            t.unconfirmed = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 2);
            o.step(.04);
            o.step(.04);
            check(o.state() == SessionOwner<Fake>::State::Unknown && o.faulted(), "unknown must stop");
            int n = t.sends;
            o.step(10);
            check(t.sends == n, "unknown retried");
            o.close();
        }
        {
            Fake t;
            VisualPublication v;
            ResponseEffects q(1, 8192);
            SessionOwner<Fake> o(t, v, q, 6);
            o.step(.04);
            o.step(.04);
            o.step(.04);
            check(o.hasLocalReply(), "retained before close");
            auto raw = o.retainedReply();
            o.close();
            check(!raw.empty() && o.retainedReply() == raw, "reply lost on close");
            drain(q);
            o.flush();
            check(!o.hasLocalReply() && o.state() == SessionOwner<Fake>::State::Closing,
                  "local flush after close");
            drain(q);
            o.flush();
            o.flush();
            auto terminal = q.take();
            check(terminal && terminal->action == "sessionClose" && terminal->sequence == 3 &&
                      terminal->events.at(0).at("value") == "normal",
                  "ordered close");
            check(q.ack(6, 3) && q.pending() == 0 && o.state() == SessionOwner<Fake>::State::Closed,
                  "closed once");
        }
        {
            Fake t;
            t.wrong = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 3);
            o.step(.04);
            o.step(.04);
            check(o.state() == SessionOwner<Fake>::State::Unknown && o.hasLocalReply(), "wrong ack");
            o.close();
        }
        {
            Fake t;
            t.never = true;
            VisualPublication v;
            ResponseEffects q;
            SessionOwner<Fake> o(t, v, q, 4);
            o.step(.04);
            o.close();
            check(o.faulted() && t.closed && t.sends == 1, "close unknown");
            auto terminal = q.take();
            check(terminal && terminal->events.at(0).at("value") == "unknown", "unknown terminal");
        }
        {
            VisualPublication v;
            ResponseEffects q(1, 8192);
            std::atomic<bool> done{false}, bad{false};
            std::thread consumer([&] {
                while (!done) {
                    if (auto b = q.take()) {
                        std::this_thread::sleep_for(std::chrono::milliseconds(3));
                        if (!q.ack(b->session, b->sequence))
                            bad = true;
                    } else
                        std::this_thread::sleep_for(std::chrono::milliseconds(1));
                }
            });
            std::thread owner([&] {
                try {
                    Fake t;
                    SessionOwner<Fake> o(t, v, q, 5);
                    for (int i = 0; i < 100; i++) {
                        o.step(.005);
                        std::this_thread::sleep_for(std::chrono::milliseconds(1));
                    }
                    if (o.state() != SessionOwner<Fake>::State::Running)
                        bad = true;
                    o.close();
                    while (o.state() == SessionOwner<Fake>::State::Closing) {
                        o.flush();
                        std::this_thread::yield();
                    }
                } catch (...) {
                    bad = true;
                }
                done = true;
            });
            owner.join();
            consumer.join();
            while (q.pending())
                drain(q);
            check(!bad && bool(v.read(5)), "slow reader");
        }
        std::cout << "PASS: ack, priority, full, unknown, close, slow consumer\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
