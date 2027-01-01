#pragma once
#include "session-clock.h"
#include "campaign/micro-input.h"
#include "attack-view.h"
#include "field-speed.h"
#include "visual-publication.h"
#include "response-effects.h"
#include <cmath>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <thread>
#include <type_traits>
#include <utility>

// Construct and call every method on the session's dedicated owner thread.
// Transport must expose nonblocking send(string), poll(string&) and bounded close().
// The UI exchanges commands with that thread separately; it never touches transport.
template <class Transport> class SessionOwner {
  public:
    using Json = ResponseEffects::Json;
    struct InputTotals {
        uint64_t count = 0, lastRequestId = 0;
        double consumed = 0, lastConsumed = 0;
    };
    enum class State { Running, Unknown, Closing, Closed };
    struct ClockStatus {
        bool paused = false, boundaryBlocked = false, transportPending = false, replyRetained = false,
             unknown = false;
        double backlog = 0, reservedAdvance = 0;
        int speed = 1;
        InputTotals inputs{};
#ifdef WILD_VALIDATE_THREAD_CLOCK
        bool saveQueuedDuringAdvance = false;
#endif
    };
    SessionOwner(Transport &t, VisualPublication &v, ResponseEffects &e, uint64_t session)
        : transport_(t), visual_(v), effects_(e), session_(session), owner_(std::this_thread::get_id()) {
        if (!visual_.begin(session_))
            throw std::runtime_error("visual session begin rejected");
        if (!effects_.begin(session_)) {
            visual_.close(session_);
            throw std::runtime_error("effects session begin rejected");
        }
    }
    SessionOwner(const SessionOwner &) = delete;
    SessionOwner &operator=(const SessionOwner &) = delete;
    // Before any normal command, on the transport owner thread only.
    bool startCampaign(const Json &request) {
        checkThread();
        if (startupCaptureFailed_)
            throw std::runtime_error("start frame capture failed");
        if (startupDone_)
            return true;
        if (!startupSent_) {
            if (touched_ || !request.is_object() || request.value("action", "") != "start")
                throw std::invalid_argument("invalid campaign start");
            touched_ = true;
            transport_.send(request.dump());
            startupSent_ = true;
        }
        if (!startupReply_) {
            std::string raw;
            if (!transport_.poll(raw))
                return false;
            startupReply_ = Json::parse(raw);
            try {
                startupBody_ = capture(*startupReply_);
            } catch (...) {
                startupCaptureFailed_ = true;
                throw;
            }
        }
        if (!startupReply_->is_object())
            throw std::runtime_error("invalid start response");
        auto status = effects_.submit(session_, sequence_ + 1, "start", "start", *startupReply_);
        if (status == ResponseEffects::Status::full)
            return false;
        if (status != ResponseEffects::Status::accepted)
            throw std::runtime_error("start effects rejected");
        ++sequence_;
        if (startupReply_->contains("error"))
            throw std::runtime_error(startupReply_->at("error").get<std::string>());
        Json view = std::move(*startupReply_);
        if (!publishView(view, startupBody_))
            throw std::runtime_error("start visual rejected");
        if (waitingForSetup_) {
            clock_.discardUnspentTime();
            clock_.resumeBoundary();
        }
        startupReply_.reset();
        startupBody_.reset();
        startupDone_ = true;
        return true;
    }
    InputTotals inputTotals() const {
        checkThread();
        return inputTotals_;
    }
    bool boundaryBlocked() const {
        checkThread();
        return clock_.boundaryBlocked();
    }
    // Call once on a new owner after pausing and before any step or command.
    bool restorePausedBoundary(double debt) {
        checkThread();
        if (state_ != State::Running || touched_)
            return false;
        return clock_.restorePausedBoundary(debt);
    }
    // Called only by the owner thread; values are copied, not shared references.
    ClockStatus clockStatus() const {
        checkThread();
        return {clock_.paused(),
                clock_.boundaryBlocked(),
                state_ == State::Running && clock_.pending() && !local_,
                local_.has_value(),
                clock_.faulted() || state_ == State::Unknown,
                clock_.backlog(),
                clock_.pending() && action_ == "advance" ? sentSeconds_ : 0,
                clock_.speed(),
                inputTotals_
#ifdef WILD_VALIDATE_THREAD_CLOCK
                ,
                saveQueuedDuringAdvance_
#endif
        };
    }
    void resumeBoundary() {
        checkThread();
        touched_ = true;
        pausedResidue_ = false;
        hiringBoundaryDay_.reset();
        victoryBoundaryDay_.reset();
        clock_.resumeBoundary();
    }
    void speed(int n) {
        checkThread();
        clock_.setSpeed(n);
        automatic_ = false;
    }
    void automaticSpeed() {
        checkThread();
        automatic_ = true;
        clock_.setSpeed(fastForwardAllowed_ ? 5 : 1);
    }
    void paused(bool p) {
        checkThread();
        const bool wasPaused = clock_.paused();
        clock_.setPaused(p);
        if (wasPaused && !p && pausedResidue_ && state_ == State::Running && !clock_.pending() &&
            !queuedCommand_ && clock_.boundaryBlocked()) {
            pausedResidue_ = false;
            clock_.resumeBoundary();
        }
    }
    bool save() {
        checkThread();
        touched_ = true;
        if (state_ != State::Running || queuedCommand_)
            return false;
        if (!clock_.queueCommand())
            return false;
        pausedResidue_ = false;
        queuedCommand_ = Json{{"action", "save"}};
        queuedIdentity_.clear(); // Preserve the existing automatic ID for save().
        return true;
    }
    // IDs are session-local and strictly increasing. The envelope is private:
    // caller input can never set a transport requestId or an acknowledgement.
    bool command(uint64_t id, const Json &input) {
        checkThread();
        touched_ = true;
        if (state_ != State::Running || queuedCommand_ || !id || id <= lastCommandId_ || !validCommand(input))
            return false;
        if (!clock_.queueCommand())
            return false;
        pausedResidue_ = false;
#ifdef WILD_VALIDATE_THREAD_CLOCK
        // Read-only witness: observed on the owner thread, not a sampled guess.
        if (input.at("action") == "save" && clock_.pending() && action_ == "advance" && !local_)
            saveQueuedDuringAdvance_ = true;
#endif
        queuedCommand_ = input;
        queuedIdentity_ = "cmd:" + std::to_string(id);
        lastCommandId_ = id;
        return true;
    }
    static bool acceptsCommand(const Json &input) { return validCommand(input); }
    bool hasQueuedCommand() const {
        checkThread();
        return queuedCommand_.has_value();
    }
    // Transfer a previously admitted mailbox entry before close, even if the
    // current transport outcome has just become unknown. Never sends it.
    bool cancelReserved(uint64_t id, const Json &input) {
        checkThread();
        touched_ = true;
        if ((state_ != State::Running && state_ != State::Unknown) || queuedCommand_ || !id ||
            id <= lastCommandId_ || !validCommand(input))
            return false;
        pausedResidue_ = false;
        queuedCommand_ = input;
        queuedIdentity_ = "cmd:" + std::to_string(id);
        lastCommandId_ = id;
        return true;
    }
    bool cancelLegacyReserved() {
        checkThread();
        touched_ = true;
        if ((state_ != State::Running && state_ != State::Unknown) || queuedCommand_)
            return false;
        pausedResidue_ = false;
        queuedCommand_ = Json{{"action", "save"}};
        queuedIdentity_.clear();
        return true;
    }
    // On the simulation thread. A replacement supersedes an observation
    // that did not cross the transport yet, never an ordered command.
    void observeField(Json view) {
        checkThread();
        wild::campaign::micro::queueObservation(field_,std::move(view));
    }
    // A control observed at the beginning of a turn applies after accounting
    // for the elapsed interval. Drain the pipe but reserve no new advance in that turn.
    void step(double dt, bool allowAdvance = true) {
        step(dt, allowAdvance, [](auto take) { return take(); });
    }
    template <class Reserve> void step(double dt, bool allowAdvance, Reserve reserve) {
        checkThread();
        touched_ = true;
        if (state_ != State::Running)
            return;
        try {
            const double wall = clock_.boundaryBlocked() || authorityWaiting_ ? 0 : dt;
            clock_.frame(wall);
            if (raidWait_) {
                raidWait_->setPaused(clock_.paused());
                raidWait_->setSpeed(automatic_ && clock_.speed() == 5 ? 1 : clock_.speed());
                raidWait_->frame(wall);
            }
            drainInFlight();
            if (state_ != State::Running || local_ || clock_.pending())
                return;
            if ((!allowAdvance || authorityWaiting_) && !clock_.commandQueued())
                return;
            auto next = reserve([&] { return clock_.take(); });
            if (next.kind == SessionClock::Kind::None)
                return;
            ++requestId_;
            // The interval that submitted the advance is already accounted
            // for. From this point the raid may have started on the worker.
            // Keep a second balance only for the automatic idle-to-raid case.
            raidWait_.reset();
            if (next.kind == SessionClock::Kind::Advance && automatic_ && clock_.speed() == 5)
                raidWait_ = clock_;
            sentMicros_ = next.micros;
            sentSeconds_ = next.seconds;
            action_ = next.kind == SessionClock::Kind::Advance
                          ? "advance"
                          : queuedCommand_->at("action").get<std::string>();
            Json request = action_ == "advance" ? Json{{"action", "advance"}} : *queuedCommand_;
            effectIdentity_ = action_ == "advance" || queuedIdentity_.empty() ? std::to_string(requestId_)
                                                                              : queuedIdentity_;
            if (action_ == "advance") {
                request["seconds"] = sentSeconds_;
                request["micros"] = sentMicros_;
                request["requestId"] = requestId_;
                if (field_) {
                    // The last camera sample may predate a ticket or raid.
                    if (automatic_ && field_->contains("speed")) field_->at("speed") = clock_.speed();
                    request["microView"]=std::move(*field_);
                    field_.reset();
                }
            } else {
                queuedCommand_.reset();
                queuedIdentity_.clear();
                commandInFlight_ = true;
            }
            transport_.send(request.dump());
        } catch (...) {
            unknown();
        }
    }
    // Poll only the already submitted operation; do not account time, send a
    // queued command or reserve another advance. Retained replies wait for space.
    void drainInFlight() {
        checkThread();
        if (state_ != State::Running)
            return;
        try {
            if (local_) {
                flush();
                if (local_ || state_ != State::Running)
                    return;
            }
            if (clock_.pending()) {
                std::string raw;
                if (!transport_.poll(raw))
                    return;
                raw_ = std::move(raw);
                local_ = Json::parse(raw_);
                localBody_ = capture(*local_);
                flush();
            }
        } catch (...) {
            unknown();
        }
    }
    // Retry local queue admission only. Never resend an uncertain request.
    void flush() {
        checkThread();
        if (state_ == State::Unknown || state_ == State::Closed)
            return;
        if (!local_) {
            if (state_ == State::Closing)
                finish();
            return;
        }
        try {
            bool bad = local_->contains("error");
            bool resumeResidue = false, resumeHiring = false;
            double applied = 0;
            SessionClock::Tick confirmed = -1;
            if (action_ == "advance" && !bad) {
                if (local_->contains("advanceUnconfirmed") || !local_->contains("advanceAck"))
                    bad = true;
                else {
                    const auto &ack = local_->at("advanceAck");
                    if (!ack.at("requestId").is_number_integer() ||
                        ack.at("requestId").get<uint64_t>() != requestId_)
                        bad = true;
                    else {
                        applied = ack.at("inputSecondsConsumed").get<double>();
                        if (!std::isfinite(applied) || applied < 0 || applied > sentSeconds_)
                            bad = true;
                        if (!bad && ack.contains("inputMicrosConsumed")) {
                            const auto &amount = ack.at("inputMicrosConsumed");
                            if (!amount.is_number_integer() || amount < 0 || amount > sentMicros_)
                                bad = true;
                            else {
                                confirmed = amount.get<SessionClock::Tick>();
                                if (wild::simtime::seconds(confirmed) != applied) bad = true;
                            }
                        }
                        if (!bad && applied < sentSeconds_ && ack.contains("inputStopReason")) {
                            const auto &reason = ack.at("inputStopReason");
                            // A physical contact may leave the raid active. Only a
                            // rounding residue requires a peaceful view and a tiny remainder.
                            const bool running = local_->contains("pauses") && local_->at("pauses").is_array() &&
                                local_->at("pauses").empty() && local_->contains("hiring") &&
                                local_->at("hiring").is_boolean() && !local_->at("hiring").get<bool>() &&
                                local_->contains("raid") && local_->at("raid").is_boolean() &&
                                local_->contains("result") && local_->at("result").is_null();
                            // A zero receipt can release debt exactly once, when two
                            // consecutive views prove entry at the same clock tick.
                            if (applied == 0) {
                                resumeResidue = running && confirmed == 0 && reason == "raid-entry" &&
                                    peacefulElapsed_ && local_->at("raid").get<bool>() &&
                                    local_->contains("elapsed") && local_->at("elapsed") == *peacefulElapsed_;
                            } else {
                                resumeResidue = running && (reason == "raid-transition" ||
                                    (reason == "loop-residue" && sentSeconds_ - applied <= 1e-9 &&
                                     !local_->at("raid").get<bool>()));
                            }
                        }
                    }
                }
            }
            // A malformed acknowledgement is preserved for diagnosis, not published as success.
            if (bad && action_ == "advance" && !local_->contains("error") &&
                !local_->contains("advanceUnconfirmed")) {
                unknown();
                return;
            }
            // The replaceable view cannot carry save data, cues or command results.
            // Guide is an observation: do not replay unrelated snapshot effects.
            Json observation;
            const Json *effectReply = &*local_;
            if (action_ == "tutorialGuide") {
                observation = Json::object();
                if (local_->contains("error"))
                    observation["error"] = local_->at("error");
                else if (local_->contains("guide"))
                    observation["guide"] = local_->at("guide");
                else {
                    unknown();
                    return;
                }
                effectReply = &observation;
            }
            const bool fullAdvance = !bad && action_ == "advance" && applied == sentSeconds_ &&
                                     local_->contains("advanceAck") &&
                                     !local_->at("advanceAck").contains("inputStopReason");
            auto status =
                effects_.submit(session_, sequence_ + 1, effectIdentity_, action_, *effectReply, fullAdvance);
            if (status == ResponseEffects::Status::full)
                return;
            if (status != ResponseEffects::Status::accepted) {
                unknown();
                return;
            }
            ++sequence_;
            if (!bad && action_ == "advance") {
                // A partial advance can end at ordinary hiring or at the final victory.
                hiringBoundaryDay_ =
                    applied > 0 && applied < sentSeconds_ ? hiringDay(*local_) : std::nullopt;
                victoryBoundaryDay_ =
                    applied > 0 && applied < sentSeconds_ ? victoryDay(*local_) : std::nullopt;
            } else if (!bad && hiringBoundaryDay_) {
                const auto day = *hiringBoundaryDay_;
                if (action_ == "hire" && hiringAccepted(*local_, day)) {
                    resumeHiring = true;
                    hiringBoundaryDay_.reset();
                } else if (hiringDay(*local_, true) != hiringBoundaryDay_) {
                    // A chapter can temporarily add campaign-cinematic to hiring.
                    // A change of day, another pause, or missing fields loses the witness.
                    hiringBoundaryDay_.reset();
                }
            }
            if (!bad && action_ != "advance" && victoryBoundaryDay_) {
                const auto day = *victoryBoundaryDay_;
                if (action_ == "continuePostgame" && hiringDay(*local_) == victoryBoundaryDay_ &&
                    local_->contains("note") && local_->at("note") == "") {
                    hiringBoundaryDay_ = day;
                    victoryBoundaryDay_.reset();
                } else if (victoryDay(*local_, true) != victoryBoundaryDay_) {
                    victoryBoundaryDay_.reset();
                }
            }
            if (action_ != "advance")
                commandInFlight_ = false;
            Json view = std::move(*local_);
            local_.reset();
            raw_.clear();
            if (!bad && action_ == "tutorialGuide") {
                localBody_.reset();
                clock_.completeCommand();
            } else if (!bad) {
                if (!publishView(view, localBody_)) {
                    unknown();
                    return;
                }
                localBody_.reset();
                if (action_ == "advance") {
                    if (raidWait_ && view.contains("raid") && view.at("raid") == true)
                        clock_.settleWait(*raidWait_);
                    raidWait_.reset();
                    if (confirmed >= 0) clock_.confirmMicros(confirmed);
                    else clock_.completeAdvance(applied);
                    ++inputTotals_.count;
                    inputTotals_.lastRequestId = requestId_;
                    inputTotals_.lastConsumed = applied;
                    inputTotals_.consumed += applied;
                    if (resumeResidue && state_ == State::Running) {
                        // Only a deferred resume can outlive an intervening command.
                        // Otherwise release now and keep queued input ahead of advances.
                        if (clock_.paused())
                            pausedResidue_ = !queuedCommand_;
                        else
                            clock_.resumeBoundary();
                    }
                } else {
                    clock_.completeCommand();
                    // Release only the hiring gate. SessionClock still honors manual
                    // pause and gives queued commands priority over the remaining debt.
                    if (resumeHiring && state_ == State::Running && clock_.boundaryBlocked())
                        clock_.resumeBoundary();
                }
                if (waitingForSetup_) {
                    // This stop supersedes even a partially consumed tick.
                    // The view gate below still admits build, guide and save.
                    clock_.discardUnspentTime();
                    clock_.resumeBoundary();
                    pausedResidue_ = false;
                }
            } else
                unknown();
            if (state_ == State::Closing)
                finish();
        } catch (...) {
            unknown();
        }
    }
    // No waiting for a response. An outstanding request is uncertain; a local
    // reply blocked by effects remains available for a later flush on this thread.
    void close() {
        checkThread();
        pausedResidue_ = false;
        if (state_ == State::Closed || state_ == State::Closing)
            return;
        if (clock_.pending() && !local_)
            unknown();
        // An invalid reply cannot be admitted. Keep raw_ available for diagnosis.
        if (state_ == State::Unknown)
            local_.reset();
        transport_.close();
        state_ = State::Closing;
        if (!local_)
            finish();
    }
    State state() const {
        checkThread();
        return state_;
    }
    bool hasLocalReply() const {
        checkThread();
        return local_.has_value();
    }
    std::string retainedReply() const {
        checkThread();
        return raw_;
    }
    double backlog() const {
        checkThread();
        return clock_.backlog();
    }
    bool pending() const {
        checkThread();
        return clock_.pending();
    }
    bool faulted() const {
        checkThread();
        return clock_.faulted();
    }

  private:
    static std::optional<int64_t> victoryDay(const Json &reply, bool allowMovie = false) {
        if (!reply.contains("day") || !reply.at("day").is_number_integer() ||
            !reply.contains("result") || reply.at("result") != "victory" ||
            !reply.contains("hiring") || reply.at("hiring") != false ||
            !reply.contains("raid") || reply.at("raid") != false ||
            !reply.contains("pauses") || !reply.at("pauses").is_array())
            return std::nullopt;
        const auto &pauses = reply.at("pauses");
        if (!pauses.empty() && !(allowMovie && pauses.size() == 1 && pauses.front() == "campaign-cinematic"))
            return std::nullopt;
        const auto day = reply.at("day").get<int64_t>();
        return day > 0 ? std::optional<int64_t>(day) : std::nullopt;
    }
    static bool hiringPause(const Json &pauses, bool allowMovie) {
        if (pauses.size() == 1)
            return pauses.front() == "hiring";
        return allowMovie && pauses.size() == 2 &&
               ((pauses.front() == "hiring" && pauses.back() == "campaign-cinematic") ||
                (pauses.back() == "hiring" && pauses.front() == "campaign-cinematic"));
    }
    static std::optional<int64_t> hiringDay(const Json &reply, bool allowMovie = false) {
        if (!reply.contains("day") || !reply.at("day").is_number_integer() || !reply.contains("hiring") ||
            reply.at("hiring") != true || !reply.contains("pauses") || !reply.at("pauses").is_array() ||
            !hiringPause(reply.at("pauses"), allowMovie) ||
            !reply.contains("result") || !reply.at("result").is_null() || !reply.contains("raid") ||
            reply.at("raid") != false)
            return std::nullopt;
        const auto day = reply.at("day").get<int64_t>();
        return day > 0 ? std::optional<int64_t>(day) : std::nullopt;
    }
    static bool hiringAccepted(const Json &reply, int64_t day) {
        return reply.contains("day") && reply.at("day").is_number_integer() && reply.at("day") == day &&
               reply.contains("note") && reply.at("note").is_string() && reply.at("note") == "" &&
               reply.contains("hiring") && reply.at("hiring") == false && reply.contains("pauses") &&
               reply.at("pauses").is_array() && reply.at("pauses").empty() && reply.contains("result") &&
               reply.at("result").is_null() && reply.contains("raid") && reply.at("raid") == false;
    }
    template <class T, class = void> struct HasCapture : std::false_type {};
    template <class T>
    struct HasCapture<T,
                      std::void_t<decltype(std::declval<T &>().captureFrame(std::declval<const Json &>()))>>
        : std::true_type {};
    std::shared_ptr<const wild::campaign::FrameBody> capture(const Json &reply) {
        if constexpr (HasCapture<Transport>::value)
            return transport_.captureFrame(reply);
        else
            return {};
    }
    bool publishView(Json &view, std::shared_ptr<const wild::campaign::FrameBody> body = {}) {
        // A command can open hiring or a tutorial pause. The rendering thread
        // has not seen this reply yet. Sending an advance here would produce
        // a zero-consumption receipt and latch an unrelated clock boundary.
        // Keep accepting commands and let only a new authority view clear
        // this gate. Manual pauses and unconfirmed advances remain independent.
        if (auto p = view.find("pauses"); p != view.end() && p->is_array()) {
            waitingForSetup_ = view.value("waitingForCenter", false) || view.value("waitingForFirstHire", false);
            authorityWaiting_ = !p->empty() || waitingForSetup_;
        }
        // A raid (including a zero-time entry) or ticket can start while the
        // renderer still has the last idle view. Do not charge another frame
        // at automatic 5x. The already confirmed debt keeps its original units.
        const bool allowed = wild::FieldSpeed::allowed(view);
        if (automatic_ && allowed != fastForwardAllowed_) clock_.setSpeed(allowed ? 5 : 1);
        fastForwardAllowed_ = allowed;
        peacefulElapsed_.reset();
        if (view.contains("raid") && view.at("raid") == false &&
            view.contains("elapsed") && view.at("elapsed").is_number())
            peacefulElapsed_ = view.at("elapsed").get<double>();
        for (auto field : {"save", "cues", "music", "hudFeedback", "waterAudio", "sowAudio", "harvestAudio", "note", "tutorial",
                           "guide", "advanceAck", "advanceUnconfirmed"})
            view.erase(field);
        return visual_.publish(session_, sequence_, view.dump(), std::move(body));
    }
    static bool validCommand(const Json &j) {
        if (!j.is_object() || !j.contains("action") || !j.at("action").is_string() || j.dump().size() > 8192)
            return false;
        const auto a = j.at("action").get<std::string>();
        if (a=="microSchedule" || a=="microDisable" || a=="microSettle") return wild::campaign::micro::validInput(j);
        if (a == "continuePostgame" || a == "openInitialHiring")
            return j.size() == 1;
        if (a == "cinematicStart" || a == "cinematicFinish")
            return j.size() == 2 && j.contains("act") && j.at("act").is_number_integer() &&
                   j.at("act") >= 1 && j.at("act") <= 10;
        if (a=="previewVillage" || a=="foundVillage") {
            for (auto key:{"x","z"})
                if (!j.contains(key) || !j.at(key).is_number() || !std::isfinite(j.at(key).get<double>())) return false;
            return j.size()==4 && j.contains("culture") && j.at("culture").is_string();
        }
        if (a != "plant" && a != "hire" && a != "recommended" && a != "tutorialDismiss" &&
            a != "tutorialSkip" && a != "tutorialPresent" && a != "tutorialUpdate" && a != "save" &&
            a != "center" && a != "extra" && a != "wall" && a != "shield" && a != "attack" && a != "growth" &&
            a != "multiply" && a != "bless" && a != "repair" && a != "harvest" && a != "removeWall" && a != "tutorialGuide")
            return false;
        if (a == "tutorialGuide" && (!j.contains("toolKind") || !j.at("toolKind").is_string() ||
                                     (j.at("toolKind") != "center" && j.at("toolKind") != "plant")))
            return false;
        // Reject malformed envelopes before the host dereferences crop and crew.
        // Price, availability and legality remain authority decisions.
        if (a == "plant" || a == "center" || a == "shield" || a == "wall") {
            for (auto key : {"x", "z"})
                if (!j.contains(key) || !j.at(key).is_number() || !std::isfinite(j.at(key).get<double>()))
                    return false;
            if (a == "plant" && (!j.contains("crop") || !j.at("crop").is_number_integer() ||
                                 j.at("crop") < 0 || j.at("crop") >= 8))
                return false;
        }
        if (a == "hire" || a == "extra") {
            if (!j.contains("crew") || !j.at("crew").is_array() || j.at("crew").size() != 4)
                return false;
            for (const auto &n : j.at("crew"))
                if (!n.is_number_integer() || n < 0)
                    return false;
        }
        if (a == "wall") {
            if (j.contains("bends")) {
                const auto &points = j.at("bends");
                if (!points.is_array() || points.size() > 64) return false;
                for (const auto &point : points) {
                    if (!point.is_array() || point.size() != 2) return false;
                    for (const auto &v : point)
                        if (!v.is_number() || !std::isfinite(v.get<double>())) return false;
                }
            }
            for (auto key : {"startX", "startZ"})
                if (!j.contains(key) || !j.at(key).is_number() || !std::isfinite(j.at(key).get<double>()))
                    return false;
            if (!j.contains("material") || !j.at("material").is_number_integer() || j.at("material") < 0 ||
                j.at("material") >= 5)
                return false;
        }
        if (a == "attack" || a == "growth" || a == "multiply" || a == "bless" || a == "repair" || a == "harvest" || a == "removeWall") {
            if (!j.contains("targetId") || !j.at("targetId").is_string() ||
                j.at("targetId").get_ref<const std::string &>().empty())
                return false;
        }
        if (a == "tutorialDismiss" && (!j.contains("messageId") || !j.at("messageId").is_string()))
            return false;
        for (auto it = j.begin(); it != j.end(); ++it) {
            auto k = it.key();
            if (k == "action")
                continue;
            if ((a == "attack" || a == "bless") && k == "attackView" && wild::campaign::validAttackView(it.value()))
                continue;
            if (a == "tutorialGuide" && k == "toolKind")
                continue;
            if (a == "plant" && (k == "x" || k == "z" || k == "crop"))
                continue;
            if (a == "plant" && k == "keepPlanting" && it->is_boolean())
                continue;
            if (a == "extra" && k == "targetId" && it->is_string() && !it->get_ref<const std::string &>().empty())
                continue;
            if ((a == "hire" || a == "extra") && k == "crew")
                continue;
            if ((a == "center" || a == "shield") && (k == "x" || k == "z"))
                continue;
            if (a == "wall" && (k == "bends" || k == "startX" || k == "startZ" || k == "x" || k == "z" || k == "material"))
                continue;
            if ((a == "attack" || a == "growth" || a == "multiply" || a == "bless" || a == "repair" || a == "harvest" || a == "removeWall") &&
                k == "targetId")
                continue;
            if ((a == "tutorialDismiss" || a == "tutorialSkip") &&
                (k == "messageId" || k == "variant" || k == "automatic" || k == "narrating"))
                continue;
            if ((a == "tutorialPresent" || a == "tutorialUpdate") && k == "narrating")
                continue;
            return false;
        }
        return true;
    }
    void checkThread() const {
        if (std::this_thread::get_id() != owner_)
            throw std::logic_error("not session owner");
    }
    // While Closing, keep flushing on the owner thread as the reader drains.
    void finish() {
        // A queued command has not touched the pipe. Report cancellation separately
        // from the unknown outcome of any request already in flight.
        if (commandInFlight_) {
            auto uncertain = effects_.submit(session_, sequence_ + 1, effectIdentity_, action_,
                                             Json{{"error", "session-outcome-unknown"}});
            if (uncertain == ResponseEffects::Status::full)
                return;
            if (uncertain != ResponseEffects::Status::accepted)
                throw std::runtime_error("unknown command rejected");
            ++sequence_;
            commandInFlight_ = false;
        }
        if (queuedCommand_) {
            const auto queuedAction = queuedCommand_->at("action").get<std::string>();
            auto cancelled =
                effects_.submit(session_, sequence_ + 1,
                                queuedIdentity_.empty() ? std::to_string(requestId_ + 1) : queuedIdentity_,
                                queuedAction, Json{{"error", "session-closed-before-send"}});
            if (cancelled == ResponseEffects::Status::full)
                return;
            if (cancelled != ResponseEffects::Status::accepted)
                throw std::runtime_error("command cancellation rejected");
            ++sequence_;
            queuedCommand_.reset();
            queuedIdentity_.clear();
        }
        auto r = effects_.finish(session_, sequence_ + 1, "close", failed_ ? "unknown" : "normal");
        if (r == ResponseEffects::Status::full)
            return;
        if (r != ResponseEffects::Status::accepted)
            throw std::runtime_error("session terminal rejected");
        visual_.close(session_);
        state_ = State::Closed;
    }
    void unknown() {
        localBody_.reset();
        pausedResidue_ = false;
        hiringBoundaryDay_.reset();
        victoryBoundaryDay_.reset();
        failed_ = true;
        if (clock_.pending() && !clock_.faulted())
            clock_.markUnknown();
        if (state_ != State::Closing)
            state_ = State::Unknown;
    }
    Transport &transport_;
    VisualPublication &visual_;
    ResponseEffects &effects_;
    bool startupSent_ = false, startupDone_ = false, startupCaptureFailed_ = false;
    std::optional<Json> startupReply_;
    std::shared_ptr<const wild::campaign::FrameBody> startupBody_, localBody_;
    uint64_t session_, sequence_ = 0, requestId_ = 0;
    std::thread::id owner_;
    SessionClock clock_;
    std::optional<SessionClock> raidWait_;
    State state_ = State::Running;
    std::string action_, raw_, queuedIdentity_, effectIdentity_;
    std::optional<Json> local_, queuedCommand_;
    SessionClock::Tick sentMicros_ = 0;
    std::optional<Json> field_;
    double sentSeconds_ = 0;
    InputTotals inputTotals_;
#ifdef WILD_VALIDATE_THREAD_CLOCK
    bool saveQueuedDuringAdvance_ = false;
#endif
    uint64_t lastCommandId_ = 0;
    std::optional<int64_t> hiringBoundaryDay_, victoryBoundaryDay_;
    bool authorityWaiting_ = false;
    bool waitingForSetup_ = false;
    bool automatic_ = false, fastForwardAllowed_ = false;
    std::optional<double> peacefulElapsed_;
    bool commandInFlight_ = false, failed_ = false, pausedResidue_ = false, touched_ = false;
};
