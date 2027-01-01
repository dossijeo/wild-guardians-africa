#pragma once
#include "campaign-session.h"
#include "session-delivery.h"
#include "session-results.h"
#include "session-sound.h"
#include "tutorial-profile.h"
#include "profile.h"

// Opt-in host for exercising the real campaign without advancing the clock.
// A retired instance keeps its profile but never addresses the current HUD.
class PausedCampaign {
    using Thread = SessionThread<LivePipe>;
    using Json = ResponseEffects::Json;
    Profile profile_;
    TutorialFlow flow_;
    AudioEffectsConsumer audio_;
    bool retryProfile_ = false, retired_ = false;
    std::uint64_t next_ = 1;
    std::optional<Json> queued_;
    std::string outstanding_;
    bool savePending_ = false;
    bool clockEnabled_ = false, pauseSent_ = true;
    int speedSent_ = 1;
    bool automaticSent_ = false;
    uint64_t lastUserReply_ = 0;
    SessionResults results_;
    bool drainedHeld_ = false;
    bool persist(const std::vector<std::string> &records) {
        try {
            if (!records.empty())
                TutorialProfileStore(profile_.root).add(records);
            return true;
        } catch (const std::exception &e) {
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Tutorial profile: %s", e.what());
            return false;
        }
    }
    void complete(const SessionResults::Notice &n) {
        if (n.requestId == outstanding_) {
            lastUserReply_ = n.sequence;
            outstanding_.clear();
        }
        if (n.action == "save")
            savePending_ = false;
        if (!retired_)
            notice = n;
        else if (n.action == "save")
            SDL_Log("Final campaign save: %s",
                    n.save == SessionResults::SaveResult::written ? "written" : "not confirmed");
    }
    // Final responses are independent of the disposed tutorial panel and SDL resources.
    void drain(const ResponseEffects::Batch &batch) {
        bool applied = false;
        try {
            std::vector<std::string> records;
            for (auto &event : batch.events)
                if (event.at("type") == "profile")
                    records.push_back(event.at("value").get<std::string>());
            persist(records);
            applied = results_.apply(batch);
        } catch (...) {
            events.ack(id, batch.sequence);
            throw;
        }
        if (!events.ack(id, batch.sequence) || !applied)
            throw std::runtime_error("Closing batch rejected");
    }

  public:
#ifdef WILD_CPP_HOST
    CampaignCamera cameraWork;
#endif
    const uint64_t id;
    VisualPublication views;
    ResponseEffects events;
    ThreadTutorialController tutorial;
    std::optional<SessionResults::Notice> notice;

  private:
    SessionDelivery delivery_;
    std::unique_ptr<Thread> thread_;

