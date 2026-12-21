#pragma once
#include "tutorial-presentation.h"
#include <optional>
#include <utility>

// Scheduling only; the authority owns progress and accepted/rejected state.
class TutorialFlow {
  public:
    enum class Next { None, Command, Advance, Present, Update };

  private:
    bool present_ = false, update_ = false, preferTutorial_ = false, preferAdvance_ = false;
    std::optional<TutorialDismiss> sent_;

  public:
    void reset() {
        present_ = update_ = preferTutorial_ = preferAdvance_ = false;
        sent_.reset();
    }
    void apply(TutorialPresentation &reading, std::optional<TutorialView> next) {
        const auto &old = reading.view();
        const bool changed =
            old.has_value() != next.has_value() ||
            (old && next &&
             (old->id != next->id || old->variant != next->variant || old->language != next->language));
        reading.apply(std::move(next));
        if (changed) {
            present_ = reading.view().has_value();
            update_ = false;
        }
    }
    template <class Sender>
    bool request(TutorialPresentation &reading, const TutorialDismiss &d, bool available, Sender send) {
        const auto &view = reading.view();
        if (!available || sent_ || !reading.waiting() || !view || !d.ticket || view->id != d.id ||
            view->variant != d.variant) {
            reading.resolved(d.ticket);
            return false;
        }
        try {
            send(d);
            sent_ = d;
            return true;
        } catch (...) {
            reading.resolved(d.ticket);
            throw;
        }
    }
    bool resolve(TutorialPresentation &reading) {
        if (!sent_)
            return false;
        const bool ok = reading.resolved(sent_->ticket);
        sent_.reset();
        return ok;
    }
    Next next(bool command, bool advance) const {
        const bool ordinary = command || advance, tutorial = present_ || update_;
        if (tutorial && (!ordinary || preferTutorial_))
            return present_ ? Next::Present : Next::Update;
        if (command && (!advance || !preferAdvance_))
            return Next::Command;
        if (advance)
            return Next::Advance;
        return Next::None;
    }
    void sent(Next next) {
        if (next == Next::Present) {
            present_ = false;
            update_ = true;
            preferTutorial_ = false;
        } else if (next == Next::Update) {
            update_ = false;
            preferTutorial_ = false;
        } else if (next == Next::Command || next == Next::Advance) {
            preferTutorial_ = true;
            preferAdvance_ = next == Next::Command;
        }
    }
};
