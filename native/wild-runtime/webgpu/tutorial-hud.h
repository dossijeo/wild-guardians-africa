#pragma once
#include <SDL3/SDL_events.h>
#include "../tutorial-panel.h"
#include "../guide-query.h"
#include "../world-controls.h"
#include <json.hpp>
#include <optional>
#include <string>
namespace wild::webgpu {
class TutorialHud {
    TutorialPresentation presentation_;
    TutorialPanel panel_{presentation_};
    bool drawn_ = false, hiring_ = false, english_ = false;
    WorldControls staff_;
    Campaign view_;
    std::string instruction_;
    int tool_ = 0;
    bool pointing_ = false, suggested_ = false, rejected_ = false;
    TutorialPanelRect select_, cancel_, accept_, hint_;
    void drawTools(WildUI &ui, int width, int height) {
        const float w = float(width), h = float(height);
        const bool plant = tool_ == 2, portrait = h > w * 1.08f;
        if (!pointing_) {
            const float sw = portrait ? std::clamp(w * .2f, 60.f, 82.f) : std::clamp(w * .15f, 100.f, 128.f);
            const float sh = sw / (portrait ? .715f : 2.17f);
            select_ = {w - sw - 10, (h - sh) * .5f, sw, sh};
            ui.sprite(std::string(plant ? "hud-grow-" : "hud-build-") + (portrait ? "portrait" : "landscape"),
                      select_.x, select_.y, sw, sh);
            ui.text(plant ? (english_ ? "Grow" : "Cultivar") : (english_ ? "Build" : "Construir"),
                    select_.x + sw * (portrait ? .5f : .65f), select_.y + sh * (portrait ? .72f : .55f),
                    portrait ? 14 : 15, sw * (portrait ? .86f : .48f));
            return;
        }
        auto button = [&](TutorialPanelRect r, const char *label, bool primary) {
            ui.sprite(primary ? "primary" : "button", r.x, r.y, r.w, r.h);
            ui.text(label, r.x + r.w / 2, r.y + r.h / 2, 17, r.w * .84f);
        };
        cancel_ = {12, h - 56, 110, 44};
        button(cancel_, english_ ? "Cancel" : "Cancelar", false);
        if (suggested_ || !plant) {
            accept_ = {128, h - 56, std::min(w - 140, 175.f), 44};
            button(accept_,
                   plant ? (english_ ? "Plant here" : "Sembrar aquí")
                         : (english_ ? "Recommended site" : "Lugar recomendado"),
                   true);
        }
        hint_ = {12, h - 101, std::min(w - 24, 291.f), 39};
        ui.sprite("panel", hint_.x, hint_.y, hint_.w, hint_.h);
        ui.text(rejected_ ? (english_ ? "Try another spot" : "Prueba en otro lugar")
                : plant   ? (english_ ? "Tap the ground to plant" : "Pulsa el suelo para sembrar")
                          : (english_ ? "Tap the ground to build" : "Pulsa el suelo para construir"),
                hint_.x + hint_.w / 2, hint_.y + 19.5f, 15, hint_.w - 38, 0xffedc6ff);
    }

