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
class TutorialPanel {
    TutorialPresentation &presentation_;
    int w_ = 1, h_ = 1, page_ = 0, held_ = 0;
    SDL_FingerID finger_ = 0;
    bool touch_ = false;
    std::string key_;
    std::vector<std::vector<std::string>> pages_;
    static std::size_t chars(const std::string &s) {
        std::size_t n = 0;
        for (unsigned char c : s)
            if ((c & 0xc0) != 0x80)
                ++n;
        return n;
    }
    void paginate() {
        pages_.clear();
        page_ = 0;
        if (!presentation_.view())
            return;
        auto r = panel();
        const auto maxChars =
            std::max<std::size_t>(10, static_cast<std::size_t>(std::max(0.f, r.w - 48) / 9.6f));
        const int linesPerPage = std::max(1, int((r.h - 105) / 22));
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
        if (lines.empty())
            lines.push_back("");
        for (std::size_t i = 0; i < lines.size(); i += linesPerPage)
            pages_.emplace_back(lines.begin() + i,
                                lines.begin() + std::min(lines.size(), i + std::size_t(linesPerPage)));
    }
    void sync() {
        if (!presentation_.view()) {
            key_.clear();
            pages_.clear();
            page_ = 0;
            cancelPointer();
            return;
        }
        const auto &v = *presentation_.view();
        std::string k = v.id + '\x1f' + v.variant + '\x1f' + v.language + '\x1f' + v.text;
        if (k != key_) {
            key_ = k;
            cancelPointer();
            paginate();
        }
    }
    std::optional<TutorialDismiss> activate() {
        if (pages_.empty() || presentation_.waiting())
            return {};
        if (page_ + 1 < int(pages_.size())) {
            ++page_;
            return {};
        }
        return presentation_.dismiss(false);
    }

  public:
    explicit TutorialPanel(TutorialPresentation &p) : presentation_(p) {}
    void resize(int w, int h) {
        w = std::max(1, w);
        h = std::max(1, h);
        if (w == w_ && h == h_)
            return;
        const int old = page_;
        w_ = w;
        h_ = h;
        key_.clear();
        sync();
        page_ = std::min(old, std::max(0, int(pages_.size()) - 1));
    }
    TutorialPanelRect panel() const {
        const bool portrait = h_ > w_ * 1.08f;
        const float side = portrait ? std::clamp(w_ * .20f, 60.f, 82.f) : std::clamp(w_ * .15f, 96.f, 128.f);
        const float width = std::min(float(w_) - side - 26.f, 680.f),
                    height = std::clamp(float(h_) - 235.f, 125.f, portrait ? 250.f : 214.f);
        return {8.f, float(h_) - height - 116.f, width, height};
    }
    TutorialPanelRect button() const {
        auto r = panel();
        return {r.x + r.w - 148.f, r.y + r.h - 52.f, 132.f, 40.f};
    }
    float firstLine(std::size_t count) const {
        const auto r = panel();
        return r.y + (r.h - 18.f) * .5f - 11.f * (float(count) - 1.f);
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
        ui.text(v.language == "es" ? "Espíritu guardián" : "Guardian spirit", r.x + r.w * .5f, r.y + 25, 20,
                r.w - 40, 0xfff4d2ff, true);
        float y = firstLine(pages_[page_].size());
        for (const auto &line : pages_[page_]) {
            ui.text(line, r.x + r.w * .5f, y, 17, r.w - std::max(40.f, r.w * .15f));
            y += 22;
        }
        ui.sprite("button", b.x, b.y, b.w, b.h, presentation_.waiting() ? 0xffffff88 : 0xffffffff);
        ui.text(page_ + 1 < int(pages_.size()) ? (v.language == "es" ? "Siguiente" : "Next")
                                               : (v.language == "es" ? "Continuar" : "Continue"),
                b.x + b.w * .5f, b.y + b.h * .5f, 17, b.w - 18);
        const std::string hint = v.language == "es" ? "F6 · Intro" : "F6 · Enter";
        const std::string counter =
            pages_.size() > 1 ? " " + std::to_string(page_ + 1) + "/" + std::to_string(pages_.size()) : "";
        ui.text(hint + counter, r.x + std::min(94.f, (b.x - r.x) * .5f), b.y + 20, 13,
                std::min(118.f, b.x - r.x - 22.f));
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
        if (e.type == SDL_EVENT_KEY_DOWN && !e.key.repeat &&
            (e.key.key == SDLK_RETURN || e.key.key == SDLK_SPACE))
            return activate();
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN && e.button.button == SDL_BUTTON_LEFT && !touch_) {
            held_ = button().contains(e.button.x, e.button.y) ? 1 : 0;
        }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_UP && e.button.button == SDL_BUTTON_LEFT && !touch_) {
            bool hit = held_ && button().contains(e.button.x, e.button.y);
            held_ = 0;
            if (hit)
                return activate();
        }
        if (e.type == SDL_EVENT_FINGER_DOWN && !held_) {
            touch_ = true;
            finger_ = e.tfinger.fingerID;
            held_ = button().contains(e.tfinger.x * w_, e.tfinger.y * h_) ? 1 : 2;
        }
        if (e.type == SDL_EVENT_FINGER_UP && touch_ && e.tfinger.fingerID == finger_) {
            bool hit = held_ == 1 && button().contains(e.tfinger.x * w_, e.tfinger.y * h_);
            cancelPointer();
            if (hit)
                return activate();
        }
        if (e.type == SDL_EVENT_FINGER_CANCELED && touch_ && e.tfinger.fingerID == finger_)
            cancelPointer();
        return {};
    }
};
