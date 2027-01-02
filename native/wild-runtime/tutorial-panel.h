#pragma once
#include "wild-ui.h"
#include "tutorial-presentation.h"
#include <algorithm>
#include <cmath>
#include <optional>
#include <sstream>
#include <string>
#include <vector>

struct TutorialPanelRect {
    float x = 0, y = 0, w = 0, h = 0;
    bool contains(float px, float py) const { return px >= x && px <= x + w && py >= y && py <= y + h; }
};
// Both the portrait viewport and the start of a flight use physical pixels.
// Keep the launch point even when the reading has just been dismissed.
struct TutorialLayout {
    TutorialPanelRect origin;
    bool reading;
    int menuTool = 0;
    std::uint64_t ticket = 0;
    TutorialPanelRect portrait() const { return reading ? origin : TutorialPanelRect{}; }
    // A voice can finish after the panel has yielded to a target or modal.
    // Keep playback independent from the gesture and face on the portrait.
    bool animateSpeech(bool reducedMotion) const { return reading && !reducedMotion; }
};

class TutorialPanel {
    TutorialPresentation &presentation_;
    int w_ = 1, h_ = 1, page_ = 0, held_ = 0;
    float dockLeft_ = 0, density_ = 1, scale_ = 1;
    // The HUD is already scaled. The portrait, flight anchor and dialogue
    // are drawn in surface pixels. WebGPU supplies CSS pixels directly.
    static float dialogueScale(int w, int h, float dock, float density) {
        const float available = dock > 0 ? dock : w * .8f;
        const float preferred = std::max({20.f / 17.f, h / 780.f, density * (15.f / 17.f)});
        return std::max(14.f / 17.f, std::min({preferred, h / 390.f, available / 620.f}));
    }
    static bool compact(int w, int h, float dock) { return w < 690 || h > w || (dock > 0 && dock < 490); }
    bool compact() const { return compact(w_, h_, dockLeft_); }
    SDL_FingerID finger_ = 0;
    bool touch_ = false;
    std::optional<TutorialView> layout_;
    std::vector<std::vector<std::string>> pages_;
    int extraLines_ = 0;
    static std::size_t chars(const std::string &s) {
        std::size_t n = 0;
        for (unsigned char c : s)
            if ((c & 0xc0) != 0x80)
                ++n;
        return n;
    }
    void paginate() {
        extraLines_ = 0;
        pages_.clear();
        page_ = 0;
        if (!presentation_.view())
            return;
        auto r = panel();
        const auto maxChars =
            std::max<std::size_t>(10, static_cast<std::size_t>(textWidth() / (fontSize() * .565f)));
        int linesPerPage = std::max(1, int((r.h - 22 * scale_) / lineHeight()));
        std::istringstream input(presentation_.view()->text);
        std::string word, line;
        std::vector<std::string> lines;
        while (input >> word) {
            if (!line.empty() && chars(line) + 1 + chars(word) > maxChars) {
                lines.push_back(line);
                line.clear();
            }
            if (!line.empty())
                line += ' ';
            line += word;
        }
        if (!line.empty())
            lines.push_back(line);
        // Keep the last word with part of the preceding line, without adding a page.
        if (lines.size() > 1 && lines.back().find(' ') == std::string::npos) {
            auto &previous = lines[lines.size() - 2];
            const auto split = previous.find_last_of(' ', previous.size() * 2 / 3);
            if (split != std::string::npos) {
                const auto tail = previous.substr(split + 1) + " " + lines.back();
                if (chars(tail) <= maxChars) {
                    previous.resize(split);
                    lines.back() = tail;
                }
            }
        }
        if (lines.empty())
            lines.push_back("");
        // Keep short overflow with the narration. Requiring a tap to finish
        // a second page would also dismiss the automatic guide flight.
        if (!compact() && int(lines.size()) > linesPerPage && int(lines.size()) <= linesPerPage + 2 &&
            r.h + (int(lines.size()) - linesPerPage) * lineHeight() <= .36f * h_) {
            extraLines_ = int(lines.size()) - linesPerPage;
            linesPerPage += extraLines_;
        }
        for (std::size_t i = 0; i < lines.size(); i += linesPerPage)
            pages_.emplace_back(lines.begin() + i,
                                lines.begin() + std::min(lines.size(), i + std::size_t(linesPerPage)));
    }
    void sync() {
        if (!presentation_.view()) {
            layout_.reset();
            pages_.clear();
            page_ = 0;
            cancelPointer();
            return;
        }
        const auto &v = *presentation_.view();
        if (!layout_ || layout_->id != v.id || layout_->variant != v.variant ||
            layout_->language != v.language || layout_->text != v.text || layout_->canSkip != v.canSkip) {
            layout_ = v;
            cancelPointer();
            paginate();
        }
    }
    std::optional<TutorialDismiss> activate() {
        if (pages_.empty() || presentation_.waiting())
            return {};
        if (nextPage())
            return {};
        return presentation_.dismiss(false);
    }