  public:
    std::optional<GuideTarget> goal;
    TutorialPanelRect origin(int w, int h) {
        panel_.resize(w, h);
        return panel_.guardian();
    }
    bool apply(const nlohmann::json &state, bool english) {
        try {
            goal.reset();
            const bool hiring = state.contains("tutorial") && state.value("hiring", false);
            if (hiring != hiring_) {
                staff_ = WorldControls{};
                drawn_ = false;
            }
            hiring_ = hiring;
            english_ = english;
            if (!state.is_object())
                return false;
            if (!state.contains("tutorial")) {
                presentation_.apply(std::nullopt);
                return true;
            }
            const auto &t = state.at("tutorial");
            if (!t.is_object() || !state.contains("hiring") || !state.at("hiring").is_boolean())
                return false;
            const auto &p = t.at(state.at("hiring").get<bool>() ? "hiringNarration" : "presentation");
            if (hiring_) {
                presentation_.apply(std::nullopt);
                if (state.contains("wages")) {
                    const auto &wages = state.at("wages");
                    if (!wages.is_array() || wages.size() != 2)
                        return false;
                    for (const auto &w : wages)
                        if (!w.is_number_integer() || w < 0 || w > 100000)
                            return false;
                    staff_.live.youngWage = wages.at(0).get<int>();
                    staff_.live.olderWage = wages.at(1).get<int>();
                }
                instruction_ = p.is_null() ? std::string() : p.at("text").get<std::string>();
                return instruction_.size() <= 65536;
            }
            if (p.is_null()) {
                if (!state.at("hiring").get<bool>() && state.contains("guide")) {
                    const auto &g = state.at("guide");
                    if (!g.at("sequence").is_number_integer())
                        return false;
                    const auto seq = g.at("sequence").get<std::int64_t>();
                    const auto &target = g.at("target");
                    if (seq <= 0 || seq > 9007199254740991LL ||
                        (!target.is_null() && !readGuideTarget(target, g.at("toolKind").get<std::string>(),
                                                               std::uint64_t(seq), goal)))
                        return false;
                }
                presentation_.apply(std::nullopt);
                return true;
            }
            if (!p.is_object())
                return false;
            TutorialView v;
            v.id = p.at("id").get<std::string>();
            v.text = p.at("text").get<std::string>();
            if (p.contains("variant") && !p.at("variant").is_null())
                v.variant = p.at("variant").get<std::string>();
            v.language = english ? "en" : "es";
            v.reading = p.value("reading", false);
            v.canSkip = p.value("canSkip", false);
            if (v.id.empty() || v.text.size() > 65536)
                return false;
            presentation_.apply(std::move(v));
            return true;
        } catch (...) {
            return false;
        }
    }
    void placement(int tool, bool pointing, bool suggested, bool rejected) {
        tool_ = (tool == 1 || tool == 2) ? tool : 0;
        pointing_ = pointing;
        suggested_ = suggested;
        rejected_ = rejected;
        select_ = cancel_ = accept_ = hint_ = {};
    }
    bool visible() const { return presentation_.view().has_value(); }
    bool hire(int id) { return hiring_ && drawn_ && staff_.hiringInput(id); }
    int count(unsigned i) const { return i < 4 && hiring_ ? staff_.crew[i] : 0; }
    TutorialPanelRect draw(WildUI &ui, int w, int h, int money) {
        if (hiring_) {
            drawn_ = w >= 320 && h >= 240;
            view_.money = money;
            if (drawn_)
                staff_.drawHiringPanel(ui, view_, english_, w, h, instruction_);
            return {};
        }
        select_ = cancel_ = accept_ = hint_ = {};
        if (tool_ && !visible() && w >= 320 && h >= 240)
            drawTools(ui, w, h);
        drawn_ = visible() && w >= 320 && h >= 240;
        if (!drawn_)
            return {};
        panel_.resize(w, h);
        panel_.draw(ui);
        return panel_.guardian();
    }
    int hit(float x, float y) const {
        if (hiring_ && drawn_)
            return std::max(0, staff_.hiringHit(x, y));
        if (tool_ && !visible() && !hiring_) {
            if (select_.w && select_.contains(x, y))
                return 3;
            if (accept_.w && accept_.contains(x, y))
                return 4;
            if (cancel_.w && cancel_.contains(x, y))
                return 5;
            if (hint_.w && y >= 88 && !hint_.contains(x, y))
                return 6;
        }
        if (!drawn_ || !visible())
            return 0;
        if (panel_.canSkip() && panel_.skipButton().contains(x, y))
            return 2;
        return panel_.button().contains(x, y) ? 1 : 0;
    }
    bool nextPage() { return drawn_ && visible() && panel_.nextPage(); }
};
} // namespace wild::webgpu
