#pragma once
#include "actor-publication.h"
#include "defense-view.h"
#include "animal-strike-view.h"
#include "guardian-summon.h"
#include "spell-overlay.h"
#include "village-scene.h"
#include "field-view.h"
#include "swim-pose.h"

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
        const auto water=state.find("immersion");
        if(water!=state.end() && !water->is_object())return false;
        for(auto &a:actors) {
            if(water!=state.end() && water->contains(a.id)){
                const auto &v=water->at(a.id);
                if(!v.is_array() || v.size()!=2 || !v[0].is_number() || !v[1].is_number())return false;
                a.water.level=v[0].get<float>();
                a.water.depth=v[1].get<float>();
                if(!std::isfinite(a.water.level) || !(a.water.depth>0 && a.water.depth<=2))return false;
                a.water.wet=std::min(1.f,a.water.depth*1.25f);
                unsigned phase=0;
                for(unsigned char c:a.id)phase=phase*31+c;
                a.water.phase=float(std::fmod(elapsed+(phase%1300)*.001,1.3));
            }
        }
        // No per-actor timers outside the publication. Pauses cost nothing
        // and on a fresh game there is no previous wetness to inherit.
        if(interval.gap>=0 && interval.gap<5)for(const auto &before:previous){
            const float wet=before.water.wet-float(interval.gap)*.2f;
            if(wet<=0)continue;
            for(auto &a:actors)if(a.id==before.id && a.model==before.model){
                a.water.wet=std::max(a.water.wet,wet);
                break;
            }
        }
        // Waterline effects share the stroke clock. They belong to the
        // displayed pose, not to the navigation body or a game event.
        for(const auto &a:actors) {
            if(out.size()>=WorldEffect::limit)break;
            if(a.water.depth<=0 || a.water.physical || a.motionId || !a.bones.empty() ||
               (a.clip!="walk" && a.clip!="run" && a.clip!="carry" && a.clip!="idle" && a.clip!="alert"))continue;
            for(const auto &rig:swim::rigs)if(rig.model==a.model){
                const float weight=swim::weight(a.water.depth,rig.depth);
                if(weight>0)out.push_back({"field-foam",a.x,a.water.level,a.z,.22f+.33f*rig.scale,
                    a.water.phase,1.31f,a.yaw,weight,a.clip=="carry"?.55f:1.f,!options.enabled});
                break;
            }
        }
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
