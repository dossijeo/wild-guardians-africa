#pragma once
#include "actor-publication.h"
#include "defense-view.h"
#include "animal-strike-view.h"
#include "guardian-summon.h"
#include "spell-overlay.h"
#include "village-scene.h"
#include "field-view.h"

namespace wild::render {
// Hosts unpack different envelopes. After positioning the ordinary actors
// both use the same confirmed time and ordering for the rest of the scene.
struct ScenePublication {
    const nlohmann::json &state, &placed;
    const nlohmann::json *effects;
    double elapsed;
    acting::VillageScene::Options options;
    acting::VillageScene::Interval interval;
    SummonSite site{};

    template<class Height>
    bool present(acting::VillageScene *village, const std::vector<WorldActor> &previous,
                 std::vector<WorldActor> &actors, std::vector<WorldEffect> &out, Height heightAt,
                 SpellOverlay *overlay = nullptr) const {
        const auto field=state.find("fieldFx");
        if (field!=state.end() && !validFieldEffects(*field)) return false;
        if (!effects)
            out.clear();
        else if (!readDefenseEffects(*effects, heightAt, out,&state,elapsed))
            return false;
        if (!readAnimalStrikes(state,heightAt,out)) return false;

        if (!options.enabled)
            for (auto &effect : out) effect.reducedMotion = true;

        // A beam can start before contact. Keep its lifetime independent
        // of the impact rows and expose the caster to the village first.
        const auto gesture = state.find("gesture");
        if (gesture != state.end() && !gesture->is_null()) {
            WorldActor spirit;
            WorldEffect cast;
            if (!readGuardianSummon(*gesture, elapsed, heightAt, options.enabled && options.speed < 5,
                                    spirit, cast, site))
                return false;
            if (!spirit.id.empty()) {
                if (cast.kind=="cast-awakening") {
                    cast.reducedMotion=!options.enabled;
                    spirit.castActing=options.enabled;
                }
                actors.push_back(std::move(spirit));
                out.push_back(std::move(cast));
            }
        }
        if (!readReceiverEffects(state,heightAt,options.enabled,out)) return false;
        if (village)
            village->present(state, elapsed, options, interval, previous, actors, out, heightAt);
        if (field!=state.end()) appendFieldEffects(*field,actors,out,heightAt);
        // A loose crate uses a worker rig but cannot be a witness or a carrier.
        if (!groundCrates(placed, actors, heightAt)) return false;
        // The HUD is independent of terrain and guardian mesh residency.
        if (overlay) {
            if (gesture != state.end() && !gesture->is_null() &&
                guardian::gestureVisible(elapsed - gesture->at("at").get<double>()))
                overlay->observe(gesture->at("kind").get_ref<const std::string &>(), gesture->at("at").get<double>());
            else
                overlay->observe({}, -1);
        }
        return true;
    }
};
} // namespace wild::render
