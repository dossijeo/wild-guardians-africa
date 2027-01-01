#pragma once
#include <cstdint>
#include <optional>
#include <string>
#include <utility>

// Snapshot confirmed by the authority; the presentation never advances it.
struct TutorialView {
    std::string id, variant, language, text;
    bool reading = false;
    bool canSkip = false;
    bool narrate = true;
};
struct TutorialDismiss {
    std::uint64_t ticket = 0;
    std::string id, variant;
    bool automatic = false;
    bool skip = false;
};
class TutorialPresentation {
    std::optional<TutorialView> current_;
    std::optional<TutorialDismiss> pending_;
    std::uint64_t generation_ = 0, ticket_ = 0;
    bool voiceIssued_ = false, voiceFinished_ = false;
    static bool same(const TutorialView &a, const TutorialView &b) {
        return a.id == b.id && a.variant == b.variant && a.language == b.language;
    }

  public:
    // Apply ordered confirmed snapshots only; identical refreshes keep voice identity.
    void apply(std::optional<TutorialView> view) {
        const bool changed =
            current_.has_value() != view.has_value() || (current_ && view && !same(*current_, *view));
        if (changed) {
            ++generation_;
            voiceIssued_ = false;
            voiceFinished_ = false;
        }
        current_ = std::move(view);
    }
    std::uint64_t generation() const noexcept { return generation_; }
    const std::optional<TutorialView> &view() const noexcept { return current_; }
    // A nonzero token authorizes one playback. No audio device is required for text.
    std::uint64_t beginVoice(bool audioAvailable) noexcept {
        if (!current_ || !current_->narrate || !audioAvailable || voiceIssued_)
            return 0;
        voiceIssued_ = true;
        return generation_;
    }
    // Host may request an automatic dismissal only when this returns true.
    bool voiceEnded(std::uint64_t generation) noexcept {
        if (!current_ || !voiceIssued_ || voiceFinished_ || !generation || generation != generation_)
            return false;
        voiceFinished_ = true;
        return true;
    }
    // One authority request in flight, including across a changed snapshot.
    std::optional<TutorialDismiss> dismiss(bool automatic, bool skip = false) {
        if (!current_ || pending_ || (skip && !current_->canSkip))
            return std::nullopt;
        pending_ = TutorialDismiss{++ticket_, current_->id, current_->variant, automatic, skip};
        return pending_;
    }
    // Result does not mutate the snapshot, whether accepted or rejected.
    bool resolved(std::uint64_t ticket) noexcept {
        if (!pending_ || pending_->ticket != ticket)
            return false;
        pending_.reset();
        return true;
    }
    bool pendingMatches(const TutorialDismiss &d) const noexcept {
        return pending_ && pending_->ticket == d.ticket && pending_->id == d.id &&
               pending_->variant == d.variant && pending_->automatic == d.automatic && pending_->skip == d.skip;
    }
    bool waiting() const noexcept { return pending_.has_value(); }
};
