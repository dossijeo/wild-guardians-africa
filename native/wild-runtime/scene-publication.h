#pragma once
#include "actor-publication.h"
#include "defense-view.h"
#include "guardian-summon.h"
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
                 std::vector<WorldActor> &actors, std::vector<WorldEffect> &out, Height heightAt) const {
        const auto field=state.find("fieldFx");
        if (field!=state.end() && !validFieldEffects(*field)) return false;
        if (!effects)
            out.clear();
        else if (!readDefenseEffects(*effects, heightAt, out))
            return false;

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
                actors.push_back(std::move(spirit));
                out.push_back(std::move(cast));
            }
        }
        if (!readReceiverEffects(state,heightAt,options.enabled,out)) return false;
        if (village)
            village->present(state, elapsed, options, interval, previous, actors, out, heightAt);
        if (field!=state.end()) appendFieldEffects(*field,actors,out,heightAt);
        // A loose crate uses a worker rig but cannot be a witness or a carrier.
        return groundCrates(placed, actors, heightAt);
    }
};
} // namespace wild::render