  public:
    PausedCampaign(uint64_t session, Profile profile, TutorialPresentation &reading, bool en, Json start,
                   bool clockEnabled = false)
        : profile_(std::move(profile)), audio_(session), results_(
                                                             session,
                                                             [this](const std::string &bytes) {
                                                                 profile_.saveProgress(bytes);
                                                                 return SessionResults::SaveResult::written;
                                                             },
                                                             [this](const SessionResults::Notice &n) {
                                                                 complete(n);
                                                                 return true;
                                                             }),
          id(session),
#if defined(WILD_VALIDATE_THREAD_CLOCK) || defined(WILD_SESSION_THREAD_CLOCK)
          // The timed host uses owner totals. It never counts individual advances via presentation.
          events(64, 4u * 1024u * 1024u, clockEnabled),
#endif
          tutorial(session, en ? "en" : "es", reading, flow_),
          delivery_(session, tutorial, audio_) {
        clockEnabled_ = clockEnabled;
        if (const char* framePath = SDL_getenv("WG_FRAME_TRACE"); framePath && *framePath)
            events.enableTrace(std::string(framePath) + ".effects." + std::to_string(id) + ".csv", SDL_GetTicksNS);
        thread_ = openCampaignSession(views, events, id, std::move(start)
#ifdef WILD_CPP_HOST
                                      , cameraWork
#endif
                                      );
    }
    ~PausedCampaign() {
        thread_.reset();
        try { if (!events.writeTrace()) SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Cannot write effects trace"); }
        catch (...) { SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "Cannot write effects trace"); }
    }
    void requestPause() {
        if (clockEnabled_ && !pauseSent_ && thread_->pause(true))
            pauseSent_ = true;
    }
    bool clockEnabled() const { return clockEnabled_; }
#ifdef WILD_VALIDATE_THREAD_CLOCK
    Thread::Status validationStatus() const { return thread_->status(); }
#endif
    // Inputs describe confirmed authority/UI state only; no render delta grants time.
    void syncClock(bool blocked, int speed, bool automatic = false) {
        if (!clockEnabled_ || retired_)
            return;
        auto state = thread_->status();
        if (state.phase == Thread::Phase::Error || (state.clockAvailable && state.clock.unknown))
            throw std::runtime_error("Session clock outcome unknown");
        if (state.phase != Thread::Phase::Running || !state.clockAvailable)
            return;
        if (speed != 1 && speed != 2 && speed != 5)
            throw std::invalid_argument("clock speed");
        if (blocked)
            requestPause();
        if ((speed != speedSent_ || automatic != automaticSent_) &&
            (automatic ? thread_->automaticSpeed() : thread_->speed(speed))) {
            speedSent_ = speed;
            automaticSent_ = automatic;
        }
        if (!blocked && pauseSent_ && speed == speedSent_ && automatic == automaticSent_ && thread_->pause(false))
            pauseSent_ = false;
        // Unknown partial-boundary provenance stays blocked: no speculative resume.
    }
    bool waitingView(uint64_t projected) const { return projected < lastUserReply_; }
    bool busy() const { return queued_ || !outstanding_.empty(); }
    const SessionResults &results() const { return results_; }
    void observeField(Json view) {
        if (thread_ && !retired_) thread_->observeField(std::move(view));
    }
    void queue(Json input) {
        if (busy())
            throw std::logic_error("Campaign command pending");
        savePending_ = input.at("action") == "save";
        queued_ = std::move(input);
    }
    void dispatch() {
        if (thread_->status().phase != Thread::Phase::Running || retryProfile_)
            return;
        TutorialScheduler::Inputs inputs;
        inputs.hiring = results_.hiring();
        using D = ThreadTutorialController::Dispatch;
        auto d = tutorial.dispatch(*thread_, next_, inputs, queued_);
        if (d == D::userAdmitted) {
            outstanding_ = "cmd:" + std::to_string(next_);
            queued_.reset();
        }
        if (d == D::admitted || d == D::userAdmitted)
            ++next_;
        if (d == D::invalid || d == D::uncertain || d == D::closed)
            throw std::runtime_error("Campaign dispatch failed");
    }
    void feedbackSink(SessionDelivery::FeedbackSink sink) { delivery_.feedbackSink(std::move(sink)); }
    void musicSink(SessionDelivery::MusicSink sink) { delivery_.musicSink(std::move(sink)); }
    template <class AudioSink> void poll(AudioSink &sound, float x, float z) {
        notice.reset();
        auto status = thread_->status();
        if (status.phase == Thread::Phase::Starting)
            return;
        if (status.phase != Thread::Phase::Running)
            throw std::runtime_error(status.error.empty() ? "Session closed" : status.error);
        using S = SessionDelivery::Status;
        auto result = delivery_.pumpFrame(
            events, x, z, sound, [&](auto, auto, const auto &records) { return persist(records); }, results_);
        if (result == S::error || result == S::terminal)
            throw std::runtime_error("Campaign reply failed");
        if (result == S::retry && retryProfile_)
            throw std::runtime_error("Tutorial profile unavailable");
        retryProfile_ = result == S::retry;
        delivery_.takeOutcome();
        if (notice && !notice->error.empty())
            throw std::runtime_error(notice->error);
    }
    void retire() {
        requestPause();
        retired_ = true;
        if (!savePending_)
            thread_->requestDrainStop();
    }
    bool collect() {
        try {
            if (!drainedHeld_) {
                drainedHeld_ = true;
                if (auto *held = tutorial.batch())
                    drain(*held);
            }
            if (auto b = events.take(id))
                drain(*b);
            if (savePending_ && queued_ && thread_->command(next_, *queued_)) {
                queued_.reset();
                ++next_;
            }
        } catch (const std::exception &e) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Campaign drain: %s", e.what());
            savePending_ = false;
        }
        if (savePending_ && thread_->status().phase == Thread::Phase::Error && events.pending() == 0) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Final campaign save not confirmed: session failed");
            savePending_ = false;
        }
        if (!savePending_)
            thread_->requestDrainStop();
        if (!thread_->joinIfFinished())
            return false;
        return events.pending() == 0;
    }
};
