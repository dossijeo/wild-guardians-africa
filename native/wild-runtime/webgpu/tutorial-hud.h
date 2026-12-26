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
                    if (!wages.is_array() || wages.size() != 2) return false;
                    for (const auto &w : wages)
                        if (!w.is_number_integer() || w < 0 || w > 100000) return false;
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
    bool visible() const { return presentation_.view().has_value(); }
    bool hire(int id) { return hiring_ && drawn_ && staff_.hiringInput(id); }
    int count(unsigned i) const { return i < 4 && hiring_ ? staff_.crew[i] : 0; }
    TutorialPanelRect draw(WildUI &ui, int w, int h, int money) {
        if (hiring_) {
            drawn_ = w >= 320 && h >= 240;
            view_.money = money;
            if (drawn_) staff_.drawHiringPanel(ui, view_, english_, w, h, instruction_);
            return {};
        }
        drawn_ = visible() && w >= 320 && h >= 240;
        if (!drawn_)
            return {};
        panel_.resize(w, h);
        panel_.draw(ui);
        return panel_.guardian();
    }
    int hit(float x, float y) const {
        if (hiring_ && drawn_) return std::max(0, staff_.hiringHit(x, y));
        if (!drawn_ || !visible())
            return 0;
        if (panel_.canSkip() && panel_.skipButton().contains(x, y))
            return 2;
        return panel_.button().contains(x, y) ? 1 : 0;
    }
    bool nextPage() { return drawn_ && visible() && panel_.nextPage(); }
};
} // namespace wild::webgpu
