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
    float density_ = 1;
    bool drawn_ = false, hiring_ = false, english_ = false;
    WorldControls staff_, seeds_;
    bool choosing_ = false;
    Campaign view_;
    int tool_ = 0;
    bool pointing_ = false, suggested_ = false, rejected_ = false;
    std::optional<HudActions> column_;
    HudActions::Placement buttons_{};
    void drawTools(WildUI &ui, int width, int height) {
        column_.emplace(width, height, false);
        if (!pointing_) return;
        buttons_ = column_->placement(suggested_ || tool_ == 1);
        HudActions::drawPlacementButton(ui, buttons_.cancel, false, tool_, english_, false);
        HudActions::drawPlacementButton(ui, buttons_.accept, true, tool_, english_, false, true);
        HudActions::drawHint(ui, buttons_.hint, HudActions::instruction(tool_, english_, rejected_));
    }

  public:
    std::optional<GuideTarget> goal;
    TutorialLayout prepare(int w, int h, bool obscured, float ratio = 1) {
        // Lay out and paginate in CSS pixels. The portrait and flight use
        // physical coordinates, as does the final overlay vertex buffer.
        density_ = std::isfinite(ratio) && ratio > 0 ? ratio : 1;
        auto layout = panel_.prepare(int(std::round(w/density_)), int(std::round(h/density_)), 0, obscured || hiring_);
        auto &r = layout.origin;
        r.x *= density_; r.y *= density_; r.w *= density_; r.h *= density_;
        return layout;
    }
    int seeds(int command) {
        if (command == 0) { choosing_ = false; return 0; }
        if (command == 1) {
            if (hiring_ || visible() || tool_ != 2) return 0;
            seeds_.live.active = true;
            seeds_.sessionInput(view_,14,0,0,[](float&,float&){ return false; });
            choosing_ = true;
            return 1;
        }
        return choosing_ ? seeds_.sessionKey(command-1) : -1;
    }
    bool choosing() const { return choosing_; }
    bool apply(const nlohmann::json &state, bool english) {
        try {
            goal.reset();
            column_.reset();
            const bool hiring = state.contains("tutorial") && state.value("hiring", false);
            if (hiring != hiring_) {
                staff_ = WorldControls{};
                drawn_ = false;
            }
            hiring_ = hiring;
            english_ = english;
            if (state.contains("hud") && state.at("hud").contains("defense")) {
                const auto &defense = state.at("hud").at("defense");
                if (defense.contains("seedPrices"))
                    seeds_.live.seedPrices = defense.at("seedPrices").get<std::array<int,8>>();
            }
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
                staff_.live.hiringReserve = state.value("hiringReserve", 0);
                if (staff_.live.hiringReserve < 0)
                    return false;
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
                // Hiring narration is audio only. Its text belongs exclusively to the tutorial.
                return true;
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
            v.narrate = p.value("narrate", true);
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
        column_.reset();
    }
    int guidedTool() const { return hiring_ ? 0 : visible() ? -1 : tool_; }
    bool visible() const { return presentation_.view().has_value(); }
    bool reading() const { return !hiring_ && visible(); }
    bool hire(int id) { return hiring_ && drawn_ && staff_.hiringInput(id); }
    bool leaving() const { return hiring_ && drawn_ && staff_.hiringLeaving(); }
    bool leaveAccepted() const { return hiring_ && drawn_ && staff_.hiringLeaveAccepted(); }
    int count(unsigned i) const { return i < 4 && hiring_ ? staff_.crew[i] : 0; }
    void drawControls(WildUI &ui, int w, int h, int money) {
        if (hiring_) {
            drawn_ = w >= 320 && h >= 240;
            view_.money = money;
            if (drawn_)
                staff_.drawHiringPanel(ui, view_, english_, w, h, {});
            return;
        }
        drawn_ = false;
        column_.reset();
        if (choosing_ && !visible() && w >= 320 && h >= 240) {
            view_.money = money;
            seeds_.drawSessionHud(ui,view_,english_,w,h,WorldCamera{});
            return;
        }
        if (tool_ && !visible() && w >= 320 && h >= 240)
            drawTools(ui, w, h);
    }
    bool guidedHit(float x, float y) const {
        const int tool = panel_.menuTool();
        return drawn_ && reading() && column_ && tool && column_->hit(x,y)==HudActions::guidedAction(tool);
    }
    void drawReading(WildUI &ui, int width, int height) {
        column_.emplace(width,height,false);
        drawn_ = true;
        const auto start = ui.vertices.size();
        panel_.draw(ui);
        for (auto i = start; i < ui.vertices.size(); ++i) {
            ui.vertices[i].x *= density_;
            ui.vertices[i].y *= density_;
        }
    }
    int hit(float x, float y) const {
        if (choosing_) return seeds_.sessionHit(x,y);
        if (hiring_ && drawn_)
            return std::max(0, staff_.hiringHit(x, y));
        if (column_ && tool_ && !visible() && !hiring_) {
            const int item = column_->hit(x, y);
            if (!pointing_) return item == HudActions::guidedAction(tool_) ? 3 : 0;
            if (item) return 0;
            if (buttons_.accept.hit(x, y)) return 4;
            if (buttons_.cancel.hit(x, y)) return 5;
            return column_->groundAt(x, y, buttons_) ? 6 : 0;
        }
        if (!drawn_ || !visible())
            return 0;
        x /= density_; y /= density_;
        if (panel_.canSkip() && panel_.skipButton().contains(x, y))
            return 2;
        return panel_.button().contains(x, y) ? 1 : 0;
    }
    bool nextPage() { return drawn_ && visible() && panel_.nextPage(); }
};
} // namespace wild::webgpu
