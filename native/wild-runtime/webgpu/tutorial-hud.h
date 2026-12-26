#pragma once
#include <SDL3/SDL_events.h>
#include "../tutorial-panel.h"
#include <json.hpp>
#include <optional>
#include <string>
namespace wild::webgpu {
class TutorialHud {
    TutorialPresentation presentation_;
    TutorialPanel panel_{presentation_};
    bool drawn_ = false;

  public:
    bool apply(const nlohmann::json &state, bool english) {
        try {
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
            if (p.is_null()) {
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
    TutorialPanelRect draw(WildUI &ui, int w, int h) {
        drawn_ = visible() && w >= 320 && h >= 240;
        if (!drawn_)
            return {};
        panel_.resize(w, h);
        panel_.draw(ui);
        return panel_.guardian();
    }
    int hit(float x, float y) const {
        if (!drawn_ || !visible())
            return 0;
        if (panel_.canSkip() && panel_.skipButton().contains(x, y))
            return 2;
        return panel_.button().contains(x, y) ? 1 : 0;
    }
    bool nextPage() { return drawn_ && visible() && panel_.nextPage(); }
};
} // namespace wild::webgpu