  public:
    explicit TutorialPanel(TutorialPresentation &p) : presentation_(p) {}
    void setDensity(float density) {
        if (!(density > 0) || density == density_) return;
        density_ = density;
        resize(w_, h_, dockLeft_);
    }
    void resize(int w, int h, float dockLeft = 0) {
        w = std::max(1, w);
        h = std::max(1, h);
        const float scale = compact(w, h, dockLeft)
            ? 1.f : dialogueScale(w, h, dockLeft, density_);
        if (w == w_ && h == h_ && dockLeft_ == dockLeft && scale_ == scale)
            return;
        // A new message can arrive with a resize. Only restore the reading
        // offset of the same message, never that of the previous one.
        if (page_ > 0)
            sync();
        std::size_t oldWords = 0;
        for (int i = 0; i < page_ && i < int(pages_.size()); ++i)
            for (const auto &line : pages_[i]) {
                std::istringstream words(line);
                std::string word;
                while (words >> word)
                    ++oldWords;
            }
        scale_ = scale;
        dockLeft_ = dockLeft;
        w_ = w;
        h_ = h;
        layout_.reset();
        sync();
        std::size_t seen = 0;
        for (int i = 0; i < int(pages_.size()); ++i) {
            std::size_t count = 0;
            for (const auto &line : pages_[i]) {
                std::istringstream words(line);
                std::string word;
                while (words >> word)
                    ++count;
            }
            page_ = i;
            if (seen + count > oldWords)
                break;
            seen += count;
        }
    }
    float fontSize() const { return compact() ? 14.f : 17.f * scale_; }
    float lineHeight() const { return fontSize() + 4 * scale_; }
    bool stacked() const {
        return w_ < 690 || h_ > w_ || (dockLeft_ > 0 && dockLeft_ < guideSizeBasic() + 246.f);
    }
    float guideSizeBasic() const { return std::clamp(h_ * .24f, 102.f, 204.f); }
    float guideSize() const {
        if (!compact()) return std::min(h_ * .38f, 178.f * scale_);
        return stacked() ? std::clamp(.24f * w_, 70.f, 108.f) : guideSizeBasic();
    }
    TutorialPanelRect panel() const {
        const float k = scale_;
        if (!compact()) {
            const float right = (dockLeft_ > 0 ? dockLeft_ : w_ * .8f) - 12 * k;
            const float left = guideSize() + 8 * k;
            const float width = std::min(680 * k, right - left);
            const float height = 108 * k + extraLines_ * lineHeight();
            return {std::min(right - width, (w_ - width) * .5f + guideSize() * .5f),
                    h_ - height - 12 * k, width, height};
        }
        const float side =
            h_ > w_ * 1.08f ? std::clamp(w_ * .20f, 60.f, 82.f) : std::clamp(w_ * .15f, 96.f, 128.f);
        const float right = stacked() ? w_ - side - 16.f : (dockLeft_ > 0 ? dockLeft_ - 12.f : w_ - 272.f);
        const float left = guideSize() + 6.f;
        const float width = std::min(740.f, right - left);
        const float height = stacked() ? std::min(188.f, h_ * .32f) : w_ < 960 ? 114.f : 110.f;
        return {std::max(left, std::min(right - width, (w_ - width) * .5f)),
                h_ - height - (stacked() ? 66.f : 12.f), width, height};
    }
    TutorialPanelRect guardian() const {
        auto r = panel();
        const float s = guideSize();
        return {r.x - s, std::min(h_ - s - 3.f, r.y + (r.h - s) * .5f), s, s};
    }
    TutorialLayout prepare(int width, int height, float dockLeft, bool obscured) {
        resize(width, height, dockLeft);
        const bool reading = !obscured && width >= 320 && height >= 240 && hasReading();
        return {guardian(), reading, reading ? menuTool() : 0, reading ? presentation_.generation() : 0};
    }
    int menuTool() const {
        if (!hasReading()) return 0;
        const auto &id = presentation_.view()->id;
        return id == "basic.center" ? 1 : id == "basic.plant" ? 2 : 0;
    }
    bool canSkip() const { return presentation_.view() && presentation_.view()->canSkip; }
    bool hasReading() const { return presentation_.view().has_value(); }
    std::string identity() const {
        const auto &v = presentation_.view();
        return v ? v->id + "\x1f" + v->variant + "\x1f" + v->language : "";
    }
    TutorialPanelRect skipButton() const {
        auto r = panel();
        return {r.x, r.y, canSkip() ? 65.f * scale_ : 0.f, r.h};
    }
    TutorialPanelRect button() const {
        auto r = panel();
        auto left = skipButton().w;
        return {r.x + left, r.y, r.w - left, r.h};
    }
    float dock() const { return dockLeft_; }
    float textWidth() const {
        auto r = button();
        return std::max(50.f, r.w - std::min(108.f * scale_, r.w * .10f + 42.f * scale_));
    }
    float firstLine(std::size_t count) const {
        const auto r = panel();
        return r.y + (r.h - lineHeight() * (float(count) - 1.f)) * .5f;
    }
    bool nextPage() {
        if (page_ + 1 >= int(pages_.size()) || presentation_.waiting())
            return false;
        ++page_;
        return true;
    }
    int page() const { return page_; }
    int pageCount() const { return int(pages_.size()); }
    const std::vector<std::vector<std::string>> &pages() const { return pages_; }
    void draw(WildUI &ui) {
        sync();
        if (pages_.empty())
            return;
        auto r = panel(), b = button();
        const auto &v = *presentation_.view();
        ui.sprite("panel", r.x, r.y, r.w, r.h);
        const float k = scale_;
        float y = firstLine(pages_[page_].size());
        for (const auto &line : pages_[page_]) {
            ui.text(line, b.x + b.w * .5f - 14.f * k, y, fontSize(), textWidth());
            y += lineHeight();
        }
        // The entire message is the advance target. Keep the visual affordance small.
        const float x = r.x + r.w - std::clamp(r.w * .066f, 28.f * k, 46.f * k);
        const float mid = r.y + r.h * .5f;
        ui.sprite("forward-icon", x - 9 * k, mid - (pages_.size() > 1 ? 16 : 8) * k, 18 * k, 16 * k,
                  presentation_.waiting() ? 0xffffff66 : 0xffffffff);
        if (pages_.size() > 1)
            ui.text(std::to_string(page_ + 1) + "/" + std::to_string(pages_.size()), x, mid + 11 * k, 12 * k, 30 * k,
                    0xffdb94ff);
        if (canSkip()) {
            auto skip = skipButton();
            ui.text(v.language == "es" ? "Omitir" : "Skip", skip.x + skip.w * .62f, mid, 13 * k, 44 * k, 0xffdb94ff);
        }
    }
    void cancelPointer() {
        held_ = 0;
        touch_ = false;
    }
    std::optional<TutorialDismiss> event(const SDL_Event &e) {
        sync();
        if (pages_.empty())
            return {};
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST) {
            cancelPointer();
            return {};
        }
        if (e.type == SDL_EVENT_KEY_DOWN && !e.key.repeat && e.key.key == SDLK_S && canSkip())
            return presentation_.dismiss(false, true);
        if (e.type == SDL_EVENT_KEY_DOWN && !e.key.repeat &&
            (e.key.key == SDLK_RETURN || e.key.key == SDLK_SPACE))
            return activate();
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN && e.button.button == SDL_BUTTON_LEFT && !touch_) {
            held_ = button().contains(e.button.x, e.button.y)
                        ? 1
                        : (canSkip() && skipButton().contains(e.button.x, e.button.y) ? 2 : 0);
        }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_UP && e.button.button == SDL_BUTTON_LEFT && !touch_) {
            int hit =
                held_ == 1 && button().contains(e.button.x, e.button.y)
                    ? 1
                    : (held_ == 2 && canSkip() && skipButton().contains(e.button.x, e.button.y) ? 2 : 0);
            held_ = 0;
            if (hit == 1)
                return activate();
            if (hit == 2)
                return presentation_.dismiss(false, true);
        }
        if (e.type == SDL_EVENT_FINGER_DOWN && !held_) {
            touch_ = true;
            finger_ = e.tfinger.fingerID;
            held_ = button().contains(e.tfinger.x * w_, e.tfinger.y * h_)
                        ? 1
                        : (canSkip() && skipButton().contains(e.tfinger.x * w_, e.tfinger.y * h_) ? 2 : 3);
        }
        if (e.type == SDL_EVENT_FINGER_UP && touch_ && e.tfinger.fingerID == finger_) {
            int hit =
                held_ == 1 && button().contains(e.tfinger.x * w_, e.tfinger.y * h_)
                    ? 1
                    : (held_ == 2 && canSkip() && skipButton().contains(e.tfinger.x * w_, e.tfinger.y * h_)
                           ? 2
                           : 0);
            cancelPointer();
            if (hit == 1)
                return activate();
            if (hit == 2)
                return presentation_.dismiss(false, true);
        }
        if (e.type == SDL_EVENT_FINGER_CANCELED && touch_ && e.tfinger.fingerID == finger_)
            cancelPointer();
        return {};
    }
};
