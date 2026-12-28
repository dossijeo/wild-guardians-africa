#pragma once
#include "initial-site.h"
#include "session-probe.h"
#include "campaign-templates.h"
#include "world-sites.h"
#include <iostream>

extern "C" int spatial_body_count();

namespace wild::campaign::test {
inline nlohmann::json sowAndHire(SessionProbe &session,const std::string &label) {
    auto target=session.guide("plant");
    if (target.is_null()) throw std::runtime_error("Missing field: "+label);
    const auto &p=target.at("position");
    auto site=session.send({{"action","plant"},{"crop",0},{"x",p.at(0)},{"z",p.at(2)}});
    if (site.at("hiring")!=true || site.at("placed").at("plants").size()!=1)
        throw std::runtime_error("Cannot sow on guide: "+label);
    auto first=session.send({{"action","hire"},{"crew",{1,1,1,1}}});
    if (first.at("workers")!=4 || first.at("actors").size()!=1 || first.at("hiring")!=false ||
        !first.at("pauses").empty()) throw std::runtime_error("Failed opening hire: "+label);
    return first;
}

inline void randomStarts() {
    using Json=nlohmann::json;
    const auto templates=Json::parse(campaignTemplates);
    int checked=0;
    const auto open=[&](int biome,int culture,std::uint64_t seed,bool repeat) {
        const auto label=std::to_string(biome)+"/"+std::to_string(culture);
        const auto reference=worldSites[biome][culture];
        auto fresh=templates.at(biome).at(culture);
        fresh["seed"]=std::to_string(seed);
        fresh["rng"]=std::uint32_t(seed)?std::uint32_t(seed):918271u;
        fresh["slotId"]="random-test";
        const auto text=fresh.dump();
        try {
            if (!checked) {
                std::atomic<bool> stop{true};
                bool cancelled=false;
                try { resolveSite(text,reference,&stop); }
                catch (const std::runtime_error &error) {
                    if (std::string_view(error.what())!="Settlement search cancelled") throw;
                    cancelled=true;
                }
                if (!cancelled) throw std::runtime_error("Ignored cancellation");
            }
            const auto snapshot=resolveSite(text,reference);
            if (repeat && resolveSite(text,reference)!=snapshot)
                throw std::runtime_error("Unstable initial settlement");
            if (spatial_body_count()) throw std::runtime_error("Probe leaked into play");
            const auto game=Json::parse(snapshot);
            auto actual=game;
            actual["villages"]=fresh.at("villages");
            actual["suppressed"]=fresh.at("suppressed");
            for (auto k:{"mangroveNetwork","mangroveSettlementVersion","wildEngineWorldVersion"}) actual.erase(k);
            if (actual!=fresh) throw std::runtime_error("Probe charged player or advanced campaign");
            const auto &v=game.at("villages").front();
            if (v.at("buildings").empty() || !v.contains("entry") || !v.contains("center") ||
                v.at("suppress")!=game.at("suppressed")) throw std::runtime_error("Incomplete settlement");
            const Json options={{"enabled",true},{"language","es"},{"seen",Json::array()}};
            SessionProbe session({{"action","start"},{"snapshot",snapshot},{"tutorial",options}});
            session.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
            if (session.guide("center").is_null() ||
                !session.send({{"action","recommended"}}).at("center").get<bool>())
                throw std::runtime_error("Unplayable settlement");
            sowAndHire(session,label);
            session.close();
            if (spatial_body_count()) throw std::runtime_error("Settlement leaked workers");
            ++checked;
        } catch (const std::exception &error) {
            throw std::runtime_error("Random "+label+" seed "+std::to_string(seed)+": "+error.what());
        }
    };
    for (int biome=0;biome<6;++biome) for (int culture=0;culture<5;++culture)
        open(biome,culture,1798440000000ULL+biome*1237+culture*71,culture==0);
    for (auto seed:{0ULL,4294967295ULL,4294967296ULL,4294967300ULL})
        open(0,0,seed,false);
    std::cout << "Random sites: " << checked << " settlements with planting and four hires including seed boundaries\n";
}
} // namespace wild::campaign::test
