#include "../campaign/native-session.h"
#include "../campaign/initial-site.h"
#include "../world-frame.h"
#include "../world-terrain-state.h"
#include "frame-reader.h"
#include <emscripten/emscripten.h>
#include <array>
#include <exception>
#include <stdexcept>
#include <vector>

extern "C" float spatial_water_shore_anywhere(float, float);
extern "C" float spatial_wetland_mask_resident(float, float);

namespace {
using namespace wild::campaign;
using wild::terrain::World;
// A dedicated worker owns one session. JS copies the reply before sending
// another command. Never transfer views of the spatial engine's live memory.
std::unique_ptr<NativeSession> session;
std::vector<char> input;
std::string_view reply;
std::string error;
struct Ground {
    std::vector<float> tiles, water, props;
    std::vector<unsigned char> masks;
    std::string metadata;

    // As on desktop, finish the frame read before creating the simulation.
    // Selecting extra chunks on a running campaign can change its residency.
    void read(const nlohmann::json &state) {
        World map(World::Use::Frame);
        map.open(state);
        nlohmann::json meta{{"seed",map.seed},{"biome",map.biome},{"x",map.x},{"z",map.z}};
        meta["villages"]=state.at("villages");
        metadata=meta.dump();
        int id=0;
        constexpr int r=World::radius;
        for (int z=map.cz-r;z<=map.cz+r;++z) for (int x=map.cx-r;x<=map.cx+r;++x,++id) {
            map.select(x,z);
            const auto part=readTerrainChunk(x,z);
            tiles.insert(tiles.end(),{float(x),float(z)});
            tiles.insert(tiles.end(),part.heights.begin(),part.heights.end());
            tiles.insert(tiles.end(),part.colors.begin(),part.colors.end());
            masks.insert(masks.end(),part.mask.begin(),part.mask.end());
            if (props.size()/7+part.props.size()>65536) throw std::length_error("Too many props");
            for (const auto &p:part.props)
                props.insert(props.end(),{p.x,p.y,p.z,p.scale,p.yaw,p.radius,float(p.slot)});
            if (part.water.empty()) continue;
            constexpr int samples=World::side*2+1;
            if (water.size()+2+part.water.size()+samples*samples>4*1024*1024)
                throw std::length_error("Water staging limit");
            water.insert(water.end(),{float(id),float(part.water.size())});
            water.insert(water.end(),part.water.begin(),part.water.end());
            const auto sample=map.biome==2 ? spatial_wetland_mask_resident : spatial_water_shore_anywhere;
            for (int j=0;j<samples;++j) for (int i=0;i<samples;++i)
                water.push_back(sample((x-.5f)*World::side+i*.5f,(z-.5f)*World::side+j*.5f));
        }
    }
};
Ground ground;

struct Span { const void *data; size_t bytes; };
static_assert(sizeof(Span)==8);
std::array<Span,6> spans{};
template<class T> Span span(const T &v) { return {v.data(),v.size()*sizeof(typename T::value_type)}; }
}

extern "C" {
EMSCRIPTEN_KEEPALIVE char *campaign_input(size_t size) {
    if (!size || size>FrameReader::maxJson) return nullptr;
    input.resize(size);
    return input.data();
}
EMSCRIPTEN_KEEPALIVE void campaign_close() {
    session.reset();
    ground={};
    reply={};
    spans={};
}
EMSCRIPTEN_KEEPALIVE const char *campaign_error() { return error.c_str(); }
EMSCRIPTEN_KEEPALIVE const Span *campaign_submit(int terrain) {
    try {
        error.clear();
        std::string_view command(input.data(),input.size());
        std::string resolved;
        if (!session) {
            auto start=nlohmann::json::parse(command);
            if (start.at("action")!="start") throw std::invalid_argument("Expected start");
            auto &snapshot=start.at("snapshot").get_ref<std::string &>();
            if (start.value("generateVillage",false)) {
                snapshot=resolveSite(snapshot,start.at("reference").get_ref<const std::string &>());
                start.erase("reference");
                start.erase("generateVillage");
                resolved=start.dump();
                command=resolved;
            }
            if (terrain) ground.read(nlohmann::json::parse(snapshot));
            session=std::make_unique<NativeSession>("engine",".");
        } else if (terrain) throw std::invalid_argument("Unexpected terrain request");
        reply=session->submit(command);
        spans={span(reply),span(ground.metadata),span(ground.tiles),span(ground.masks),span(ground.water),span(ground.props)};
        return spans.data();
    } catch (const std::exception &e) {
        error=e.what();
        campaign_close();
        return nullptr;
    }
}
EMSCRIPTEN_KEEPALIVE void campaign_release_ground() { ground={}; }
}
