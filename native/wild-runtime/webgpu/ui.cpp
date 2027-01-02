#include "../wild-ui.h"
#include "../campaign/native-slot.h"
#include "../campaign/worker-view.h"
#include "../hud-header.h"
#include "../hud-feedback.h"
#include "ui-pass.h"
#include "slot-menu.h"
#include "sky-pass.h"
#include "../world-camera.h"
#include "camera-solids.h"
#include "../world-guide.h"
#include "../world-composition.h"
#include "../world-reveal.h"
#include "../world-camera-motion.h"
#include "../world-ground-pick.h"
#include "../ground-grid.h"
#include "terrain-pass.h"
#include "../camera-window.h"
#include "water-pass.h"
#include "prop-pass.h"
#include "ground-publication.h"
#include "../world-visible-plan.h"
#include <unordered_map>
#include "../world-sun.h"
#include "placement-plan.h"
#include "actor-scene.h"
#include "field-voices.h"
#include "music-cues.h"
#include "score.h"
#include "defense-pass.h"
#include "vortex-pass.h"
#include <array>
#include "shaders.h"
#include <emscripten/emscripten.h>
#include <emscripten/html5_webgpu.h>
#include <cstdio>
#include <memory>

namespace {
constexpr unsigned panoramaSize = 2048 * 1024 * 4;
constexpr unsigned maxGroundPack = 5 * 1024 * 1024;
constexpr unsigned slopeBytes = 256 * 256 * 4, envBytes = 256 * 128 * 4,
                   waterMaps = slopeBytes + 2 * envBytes;
using wild::webgpu::GroundPublication;
using wild::webgpu::WetTile;
EM_JS(void, captureImage, (unsigned x, unsigned y, unsigned w, unsigned h, unsigned tw, unsigned th), {
    Module["wildPhoto"](x, y, w, h, tw, th);
});
static void takePhoto(unsigned w, unsigned h) {
    const auto r = wild::preview::crop(w, h);
    captureImage(r.x, r.y, r.w, r.h, wild::preview::width, wild::preview::height);
}
int worldMode = wild::render::Wsr;
struct Screen {
    bool capture = false;
    std::vector<WetTile> tiles;
    wild::render::Meadow meadow;
    std::vector<wild::render::WorldInstance> cover;
    std::vector<wild::render::InstanceBatch> coverBatches;
    wild::sun::Matrix sun{};
    bool placementReady = false, shadowsReady = false;

    float heightAt(float x, float z) const {
        return wild::TerrainSurface{tiles}.heightAt(x, z);
    }

    using Plan = wild::webgpu::PlacementPlan;
    using Page = wild::webgpu::PlacementPage;
    struct Resident {
        unsigned id;
        size_t batch;
    };
    Plan current, incoming;
    wild::webgpu::CameraSolids solids;
    std::vector<Resident> resident;
    nlohmann::json villages;
    std::vector<uint8_t> staging;
    wild::webgpu::FieldVoices fieldVoices;
    wild::webgpu::MusicCues musicCues;
    wild::webgpu::Score score;
    unsigned uploads = 0, shadowPasses = 0;
    bool staged = false;
    static Page *page(Plan &plan, unsigned id) {
        const auto i =
            std::find_if(plan.pages.begin(), plan.pages.end(), [&](const auto &p) { return p.id == id; });
        return i == plan.pages.end() ? nullptr : &*i;
    }

    int place(unsigned size) {
        if (!terrainReady || !size || size > staging.size())
            return -1;
        staged = false;
        auto state = nlohmann::json::parse(staging.begin(), staging.begin() + size, nullptr, false);
        if (!state.is_object())
            return -1;
        // The buildings of this surface arrive once, separate from the live WGP1 view.
        if (placementReady) {
            if (state.contains("villages"))
                return -1;
            state["villages"].swap(villages);
        }
        staged = incoming.build(state, focus[0], focus[2], [&](float x, float z) { return heightAt(x, z); });
        if (staged && !placementReady) {
            homeX = focus[0];
            homeZ = focus[2];
            wild::villageFocus(homeX, homeZ, biome, !state.at("structures").empty(), incoming.items());
            populated = !incoming.items().empty();
            homeCamera.reset();
        }
        if (placementReady || staged)
            state["villages"].swap(villages);
        return staged ? int(incoming.count) : -1;
    }

    int missing() const {
        if (staged)
            for (const auto &p : incoming.pages) {
                // The center has a dedicated page per culture, separate from the village units.
                const bool initial=!placementReady && !p.names.empty() &&
                    (p.names.front().rfind("crop:",0)==0 ||
                     (p.names.front().rfind("house:",0)==0 && std::any_of(villages.begin(),villages.end(),
                         [&](const auto &v){ return v.value("culture","")==p.names.front().substr(6); })));
                if ((p.grouped.size() || initial) &&
                    std::none_of(resident.begin(), resident.end(),
                                                         [&](const auto &r) { return p.id == r.id; }))
                    return int(p.id);
            }
        return -1;
    }

    size_t wallAtlas = SIZE_MAX;
    static bool wall(const Page &p) {
        return !p.names.empty() && p.names.front().rfind("wall:",0)==0;
    }
    bool loaded(unsigned id) const {
        return std::any_of(resident.begin(),resident.end(),[&](const auto &r){return r.id==id;});
    }
    int wallPage() const {
        if (!placementReady || !actors.actions.wallMode()) return -1;
        const auto &materials = wild::campaign::workforce::model::wallMaterials;
        const auto m = size_t(actors.actions.wallMaterial());
        if (m >= std::size(materials)) return -1;
        const auto prefix = std::string("wall:")+materials[m].id+"_";
        for (const auto &p : current.pages)
            if (wall(p) && p.names.front().rfind(prefix,0)==0 && !loaded(p.id)) return int(p.id);
        return -1;
    }

    bool addPage(unsigned id, const uint8_t *src, size_t size) {
        const auto *p = page(staged ? incoming : current, id);
        if (!p || loaded(id) || (staged ? missing()!=int(id) : !placementReady || !wall(*p)))
            return false;
        std::vector<wild::webgpu::PropMesh> meshes;
        std::vector<wild::webgpu::PropTexture> textures;
        std::vector<wild::geometry::Payload> geometry;
        if (!p || !wild::webgpu::propPage(src, size, 0, meshes, textures, geometry, &p->names))
            return false;
        const size_t slot = objects.batchCount();
        // Keep the last complete placement visible while other pages are in flight.
        if (!objects.append(device, format, propVertex, propFragment, sky.dayView(), sky.nightView(),
                            sky.skySampler(), terrain.shadowView(), terrain.shadowSampler(), meshes, textures, geometry,
                            nullptr, nullptr, wall(*p) ? wallAtlas : SIZE_MAX))
            return false;
        if (wall(*p) && wallAtlas == SIZE_MAX) wallAtlas = slot;
        for (size_t i = 0; i < meshes.size(); ++i)
            solids.catalog.add(p->names[i], meshes[i].vertices, meshes[i].vertexCount);
        resident.push_back({id, slot});
        propsReady = true;
        return true;
    }

    bool applyPlacement() {
        if (!staged || missing() >= 0)
            return false;
        staged = false;
        const auto change = wild::render::placementChange(current.items(), incoming.items());
        if (placementReady && change == wild::render::PlacementChange::none)
            return true;
        const bool relight = shadowsReady && change == wild::render::PlacementChange::structures;
        for (auto &r : resident) {
            auto *from = page(current, r.id);
            auto *to = page(incoming, r.id);
            if (!to) return false;
            if (from && from->grouped.same(to->grouped)) {
                // Preserve visible pulse tags when another page changes.
                std::swap(from->grouped, to->grouped);
                continue;
            }
            if (!objects.update(r.batch, to->grouped, {sun.x, wild::render::shadowResolution}, terrain.selector())) return false;
            uploads++;
        }
        std::swap(current, incoming);
        actors.placementChanged();
        placementReady = true;
        return !relight || prepareSun(false);
    }

    bool prepareSun(bool full = true) {
        if (!placementReady || staged)
            return false;
        const wild::render::ShadowPass plan(full ? wild::render::fullShadow : objects.pendingSun());
        if (plan.empty()) return true;
        if (propsReady && !objects.prepareSun(sunFragment, sun.x, skyVertex, resetSunFragment))
            return false;
        shadowsReady = terrain.renderShadow(plan, [&](auto pass) {
            return !propsReady || objects.encodeSun(pass, plan);
        });
        if (shadowsReady) {
            objects.sunSubmitted();
            shadowPasses++;
        }
        return shadowsReady;
    }
    WildUI ui;
    bool front = false;
    std::unique_ptr<WildUI> selector;
    wild::webgpu::SlotMenu slots;
    wild::webgpu::UiPass pass;
    wild::webgpu::SkyPass sky;
    wild::webgpu::TerrainPass terrain;
    bool skyReady = false, terrainReady = false;
    float focus[3]{}, bounds[4]{};
    bool player = false, paused = false;
    int speed = 1;
    WorldCamera drawnCamera{}, orbitCamera{};
    WorldReveal reveal;
    std::optional<WorldCamera> manualCamera, homeCamera;
    float homeX = 0, homeZ = 0, orbitScale = 1;
    bool populated = false;
    std::uint64_t manualSequence = 0;
    bool cameraDirty = false;
    wild::render::EventFrame raidFrame;
    wild::HudFeedback feedbackHud;
    bool raidHeld = false;

    using Window = wild::terrain::CameraWindow;
    struct Landscape {
        wild::webgpu::TerrainPass::Surface surface;
        wild::webgpu::PropPass::FixedPages props;
        std::unique_ptr<wild::webgpu::WaterPass> water = std::make_unique<wild::webgpu::WaterPass>();
        std::vector<WetTile> visual;
        wild::render::Meadow meadow;
        wild::sun::Matrix sun{};
        Window window;
        float bounds[4]{}, low=0, span=0;
        bool wet=false;
        uint64_t bytes=0;
    };
    struct CameraBuild {
        std::unique_ptr<Landscape> next = std::make_unique<Landscape>();
        GroundPublication ground;
        std::unique_ptr<uint8_t[]> source;
        unsigned pairs=0, words=0, records=0, step=0;
        int serial=0;
    };
    std::unique_ptr<CameraBuild> draft;
    Window window, origin;
    std::vector<WetTile> visual;
    std::unique_ptr<Landscape> pinned;
    int cameraRequest[3]{}, cameraSerial=1;
    unsigned arrived=0, returned=0;
    uint64_t activeBytes=0, peakBytes=0;
    bool refreshShadow=false;
    void exchange(Landscape &b) {
        terrain.exchange(b.surface);
        objects.exchange(b.props);
        std::swap(visual,b.visual);
        std::swap(water,b.water);
        std::swap(waterReady,b.wet);
        std::swap(low,b.low);
        std::swap(span,b.span);
        std::swap(meadow,b.meadow);
        std::swap(sun,b.sun);
        std::swap(bounds,b.bounds);
        std::swap(window,b.window);
        std::swap(activeBytes,b.bytes);
        cameraDirty=refreshShadow=true;
    }
    void returnHome() {
        draft.reset();
        cameraSerial = cameraSerial==INT32_MAX ? 1 : cameraSerial+1;
        if (!pinned) return;
        exchange(*pinned);
        pinned.reset();
        ++returned;
    }
    float cameraHeight(float x,float z) const {
        return pinned ? wild::TerrainSurface{visual}.heightAt(x,z) : heightAt(x,z);
    }
    const int *request() {
        if (!placementReady || staged || !manualCamera || tiles.size()!=25) return nullptr;
        const auto target=window.next(manualCamera->x,manualCamera->z);
        if (target==window || target==origin ||
            std::hypot(manualCamera->x-homeX,manualCamera->z-homeZ)<8.f) return nullptr;
        cameraRequest[0]=target.x;
        cameraRequest[1]=target.z;
        cameraRequest[2]=cameraSerial;
        return cameraRequest;
    }
    bool moveCamera(int action, float dx, float dy, float oldX, float oldY,
                    float otherX = 0, float otherY = 0) {
        if (!action) {
            raidFrame.cancel();
            raidFrame.manual = false;
            returnHome();
            const auto target=wild::primaryHome(homeX,homeZ,current.items());
            manualCamera.reset();
            if (target.built) {
                auto ground=[&](float x,float z){return heightAt(x,z);};
                manualCamera=wild::homeOrbit(target.x,target.z,biome,true,orbitScale,ground);
                wild::liftCamera(*manualCamera,ground);
            }
            manualSequence = actors.tutorial.goal ? actors.tutorial.goal->sequence : 0;
            cameraDirty = false;
            return true;
        }
        if (!drawnWidth || !terrainReady || !std::isfinite(dx) || !std::isfinite(dy) ||
            !std::isfinite(oldX) || !std::isfinite(oldY))
            return false;
        // A gesture takes over from the current view, even halfway through a guided flight.
        const auto seq = actors.tutorial.goal ? actors.tutorial.goal->sequence : 0;
        if (action == 7) {
            // Escape drops the site. Keep the last orbit, before temporary
            // roof clearance, unless a newer manual gesture already owns it.
            if (!seq || manualSequence != seq) {
                manualCamera = orbitCamera;
                cameraDirty = false;
            }
            manualSequence = 0;
            return true;
        }
        auto cam = manualCamera && manualSequence == seq ? *manualCamera : orbitCamera;
        switch (action) {
        case 1: wild::panCamera(cam, window.centerX(), window.centerZ(), dx, dy); break;
        case 2: wild::orbitCamera(cam, dx, dy); break;
        case 3: wild::zoomCamera(cam, dx); break;
        case 5: cam.x = dx; cam.z = dy; break;
        case 4:
            wild::pinchCamera(cam, window.centerX(), window.centerZ(), drawnWidth, drawnHeight, otherX, otherY,
                              oldX, oldY, dx, dy);
            break;
        case 6: wild::touchOrbit(cam, dx, dy, drawnHeight); break;
        default: return false;
        }
        if (action==5 || (pinned && (window.next(cam.x,cam.z)==origin ||
            std::hypot(cam.x-homeX,cam.z-homeZ)<8.f))) {
            if (!std::isfinite(heightAt(cam.x,cam.z))) return false;
            returnHome();
        }
        if (!std::isfinite(cam.yaw) || !std::isfinite(cam.distance) || !std::isfinite(cameraHeight(cam.x,cam.z)))
            return false;
        raidFrame.interrupt();
        manualCamera = cam;
        manualSequence = seq;
        cameraDirty = true;
        return true;
    }
    unsigned drawnWidth = 0, drawnHeight = 0;
    float pick[2]{};
    unsigned biome = 0;
    wild::webgpu::PropPass objects;
    wild::webgpu::ActorScene actors;
    wild::webgpu::DefensePass defense;
    wild::webgpu::VortexPass vortex;
    wild::engine::UiSpace hudSpace;
    TutorialPanelRect guideViewport;
    double guideLast = -1;
    wild::render::GuideTravel travel;
    wild::render::CameraFocus guideFocus;
#ifdef WILD_WEB_PROBE
    bool showVortex = true;
#endif
    struct Commands {
        Screen &s;
        WGPURenderPassEncoder pass;
        const wild::WorldScene &scene;
        const float *vp;
        bool sky() { return s.sky.encode(pass, scene); }
        bool terrain() { return s.terrain.encode(pass, scene, vp); }
        bool contacts() {
            if (s.propsReady) s.objects.contacts(pass, scene);
            s.terrain.bindContacts(pass);
            return s.actors.contacts(pass, scene, vp);
        }
        bool props() { return s.objects.encode(pass, scene, vp); }
        bool actors() { return s.actors.drawWorld(pass); }
        bool water() { return s.water->encode(pass, scene, vp); }
        bool effects() { return s.defense.encode(pass, scene, vp); }
        size_t actorCount() const { return s.actors.visibleCount(); }
        const WorldActor *actor(size_t i) const { return s.actors.visibleActor(i); }
        bool vortex(const wild::defense::GuardianVortex &u, bool portrait) {
#ifdef WILD_WEB_PROBE
            if (!s.showVortex) return true;
#endif
            return s.vortex.encode(pass, u, portrait);
        }
        void beginPortrait() {
            const auto &r = s.guideViewport;
            const float sx = float(s.raster.w) / s.width, sy = float(s.raster.h) / s.height;
            wgpuRenderPassEncoderSetViewport(pass, r.x*sx, r.y*sy, r.w*sx, r.h*sy, 0, .0001f);
        }
        bool portrait() { return s.actors.drawPortrait(pass); }
        void endPortrait() { wgpuRenderPassEncoderSetViewport(pass, 0, 0, s.raster.w, s.raster.h, 0, 1); }
    };
    wild::render::EffectMesh effectMesh;
    std::vector<WorldEffect> guideEffects;
    // The effect mesh and resident crop tags must consume the same bounded
    // composition. Both backing vectors remain valid through this submission.
    const std::vector<WorldEffect> *prepareDefense() {
        const auto *aim = player ? actors.actions.previewControls() : nullptr;
        const auto *flight = actors.flight ? &*actors.flight : nullptr;
        const auto &effects = wild::render::composeEffects(guideEffects, actors.effects(), aim, travel,
            flight, drawnCamera, width, height, [this](float x, float z) { return heightAt(x, z); });
        // Only a confirmed placement waiting on geometry raises dust. The
        // preview and a cancelled or rejected stroke never enter this plan.
        auto *building = staged && placementReady ? page(incoming,unsigned(missing())) : nullptr;
        if (building && wall(*building)) {
            const auto &names = building->names;
            const auto waiting = [&](const WorldItem &item) {
                return item.mesh.find("_hoja")==std::string::npos &&
                       std::find(names.begin(),names.end(),item.mesh)!=names.end();
            };
            if (&effects != &guideEffects) guideEffects = effects;
            const auto &items = incoming.items();
            const auto walls = std::count_if(items.begin(),items.end(),waiting);
            const auto stride = std::max<std::size_t>(1,(walls+23)/24);
            const float clock = float(actorNow()%1200)*.001f;
            unsigned n = 0;
            for (const auto &i : items) {
                if (guideEffects.size() >= WorldEffect::limit) break;
                if (!waiting(i) || n++%stride) continue;
                const float t = actors.reducedMotion() ? .22f : std::fmod(clock+.37f*(n/stride),1.2f);
                const float length = float(wild::campaign::workforce::model::wallUnit)*i.scale*i.scaleX;
                guideEffects.push_back({"field-build",i.x,i.y,i.z,length,t,1.2f,i.yaw});
            }
            effectMesh.publish(guideEffects);
        } else effectMesh.publish(effects);
        if (effectMesh.prepare(wild::TerrainSurface{tiles}, actors.markers(), actors.guardian(),
                               actors.guardianAsset(), drawnCamera,width,height) && !defense.update(effectMesh.vertices())) {
            effectMesh.invalidate();
            return nullptr;
        }
        return &effectMesh.effects();
    }
#ifdef WILD_WEB_PROBE
    bool closeup = false, portrait = false;
    float portraitYaw = 0;
    float subject[3]{};
#endif
    std::uint64_t actorNow() const {
        auto now = std::uint64_t(emscripten_get_now());
#ifdef WILD_WEB_PROBE
        now += actorTimeOffset;
#endif
        return now;
    }
    int installActor(unsigned id) {
        if (!terrainReady || !actors.name(id)) return 0;
        if (actors.discardObsolete(id)) return 2;
        if (!actors.initialized || !actors.install(id, actorNow()))
            return false;
        if (id == wild::actors::guardianId) effectMesh.invalidate();
        return true;
    }
    wild::render::BiomeProps propRows;
    unsigned nextProp = 0;
    bool propsReady = false;
    std::unique_ptr<wild::webgpu::WaterPass> water=std::make_unique<wild::webgpu::WaterPass>();
    bool waterReady = false;
    unsigned waterSeed = 0;
    float low = 0, span = 0;
    bool loadWater(const uint8_t *maps, const GroundPublication &ground) {
        const auto &bed = ground.bed;
        const auto &vertices = ground.water;
        low = bed.low;
        span = bed.span;
        waterReady = water->init(device, format, terrainVertex, waterFragment, sky.dayView(), sky.nightView(),
                                sky.skySampler(), terrain.shadowView(), terrain.shadowSampler(), maps,
                                maps + slopeBytes, maps + slopeBytes + envBytes, bed.pixels.data(), bed.width,
                                bed.height, vertices.data(), vertices.size());
        return waterReady;
    }
    bool finishCamera(CameraBuild &job,const uint8_t *maps,const uint8_t *rows) {
        auto &b=*job.next;
        auto &g=job.ground;
        if (b.visual.size()!=25 || b.visual[12].cx!=b.window.x || b.visual[12].cz!=b.window.z)
            return false;
        b.meadow=std::move(g.meadow);
        std::copy_n(meadow.meshes,3,b.meadow.meshes);
        std::copy_n(meadow.reach,3,b.meadow.reach);
        std::copy_n(g.extent.bounds,4,b.bounds);
        b.sun=g.extent.sunProjection();
        b.bytes=(g.vertices.size()+g.water.size())*sizeof(wild::GroundVertex)+g.mesh.indices.size()*2+
            g.mesh.meshlets.size()*sizeof(wild::geometry::Meshlet)+g.bed.pixels.size();
        if (b.bytes>(24u<<20) || !terrain.build(b.surface,format,g.vertices,g.mesh,geometrySelector))
            return false;
        b.bytes+=b.surface.selection->scratch();
        wild::render::BiomeProps props;
        if (!props.assignRows(rows,job.records) ||
            !objects.build(b.props,props,{b.sun.x,wild::render::shadowResolution},terrain.selector()))
            return false;
        for (const auto &p : b.props.pages)
            b.bytes+=p->storageBytes_+2*p->idBytes_+p->selectionBytes_;
        if (b.bytes>(64u<<20)) return false;
        if (job.words) {
            b.wet=true;
            b.low=g.bed.low;
            b.span=g.bed.span;
            if (!b.water->init(device,format,terrainVertex,waterFragment,sky.dayView(),sky.nightView(),
                sky.skySampler(),terrain.shadowView(),terrain.shadowSampler(),maps,maps+slopeBytes,
                maps+slopeBytes+envBytes,g.bed.pixels.data(),g.bed.width,g.bed.height,
                g.water.data(),g.water.size())) return false;
        }
        // Count only camera-specific allocations. Mesh/texture references
        // and the live placement batches are independent of the visit count.
        peakBytes=std::max(peakBytes,activeBytes+b.bytes);
        exchange(b);
        if (!pinned) pinned=std::move(job.next);
        ++arrived;
        return true;
    }
    int advanceCamera() {
        const auto *r=request();
        if (!draft || !r || r[2]!=draft->serial || draft->next->window!=Window{r[0],r[1]}) return 0;
        auto &job=*draft;
        const auto where=job.next->window;
        const unsigned size=25*GroundPublication::tileBytes+job.pairs*GroundPublication::pairBytes;
        const auto *maps=job.source.get()+size;
        const auto *payload=maps+(job.words ? waterMaps : 0);
        const double start=emscripten_get_now();
        do {
            if (!job.ground.read(biome,waterSeed,where.centerX(),where.centerZ(),job.source.get(),size,
                job.pairs,job.next->visual,payload,job.words,job.step)) return -1;
            if (++job.step==25)
                return finishCamera(job,maps,payload+job.words*sizeof(float)) ? 2 : -1;
        } while (emscripten_get_now()-start<2.);
        return 1;
    }
    void resetLandscape() {
        returnHome();
        // A replacement updates the resident terrain and Home target, never the current shot.
        if (drawnWidth) manualCamera = orbitCamera;
        manualSequence = 0;
        homeCamera.reset();
        refreshShadow=false;
        objects.release();
        water->release();
        terrain.resetLandscape();
        terrainReady = placementReady = staged = shadowsReady = waterReady = propsReady = false;
        nextProp = 0;
        low = span = 0;
        tiles.clear();
        resident.clear();
        wallAtlas = SIZE_MAX;
        solids = {};
        villages.clear();
        current = {};
        incoming = {};
        propRows = {};
        cameraDirty = true;
    }
    bool loadGround(unsigned index, float x, float z, unsigned seed, unsigned pairs, uint8_t *src,
                    size_t size, unsigned words) {
        if (!skyReady || terrainReady || size < 24) return false;
        const unsigned packBytes = wild::wgl::word(src + 16);
        if (packBytes < 24 || packBytes > maxGroundPack || size <= packBytes) return false;
        const auto *maps = src + size;
        GroundPublication ground;
        std::vector<wild::geometry::Payload> geometry;
        std::vector<wild::webgpu::PropMesh> meshes;
        std::vector<wild::webgpu::PropTexture> textures;
        const std::vector<std::string> names{"ground", "tuft", "verge"};
        if (!wild::webgpu::propPage(src, packBytes, 0, meshes, textures, geometry, &names) ||
            textures.size() != 1 || textures[0].bc7 || textures[0].width != 1024 || textures[0].height != 1024)
            return false;
        try {
            if (!ground.read(index, seed, x, z, src + packBytes, size - packBytes, pairs, tiles,
                             words ? maps + waterMaps : nullptr, words)) return false;
            effectMesh.invalidate();
            meadow = std::move(ground.meadow);
            std::unordered_map<std::string, size_t> byName;
            for (size_t i = 0; i < names.size(); ++i) byName.emplace(names[i], i);
            if (!meadow.bind(byName, meshes)) return false;
        } catch (const std::exception &e) {
            std::fprintf(stderr, "Terrain hierarchy: %s\n", e.what());
            return false;
        }
        const auto &mid=tiles[tiles.size()/2];
        origin=window={mid.cx,mid.cz};
        homeX = focus[0] = x;
        focus[1] = ground.focusY;
        homeZ = focus[2] = z;
        std::copy_n(ground.extent.bounds, 4, bounds);
        sun = ground.extent.sunProjection();
        biome = index;
        waterSeed = seed;
        // Mip generation uses the owned upload's atlas as scratch after reading the WGL directory.
        auto *atlas = src + (textures[0].pixels - src);
        if (!terrain.init(device, format, terrainVertex, terrainFragment, sky.dayView(), sky.nightView(),
                          sky.skySampler(), atlas, 1024, 1024, ground.vertices, ground.mesh, geometrySelector))
            return false;
        if (!terrain.initContacts(format, contactVertex, contactFragment)) return false;
        // The shared sky and shadow views now exist. Compile actor pipelines
        // while loading the world, before the first publication can move it.
        if (!actors.initialized) {
            actors.initialized =
                actors.pass.init(device, format, actorVertex, actorFragment,
                                 sky.dayView(), sky.nightView(), sky.skySampler(), terrain.shadowView(),
                                 terrain.shadowSampler(), speakingVertex);
        }
        if (!actors.initialized) return false;
        const wild::webgpu::PropPass::MovingPage page{
            terrain.groundView(), terrain.groundSampler()};
        if (!objects.append(device, format, propVertex, propFragment, sky.dayView(), sky.nightView(),
                            sky.skySampler(), terrain.shadowView(), terrain.shadowSampler(), meshes,
                            textures, geometry, nullptr, &page)) return false;
        terrainReady = !words || loadWater(maps, ground);
        return terrainReady;
    }
    WGPUDevice device = nullptr;
    WGPUSurface surface = nullptr;
    WGPUTextureFormat format{};
    unsigned width = 0, height = 0;
    wild::render::WorldSize raster{};
    bool open(bool bgra, const uint8_t *pixels, unsigned w, unsigned h) {
        device = emscripten_webgpu_get_device();
        if (!device)
            return false;
        format = bgra ? WGPUTextureFormat_BGRA8Unorm : WGPUTextureFormat_RGBA8Unorm;
        if (!pass.init(device, format, vertexSource, fragmentSource, pixels, w, h))
            return false;
        const auto instance = wgpuCreateInstance(nullptr);
        if (!instance)
            return false;
        WGPUSurfaceDescriptorFromCanvasHTMLSelector html{};
        html.chain.sType = WGPUSType_SurfaceDescriptorFromCanvasHTMLSelector;
        html.selector = "#wild";
        WGPUSurfaceDescriptor sd{};
        sd.nextInChain = &html.chain;
        surface = wgpuInstanceCreateSurface(instance, &sd);
        wgpuInstanceRelease(instance);
        return surface != nullptr;
    }
#ifdef WILD_WEB_PROBE
    std::uint64_t actorTimeOffset = 0;
#endif
    bool submit(unsigned w, unsigned h, const UiVertex *v, size_t n, wild::WorldScene *scene = nullptr,
                const wild::render::visible_plan::Projection *projection = nullptr, bool page = false) {
        const float *vp = projection ? projection->vp.x : nullptr;
        if (!w || !h || w > 8192 || h > 8192)
            return false;
        if (w != width || h != height) {
            WGPUSurfaceConfiguration cfg{};
            cfg.device = device;
            cfg.width = w;
            cfg.height = h;
            cfg.presentMode = WGPUPresentMode_Fifo;
            cfg.usage = WGPUTextureUsage_RenderAttachment;
            cfg.format = format;
            wgpuSurfaceConfigure(surface, &cfg);
            width = w;
            height = h;
        }
        const int mode = vp ? worldMode : wild::render::Native;
        raster = wild::render::worldSize(w,h,mode);
        if (vp && scene) {
            scene->visual[2] = float(raster.w);
            scene->visual[3] = float(raster.h);
        }
        const auto *effects = &actors.effects();
        if (vp && scene && skyReady) {
            if (!actors.prepare(*scene, wild::TerrainSurface{tiles}, current.items(),
                                guideViewport.w > 0, travel.seconds(), actorNow()))
                return false;
            effects = prepareDefense();
            if (!effects) return false;
        }
        WGPUSurfaceTexture next{};
        wgpuSurfaceGetCurrentTexture(surface, &next);
        if (!next.texture)
            return false;
        auto target = wgpuTextureCreateView(next.texture, nullptr);
        bool drawn = target &&
                     pass.draw(
                         target, w, h, v, n,
                         [&](WGPUCommandEncoder encoder) {
                             if (!scene || !vp) return true;
                             const auto &view = projection->selection;
                             if (propsReady) {
                                 const wild::render::CropPulses pulses(*effects);
                                 for (const auto &r : resident) {
                                     auto *p = this->page(current, r.id);
                                     if (p && !objects.selectPlacement(r.batch, *scene, pulses,
                                                                        p->grouped, p->names)) return false;
                                 }
                                 cover.clear();
                                 coverBatches.clear();
                                 wild::render::visible_plan::gatherCover(*scene, view, meadow, current.items(),
                                                                         scene->visual[0], cover, coverBatches);
                                 if (!objects.updateMoving(terrain.selector(), cover, coverBatches)) return false;
                             }
                             return terrain.select(encoder, view) && (!propsReady || objects.select(encoder, view));
                         },
                         [&](WGPURenderPassEncoder encoder) {
                             if (!scene) return true;
                             Commands commands{*this, encoder, *scene, vp};
                             const wild::render::Layers layers{skyReady, vp != nullptr, propsReady,
                                 waterReady, defense.count() != 0, actors.portrait(), float(w), float(h),
                                 guideViewport.w, guideViewport.h};
                             return wild::render::compose(commands, layers, vp);
                         },
                         page, vp && capture ? takePhoto : nullptr, mode);
        if (target)
            wgpuTextureViewRelease(target);
        wgpuTextureRelease(next.texture);
        return drawn;
    }
    ~Screen() {
        vortex.release();
        defense.release();
        actors.pass.release();
        pinned.reset();
        objects.release();
        water->release();
        terrain.release();
        sky.release();
        pass.release();
        if (surface)
            wgpuSurfaceRelease(surface);
        if (device)
            wgpuDeviceRelease(device);
    }
};
std::unique_ptr<Screen> screen;
std::unique_ptr<uint8_t[]> upload;
size_t bytes = 0;
std::unique_ptr<uint8_t[]> slotBuffer;
size_t slotBytes = 0;
} // namespace

extern "C" {
EMSCRIPTEN_KEEPALIVE unsigned wildSowingTimeout() { return WorldControls::sowingTimeoutMs; }
EMSCRIPTEN_KEEPALIVE uint8_t *wildReserve(unsigned n) {
    upload.reset();
    bytes = 0;
    if (screen && ((screen->terrainReady ? n > 48 * 1024 * 1024
                    : !screen->skyReady ? n != 2 * panoramaSize
                                        : (n <= 1024 * 1024 * 4 ||
                                           n > maxGroundPack + GroundPublication::maxBytes + waterMaps + 16 * 1024 * 1024))))
        return nullptr;
    if (n < 20 || n > 100u * 1024 * 1024)
        return nullptr;
    upload.reset(new (std::nothrow) uint8_t[n]);
    if (upload)
        bytes = n;
    return upload.get();
}
static int openUi(int bgra, bool front) {
    if (screen || !upload)
        return 0;
    auto data = std::move(upload);
    auto s = std::make_unique<Screen>();
    auto &ui = s->ui;
    s->front = front;
    const char *names[] = {"white", "hud-rail", "hud-clock", "hud-inset", "hud-coin", "hud-days", "hud-options", "hud-danger", "notice"};
    const char *title[] = {"white", "logo", "full-biome0", "door-new", "door-continue"};
    auto report = [](const char *format, auto... args) {
        if constexpr (sizeof...(args) == 0)
            std::fputs(format, stderr);
        else
            std::fprintf(stderr, format, args...);
    };
    const auto *rgba = front ? ui.parseAtlas(data.get(), bytes, title, report)
                             : ui.parseAtlas(data.get(), bytes, names, report);
    if (front) rgba = ui.reservePhotos(rgba);
    if (!rgba || !s->open(bgra, rgba, ui.width, ui.height))
        return 0;
    std::vector<uint8_t>().swap(ui.pixels);
    screen = std::move(s);
    return 1;
}
EMSCRIPTEN_KEEPALIVE int wildOpen(int bgra) { return openUi(bgra, false); }
EMSCRIPTEN_KEEPALIVE void wildSetWorldMode(int mode) { worldMode = std::clamp(mode,0,3); }
EMSCRIPTEN_KEEPALIVE int wildFront(int bgra) { return openUi(bgra, true); }
EMSCRIPTEN_KEEPALIVE int wildHome(int english, int sound, int resume) {
    if (!screen || !screen->front || screen->selector)
        return 0;
    auto &menu = screen->slots.menu;
    menu = WildMenu{};
    menu.compactHome = true;
    menu.english = english;
    menu.musicOn = sound;
    menu.show("home", resume ? "continue" : "new");
    return 1;
}
EMSCRIPTEN_KEEPALIVE int wildSky() {
    if (!screen || screen->skyReady || !upload || bytes != 2 * panoramaSize)
        return 0;
    auto data = std::move(upload);
    screen->skyReady = screen->sky.init(screen->device, screen->format, skyVertex, skyFragment, data.get(),
                                        data.get() + panoramaSize);
    return screen->skyReady;
}
// Synchronous slot inspection can run in the menu or during play. Do not
// borrow the renderer's staging buffers while an asset upload is pending.
EMSCRIPTEN_KEEPALIVE uint8_t *wildNativeSlotBuffer(unsigned size) {
    slotBuffer.reset();
    slotBytes = 0;
    if (!size || size > 64u * 1024u * 1024u) return nullptr;
    slotBuffer.reset(new (std::nothrow) uint8_t[size]);
    if (slotBuffer) slotBytes = size;
    return slotBuffer.get();
}
EMSCRIPTEN_KEEPALIVE int wildNativeSlot() {
    auto data = std::move(slotBuffer);
    if (!data) return 0;
    try {
        const auto game = nlohmann::json::parse(data.get(), data.get() + slotBytes, nullptr, false);
        return !game.is_discarded() && wild::campaign::nativeSlot(game);
    } catch (const std::exception &) {
        return 0;
    }
}
EMSCRIPTEN_KEEPALIVE uint8_t *wildSlotBuffer(unsigned size) {
    if (!screen || screen->terrainReady || !size || size > 8 * 1024 * 1024)
        return nullptr;
    if (screen->staging.size() < size)
        screen->staging.resize(size);
    return screen->staging.data();
}
EMSCRIPTEN_KEEPALIVE int wildSelector(unsigned size, int english) {
    if (!screen || screen->terrainReady || screen->selector || !size || size > screen->staging.size())
        return 0;
    auto ui = std::make_unique<WildUI>();
    const char *names[] = {"white", "primary", "panel", "zoom", "biome0", "culture0"};
    auto rgba = ui->parseAtlas(screen->staging.data(), size, names, [](const char *, auto...) {});
    if (!rgba || ui->width < 724 || !screen->pass.openPage(ui->width, ui->height, 544, rgba))
        return 0;
    std::vector<uint8_t>().swap(ui->pixels);
    ui->height += 544;
    screen->selector = std::move(ui);
    screen->slots.start(english);
    return 1;
}
EMSCRIPTEN_KEEPALIVE void wildSelectorClose() {
    if (!screen || !screen->selector)
        return;
    screen->pass.closePage();
    screen->selector.reset();
    std::vector<uint8_t>().swap(screen->staging);
}
EMSCRIPTEN_KEEPALIVE int wildPreview(unsigned size) {
    if (!screen || !screen->selector || size != 720 * 540 * 4 || size > screen->staging.size())
        return 0;
    const auto &name = screen->slots.preview;
    auto &ui = *screen->selector;
    if (name.empty() || !screen->pass.writePage(2, ui.height - 542, 720, 540, screen->staging.data()))
        return 0;
    ui.entries[name] = {2, ui.height - 542, 720, 540, 0, 0, 0};
    return 1;
}
EMSCRIPTEN_KEEPALIVE void wildCapture(int enable) {
    if (screen) screen->capture = enable != 0;
}
EMSCRIPTEN_KEEPALIVE const char *wildVisibleSlot(unsigned i) {
    if (!screen || !screen->ui.photoY || i >= WildUI::photoCount) return nullptr;
    return screen->slots.menu.visibleSlot(i).c_str();
}
EMSCRIPTEN_KEEPALIVE int wildBindPhoto(unsigned i, unsigned size) {
    if (!screen || i >= WildUI::photoCount || size > screen->staging.size()) return 0;
    auto &ui = screen->ui;
    const auto &id = screen->slots.menu.visibleSlot(i);
    const auto w = ui.photoWidth, h = ui.photoHeight;
    bool ready = ui.photoY && !id.empty() && size == w * h * 4 &&
                 screen->pass.writePage(i * w, ui.photoY, w, h, screen->staging.data(), true);
    ui.bindPhoto(i, id, ready);
    return ready;
}
EMSCRIPTEN_KEEPALIVE int wildSlots(unsigned size, int english, int failed) {
    return screen && !screen->terrainReady && size && size <= screen->staging.size() &&
           screen->slots.open(screen->staging.data(), size, english, failed);
}
EMSCRIPTEN_KEEPALIVE const char *wildSlotInput(unsigned key, float x, float y, unsigned width, unsigned height) {
    if (!screen || width < 128 || width > 8192 || height < 64 || height > 8192)
        return nullptr;
    // A pointer can arrive between resizing the canvas and the next animation frame.
    screen->slots.menu.resize(width, height);
    return screen->slots.input(key, x, y);
}
EMSCRIPTEN_KEEPALIVE void wildSlotError(unsigned changed) {
    if (screen) {
        auto &menu = screen->slots.menu;
        if (screen->selector) {
            if (menu.screen == "preview")
                screen->slots.input(4, 0, 0);
            menu.showError(menu.english ? "Could not load selection" : "No se pudo cargar la selección");
            return;
        }
        if (changed)
            menu.showError(menu.english ? "Save changed. Nothing was deleted." : "La partida cambió. No se borró nada.");
        else
            menu.showError(menu.english ? "Could not update saves" : "No se pudieron actualizar las partidas");
    }
}
EMSCRIPTEN_KEEPALIVE int wildSlotDraw(unsigned width, unsigned height) {
    if (!screen || (!screen->front && !screen->skyReady) || screen->terrainReady || width < 128 ||
        width > 8192 || height < 64 || height > 8192)
        return 0;
    wild::WorldScene scene{};
    if (!wild::setWorldView(scene, -.47f, .20f, -.86f, width, height))
        return 0;
    auto &menu = screen->slots.menu;
    auto &ui = screen->selector ? *screen->selector : screen->ui;
    menu.resize(width, height);
    ui.begin();
    if (screen->front && !screen->selector && menu.screen != "home") {
        const float cover = std::max(width / 4.f, height / 3.f);
        ui.sprite("full-biome0", width * .5f - 2 * cover, (height - 3 * cover) * .5f, 4 * cover, 3 * cover);
    }
    menu.draw(ui, 0);
    return screen->submit(width, height, ui.vertices.data(), ui.vertices.size(), &scene, nullptr,
                          bool(screen->selector));
}
EMSCRIPTEN_KEEPALIVE int wildRefreshTerrain(unsigned index, float x, float z, unsigned seed, unsigned words, unsigned pairs) {
    if (!screen || !screen->placementReady || screen->staged || !upload ||
        index != screen->biome || seed != screen->waterSeed || words > 4 * 1024 * 1024)
        return 0;
    const unsigned extra = words ? waterMaps + words * sizeof(float) : 0;
    if (bytes <= extra) return 0;
    auto data = std::move(upload);
    screen->resetLandscape();
    return screen->loadGround(index, x, z, seed, pairs, data.get(), bytes - extra, words);
}
EMSCRIPTEN_KEEPALIVE const int *wildCameraRequest() {
    return screen ? screen->request() : nullptr;
}
EMSCRIPTEN_KEEPALIVE int wildCameraStage(int x,int z,int serial,unsigned pairs,unsigned words,unsigned records) {
    auto data=std::move(upload);
    if (!screen || !data || !pairs || pairs>4097 || words>4*1024*1024 || records>65536) return -1;
    const auto *r=screen->request();
    if (!r || r[0]!=x || r[1]!=z || r[2]!=serial) return 0;
    if (bytes!=25*GroundPublication::tileBytes+pairs*GroundPublication::pairBytes+
               (words ? waterMaps : 0)+words*4+records*28) return -1;
    auto job=std::make_unique<Screen::CameraBuild>();
    job->source=std::move(data);
    job->next->window={x,z};
    job->serial=serial;
    job->pairs=pairs;
    job->words=words;
    job->records=records;
    screen->draft=std::move(job);
    return 1;
}
EMSCRIPTEN_KEEPALIVE int wildCameraStep() {
    if (!screen) return 0;
    int result=-1;
    try { result=screen->advanceCamera(); }
    catch (const std::exception &e) { std::fprintf(stderr,"Camera terrain: %s\n",e.what()); }
    if (result!=1) screen->draft.reset();
    return result;
}
EMSCRIPTEN_KEEPALIVE const double *wildCameraStats() {
    if (!screen) return nullptr;
    static double stats[9];
    const auto &s=*screen;
    stats[0]=s.window.x; stats[1]=s.window.z; stats[2]=s.arrived; stats[3]=s.returned;
    stats[4]=s.tiles.size()+s.visual.size(); stats[5]=s.objects.batchCount();
    stats[6]=double(s.activeBytes); stats[7]=double(s.peakBytes); stats[8]=s.draft ? 1 : 0;
    return stats;
}
EMSCRIPTEN_KEEPALIVE int wildTerrain(unsigned index, float x, float z, unsigned seed, unsigned words, unsigned pairs) {
    if (!screen || !upload)
        return 0;
    auto data = std::move(upload);
    if (words > 4 * 1024 * 1024)
        return 0;
    const unsigned extra = words ? waterMaps + words * sizeof(float) : 0;
    if (bytes <= extra || !screen->loadGround(index, x, z, seed, pairs, data.get(), bytes - extra, words))
        return 0;
    if (!screen->vortex.init(screen->device, screen->format, vortexVertex, vortexFragment))
        return 0;
    if (!screen->defense.init(screen->device, screen->format, defenseVertex, defenseFragment))
        return 0;
    return 1;
}
EMSCRIPTEN_KEEPALIVE int wildProps(unsigned biome, unsigned count) {
    if (!screen || !screen->terrainReady || screen->placementReady || screen->propsReady || !upload ||
        screen->biome != biome || count > 65536 || (count != 0) != (screen->nextProp == 0))
        return 0;
    auto data = std::move(upload);
    auto instanceBytes = count * 7 * sizeof(float);
    if (bytes < instanceBytes + 24)
        return 0;
    const auto *pack = data.get() + instanceBytes;
    std::vector<wild::geometry::Payload> geometry;
    std::vector<wild::webgpu::PropMesh> meshes;
    std::vector<wild::webgpu::PropTexture> textures;
    if (!wild::webgpu::propPage(pack, bytes - instanceBytes, screen->nextProp, meshes, textures, geometry))
        return 0;
    const auto slots = unsigned(meshes.size());
    // Validate and group once. Page work visits only slots in this page.
    auto &rows = screen->propRows;
    if (count && !rows.assignRows(data.get(), count)) return 0;
    const auto end = screen->nextProp + slots;

    const auto &sky = screen->sky;
    const auto &terrain = screen->terrain;
    const wild::webgpu::PropPass::BiomePage page{
        rows, screen->nextProp,
        {screen->sun.x, wild::render::shadowResolution}, terrain.selector()};
    if (!screen->objects.append(screen->device, screen->format, propVertex, propFragment,
                                               sky.dayView(), sky.nightView(), sky.skySampler(),
                                               terrain.shadowView(), terrain.shadowSampler(), meshes,
                                               textures, geometry, &page))
        return 0;
    screen->solids.page(biome, screen->nextProp, meshes, rows);
    screen->nextProp = end;
    if (end < 20) return 1;
    rows = {};
    screen->propsReady = true;
    return 2;
}
EMSCRIPTEN_KEEPALIVE uint8_t *wildPlacementBuffer(unsigned size) {
    if (!screen || !screen->terrainReady || !size || size > 8 * 1024 * 1024)
        return nullptr;
    if (screen->staging.size() < size)
        screen->staging.resize(size);
    return screen->staging.data();
}
EMSCRIPTEN_KEEPALIVE const char *wildScoreSlice(unsigned size, unsigned pack, double cursor) {
    if (!screen || size > screen->staging.size() || size > 1024 * 1024 || pack > 1 ||
        !(cursor >= 0 && cursor < 9007199254740992.)) return nullptr;
    try {
        return screen->score.slice(screen->staging.data(), size, pack, uint64_t(cursor));
    } catch (const std::exception &) {
        return nullptr;
    }
}
EMSCRIPTEN_KEEPALIVE const char *wildMusicCue(unsigned size, unsigned current, double now, int paused) {
    if (!screen || size > screen->staging.size()) return nullptr;
    try {
        return screen->musicCues.update(screen->staging.data(), size, current, now, paused != 0);
    } catch (const nlohmann::json::exception &) {
        screen->musicCues = {};
        return nullptr;
    }
}
EMSCRIPTEN_KEEPALIVE const uint32_t *wildFieldAudio(unsigned action, unsigned size) {
    if (!screen || size > screen->staging.size())
        return nullptr;
    const auto &camera = screen->drawnCamera;
    const double x = screen->drawnWidth ? camera.x : screen->focus[0];
    const double z = screen->drawnWidth ? camera.z : screen->focus[2];
    try {
        return screen->fieldVoices.update(action, screen->staging.data(), size, x, z);
    } catch (const nlohmann::json::exception &) {
        screen->fieldVoices.update(3, nullptr, 0, x, z);
        return nullptr;
    }
}
EMSCRIPTEN_KEEPALIVE uint8_t *wildActorBytes(unsigned size) {
    return screen && screen->terrainReady ? screen->actors.reserveBinary(size) : nullptr;
}
EMSCRIPTEN_KEEPALIVE int wildActors(unsigned size, unsigned bytes) {
    if (!screen || !screen->terrainReady || !size || size > screen->staging.size())
        return 0;
    if (!screen->actors.publish(screen->staging.data(), size, bytes,
                                [](float x, float z) { return screen->heightAt(x, z); }, screen->speed, screen->paused,
                                {&screen->solids.catalog, &screen->current.items()}))
        return 0;
    return 1;
}
EMSCRIPTEN_KEEPALIVE const char *wildActorName(unsigned id) { return wild::webgpu::ActorScene::name(id); }
EMSCRIPTEN_KEEPALIVE uint8_t *wildReserveMotion(unsigned motion, unsigned support, unsigned collider,
                                               unsigned recovery, unsigned manifest, unsigned clips) {
    return screen ? screen->actors.reserveMotion(motion, support, collider, recovery, manifest, clips) : nullptr;
}
EMSCRIPTEN_KEEPALIVE int wildInstallMotion(unsigned id) { return screen && screen->actors.installMotion(id); }
EMSCRIPTEN_KEEPALIVE int wildMissingActor() { return screen ? screen->actors.missing(screen->actorNow()) : -1; }
EMSCRIPTEN_KEEPALIVE int wildForecastActor(int id) { return screen && screen->actors.anticipates(id); }
EMSCRIPTEN_KEEPALIVE void wildDeferActor(unsigned id) {
    if (screen) screen->actors.defer(id,screen->actorNow());
}
EMSCRIPTEN_KEEPALIVE uint8_t *wildReserveActor(unsigned n) {
    return screen ? screen->actors.reserve(n) : nullptr;
}
EMSCRIPTEN_KEEPALIVE uint8_t *wildReserveFace(unsigned n) {
    return screen ? screen->actors.reserveFace(n) : nullptr;
}
EMSCRIPTEN_KEEPALIVE int wildInstallActor(unsigned id) { return screen ? screen->installActor(id) : 0; }
EMSCRIPTEN_KEEPALIVE int wildPlace(unsigned size) { return screen ? screen->place(size) : -1; }
EMSCRIPTEN_KEEPALIVE int wildWallPage() { return screen ? screen->wallPage() : -1; }
EMSCRIPTEN_KEEPALIVE int wildPage() { return screen ? screen->missing() : -1; }
EMSCRIPTEN_KEEPALIVE int wildCommitPlacement() { return screen && screen->applyPlacement(); }
#ifdef WILD_WEB_PROBE
EMSCRIPTEN_KEEPALIVE void wildAgeActors() {
    if (screen) screen->actorTimeOffset += wild::render::ActorDemand::graceMs;
}
EMSCRIPTEN_KEEPALIVE unsigned wildMotionStat(unsigned field) {
    return screen ? screen->actors.motionStat(field) : 0;
}
EMSCRIPTEN_KEEPALIVE unsigned wildFacialTargets() { return screen ? screen->actors.targets() : 0; }
EMSCRIPTEN_KEEPALIVE void wildExpression(int on) {
    if (screen)
        screen->actors.showFace(on != 0);
}
EMSCRIPTEN_KEEPALIVE unsigned wildBeamVertices() { return screen ? unsigned(screen->effectMesh.beamCount()) : 0; }
EMSCRIPTEN_KEEPALIVE unsigned wildGuardianDraws() { return screen ? screen->actors.guardianDraws() : 0; }
EMSCRIPTEN_KEEPALIVE void wildVortex(int visible) {
    if (screen)
        screen->showVortex = visible != 0;
}
EMSCRIPTEN_KEEPALIVE unsigned wildDefenseVertices() { return screen ? screen->defense.count() : 0; }
EMSCRIPTEN_KEEPALIVE unsigned wildActorDraws() { return screen ? screen->actors.draws() : 0; }
EMSCRIPTEN_KEEPALIVE unsigned wildLiveDraws() { return screen ? screen->actors.liveDraws() : 0; }
// QA can hold a camera fixed on a published subject, including the comparison without actors.
EMSCRIPTEN_KEEPALIVE int wildFrameSubject(int on) {
    if (!screen)
        return 0;
    if (on == 3) {
        const auto &effects = screen->actors.effects();
        const auto shield = std::find_if(effects.begin(), effects.end(),
                                         [](const WorldEffect &e) { return e.kind == "shield"; });
        if (shield == effects.end())
            return 0;
        screen->subject[0] = shield->x;
        screen->subject[1] = shield->y + shield->radius * .55f;
        screen->subject[2] = shield->z;
    } else if (on) {
        const auto *actor = (on == 4 || on == 5) ? screen->actors.guardian() : screen->actors.target(on == 2);
        if (!actor)
            return 0;
        screen->portraitYaw = actor->yaw;
        screen->subject[0] = actor->x;
        screen->subject[1] = actor->y + (on == 5 ? .57f : on == 4 ? 0.f : on == 2 ? .35f : .85f);
        screen->subject[2] = actor->z;
    }
    screen->portrait = on == 5;
    screen->closeup = on != 0;
    return 1;
}
EMSCRIPTEN_KEEPALIVE unsigned wildPlacementStat(unsigned field) {
    if (!screen)
        return 0;
    switch (field) {
    case 0:
        return screen->current.count;
    case 1:
        return screen->resident.size();
    case 2:
        return screen->uploads;
    case 3:
        return screen->shadowPasses;
    default:
        return 0;
    }
}
#endif
EMSCRIPTEN_KEEPALIVE int wildLoadPage(unsigned id) {
    if (!screen || !upload)
        return 0;
    auto data = std::move(upload);
    return screen->addPage(id, data.get(), bytes);
}
EMSCRIPTEN_KEEPALIVE int wildShadows() { return screen && screen->prepareSun(); }
EMSCRIPTEN_KEEPALIVE int wildHireLeaving() { return screen && screen->actors.tutorial.leaving(); }
EMSCRIPTEN_KEEPALIVE int wildHireInput(int id) {
    if (!screen) return 0;
    auto &tutorial = screen->actors.tutorial;
    const bool submit = tutorial.hire(id);
    return tutorial.leaveAccepted() ? -1 : int(submit);
}
EMSCRIPTEN_KEEPALIVE int wildHireCount(unsigned i) { return screen ? screen->actors.tutorial.count(i) : 0; }
EMSCRIPTEN_KEEPALIVE int wildCameraInput(int action, float dx, float dy, float oldX, float oldY, float otherX, float otherY) {
    return screen && screen->moveCamera(action, dx, dy, oldX, oldY, otherX, otherY);
}
EMSCRIPTEN_KEEPALIVE int wildSeeds(int command) {
    return screen ? screen->actors.tutorial.seeds(command) : 0;
}
EMSCRIPTEN_KEEPALIVE void wildPlacementControls(int tool, int active, int suggested, int rejected) {
    if (!screen) return;
    auto &tutorial = screen->actors.tutorial;
    tutorial.placement(tool, active, suggested, rejected);
    if (!active && tool) tutorial.goal.reset();
}
static int hitHud(float x, float y) {
    if (!screen) return 0;
    if (!screen->player && screen->actors.tutorial.reading()) {
        const auto &tutorial = screen->actors.tutorial;
        const int panel = tutorial.hit(x,y);
        if (panel) return panel;
        const auto scale=screen->hudSpace.scale;
        return tutorial.guidedHit(x/scale,y/scale) ? 3 : 0;
    }
    x /= screen->hudSpace.scale;
    y /= screen->hudSpace.scale;
    if (screen->player && screen->drawnWidth >= 320 && screen->drawnHeight >= 240)
        return screen->actors.actions.hit(x, y);
    return screen->actors.tutorial.hit(x, y);
}
EMSCRIPTEN_KEEPALIVE const float *wildGroundPick(float x, float y, unsigned width, unsigned height) {
    if (!screen || !screen->terrainReady || width != screen->drawnWidth || height != screen->drawnHeight ||
        x < 0 || y < 0 || x >= width || y >= height ||
        hitHud(x, y) != 6)
        return nullptr;
    auto &s = *screen;
    return wild::pickWorldGround(s.drawnCamera, width, height, x, y, s.pick[0], s.pick[1],
                                  [&s](float gx,float gz){ return s.heightAt(gx,gz); }) ? s.pick : nullptr;
}
EMSCRIPTEN_KEEPALIVE void wildPlayer(int enabled, int paused, int speed) {
    if (!screen) return;
    if (!enabled) { screen->actors.actions.reset(); screen->raidFrame = {}; }
    screen->player = enabled != 0;
    screen->paused = paused != 0;
    screen->speed = speed;
}
EMSCRIPTEN_KEEPALIVE void wildSaveNotice(int status) {
    if (screen) screen->actors.actions.saveNotice(status);
}
EMSCRIPTEN_KEEPALIVE int wildPanelOpen() {
    return screen && screen->player && screen->actors.actions.modal();
}
EMSCRIPTEN_KEEPALIVE int wildPanelTargeting() {
    return screen && screen->player && screen->actors.actions.targeting();
}
EMSCRIPTEN_KEEPALIVE int wildPanelAim(float x, float y) {
    return screen && screen->player && std::isfinite(x) && std::isfinite(y) &&
           screen->actors.actions.aim(x / screen->hudSpace.scale, y / screen->hudSpace.scale);
}
// A press blocks only the current alert. Actual gestures take ownership in moveCamera.
EMSCRIPTEN_KEEPALIVE void wildRaidHold(int held) {
    if (!screen) return;
    screen->raidHeld = held != 0;
    if (held) screen->raidFrame.hold();
}
EMSCRIPTEN_KEEPALIVE void wildPanelHold(int id) {
    if (screen) screen->actors.actions.hold(id);
}
EMSCRIPTEN_KEEPALIVE void wildPlayOptions(int mode,int sound,int music) {
    wildSetWorldMode(mode);
    if (screen) screen->actors.actions.options(worldMode,sound!=0,music!=0);
}
EMSCRIPTEN_KEEPALIVE void wildFieldSettings(int rate,int hold) {
    if (screen) screen->actors.actions.fieldSettings(rate,hold!=0);
}
EMSCRIPTEN_KEEPALIVE int wildFieldChoice() {
    return screen && screen->actors.actions.takeFieldHold();
}
EMSCRIPTEN_KEEPALIVE int wildFieldConfirm(int down) {
    return screen && screen->player && screen->actors.actions.confirmField(down!=0);
}
EMSCRIPTEN_KEEPALIVE const char *wildFieldObservation(float dt) {
    return screen && screen->player ? screen->actors.actions.observe(dt,screen->solids.catalog,screen->current.items()) : nullptr;
}
EMSCRIPTEN_KEEPALIVE void wildFieldPointer(int phase,float x,float y) {
    if (screen && screen->player && std::isfinite(x) && std::isfinite(y))
        screen->actors.actions.fieldPointer(phase,x/screen->hudSpace.scale,y/screen->hudSpace.scale);
}
EMSCRIPTEN_KEEPALIVE int wildWallMode() {
    return screen && screen->player && screen->actors.actions.wallMode();
}
EMSCRIPTEN_KEEPALIVE void wildWallIssue(int reason, int cost, int available) {
    if (screen) screen->actors.actions.wallIssue = {reason, cost, available};
}
EMSCRIPTEN_KEEPALIVE int wildWallReply(unsigned revision,int edge) {
    return screen && screen->player && screen->actors.actions.wallReply(revision,edge);
}
EMSCRIPTEN_KEEPALIVE int wildPanelKey(int key) {
    return screen && screen->player ? screen->actors.actions.key(key) : -1;
}
EMSCRIPTEN_KEEPALIVE const char *wildPanelInput(int id, float x, float y) {
    if (!screen || !screen->player || !std::isfinite(x) || !std::isfinite(y)) return nullptr;
    return screen->actors.actions.input(*screen,id,x,y);
}
EMSCRIPTEN_KEEPALIVE void wildExtraAccepted() {
    if (screen) screen->actors.actions.extraAccepted();
}
EMSCRIPTEN_KEEPALIVE int wildGuideHit(float x, float y) { return hitHud(x, y); }
EMSCRIPTEN_KEEPALIVE int wildInstallSpeech(unsigned tracks, unsigned gestures) {
    if (!screen || tracks > 4 * 1024 * 1024 || gestures > 1024 * 1024 ||
        tracks + gestures > screen->staging.size())
        return 0;
    return screen->actors.installSpeech(screen->staging.data(), tracks, gestures);
}
EMSCRIPTEN_KEEPALIVE int wildGuideVoice(unsigned length, int english) {
    if (!screen || !length || length > 128 || length > screen->staging.size())
        return 0;
    screen->actors.voice(screen->staging.data(), length, english != 0);
    return 1;
}
#ifdef WILD_WEB_PROBE
EMSCRIPTEN_KEEPALIVE int wildGuideSpeaking() { return screen && screen->actors.guideSpeaking(); }
#endif
EMSCRIPTEN_KEEPALIVE int wildGuideVisible() { return screen && screen->actors.guiding(); }
EMSCRIPTEN_KEEPALIVE int wildFeedback(unsigned size) {
    if (!screen || size > screen->staging.size()) return 0;
    if (!size) { screen->feedbackHud = {}; screen->actors.spellOverlay() = {}; return 1; }
    try {
        const auto facts = nlohmann::json::parse(screen->staging.begin(), screen->staging.begin()+size);
        if (!facts.is_object()) return 0;
        screen->feedbackHud.accept(facts,screen->actors.spellOverlay());
        return 1;
    } catch (const nlohmann::json::exception &) {
        return 0;
    }
}
EMSCRIPTEN_KEEPALIVE int wildFeedbackMoving() {
    // The powers menu suspends campaign ticks but not the real-time crossfade.
    return screen && screen->terrainReady &&
           (screen->feedbackHud.animating() || screen->actors.spellOverlay().animating() ||
            screen->actors.interpolating());
}
EMSCRIPTEN_KEEPALIVE int wildRaidMoving() {
    return screen && screen->player && screen->terrainReady && screen->raidFrame.moving();
}
EMSCRIPTEN_KEEPALIVE int wildGuideFlight() {
    return screen && screen->actors.flying() ? int(1000 * screen->actors.flight->weight) : -1;
}
EMSCRIPTEN_KEEPALIVE int wildGuidePage() { return screen && screen->actors.tutorial.nextPage(); }
// Only the presenter advances the native sky-to-world view. No campaign ticks.
EMSCRIPTEN_KEEPALIVE float wildReveal(int start, float dt) {
    if (!screen || !screen->terrainReady || !std::isfinite(dt))
        return -2.f;
    auto &reveal = screen->reveal;
    if (start)
        reveal.start(start == 2);
    reveal.tick(std::clamp(dt, 0.f, .06f));
    return reveal.moving() ? reveal.gardenOpacity() : -1.f;
}
EMSCRIPTEN_KEEPALIVE int wildDraw(unsigned width, unsigned height, int day, double time, int money,
                                  int english, float x, float y, float z, double voiceSeconds, float density) {
    if (!screen || width < 128 || width > 8192 || height < 64 || height > 8192 || day < 1 ||
        !std::isfinite(time))
        return 0;
    screen->drawnWidth = screen->drawnHeight = 0;
    auto &space = screen->hudSpace;
    space.resize(width, height, true);
    const int sw = space.width, sh = space.height;
    auto &tutorial = screen->actors.tutorial;
    const bool modal = screen->player && screen->actors.actions.modal();
    const auto layout = tutorial.prepare(width, height, screen->reveal.moving() || modal, density);
    screen->guideViewport = layout.portrait();
    screen->actors.menuPose = {};
    wild::WorldScene scene{};
    scene.eyeNight[3] = wild::worldNight(time, day);
    wild::render::visible_plan::Projection projection;
    if (screen->terrainReady) {
        const auto *focus = screen->focus;
        auto &actors = screen->actors;
        const auto &goal = actors.tutorial.goal;
        const auto ground = [](float gx, float gz) { return screen->heightAt(gx, gz); };
        const float scale = wild::cameraScale(width, height);
        if (scale != screen->orbitScale) {
            if (screen->manualCamera) {
                wild::resizeOrbit(*screen->manualCamera, screen->orbitScale, scale);
                screen->cameraDirty = true;
            }
            screen->raidFrame.cancel();
            screen->homeCamera.reset();
            screen->orbitScale = scale;
        }
        WorldCamera cam{};
#ifdef WILD_WEB_PROBE
        float distance = 38;
        if (screen->closeup) {
            focus = screen->subject;
            distance = 5.f;
            if (screen->portrait) {
                distance = 1.95f;
                x = -std::sin(screen->portraitYaw);
                z = -std::cos(screen->portraitYaw);
                y = -.06f;
            }
        }
        // Explicit directions belong to the comparison harness only.
        if (screen->closeup || y < 0)
            cam = {focus[0], focus[1], focus[2], std::atan2(-x, -z),
                   std::atan2(-y, std::hypot(x, z)), distance};
        else
#endif
        {
            if (!screen->homeCamera) {
                auto home = wild::homeOrbit(screen->homeX, screen->homeZ, screen->biome,
                                            screen->populated, scale, ground);
                if (!wild::liftCamera(home, ground)) return 0;
                screen->homeCamera = home;
            }
            cam = *screen->homeCamera;
        }
        if (screen->manualCamera && focus == screen->focus) {
            // Coalesce terrain sampling to one sweep per changed image.
            if (screen->cameraDirty) {
                if (!wild::liftCamera(*screen->manualCamera,
                        [](float gx,float gz) { return screen->cameraHeight(gx,gz); }))
                    return 0;
                screen->cameraDirty = false;
            }
            cam = *screen->manualCamera;
        }
        auto &travel = screen->travel;
        const double now = emscripten_get_now();
        const float delta = screen->guideLast < 0 ? 0.f : float((now - screen->guideLast) * .001);
        screen->guideLast = now;
        if (screen->player && focus == screen->focus &&
            actors.actions.raidView(screen->raidFrame,cam,width,height,delta,actors.reducedMotion(),
                modal || layout.reading || goal.has_value() ||
                screen->reveal.moving() || actors.summoned(),
                screen->paused,screen->raidHeld)) {
            if (!wild::liftCamera(cam,ground)) return 0;
            screen->manualCamera = cam;
            screen->manualSequence = 0;
            screen->cameraDirty = false;
        }
        // TutorialHud accepts a goal only for an active build or plant tool.
        const auto cue = travel.prepare(goal, {int(width), int(height), screen->reveal.moving(),
            modal || layout.reading, actors.summoned(), goal.has_value()},
            delta, actors.reducedMotion(), goal && goal->instant);
        screen->guideViewport = travel.menu(layout, wild::HudActions(sw,sh,false), width, height, delta,
            modal ? 0 : tutorial.guidedTool());
        const auto inset = cue ? wild::guideInset(wild::HudActions(sw,sh,false))
                               : wild::GuideInset{};
        if (cue) {
            if (cue->started) {
                const bool away=screen->pinned || screen->draft || screen->request();
                if (away) {
                    screen->returnHome();
                    screen->manualCamera.reset();
                    cam=*screen->homeCamera;
                }
                screen->guideFocus.start(cam, cue->x, cue->z, travel.reduced || away, true);
                screen->guideFocus.clearSight(cam,ground(cue->x,cue->z),screen->solids.catalog,
                                              screen->biome,screen->solids.rocks,screen->current.items(),width,height,inset);
            }
            if (screen->manualSequence != travel.sequence) {
                screen->guideFocus.advance(cam, delta);
                if (!wild::liftCamera(cam, ground)) return 0;
                // Keep the reached pose when the guide or the building receipt disappears.
                screen->manualCamera = cam;
                screen->cameraDirty = false;
            }
        }
        cam = worldRevealCamera(cam, screen->reveal.progress());
        // Keep roof clearance out of subsequent manual orbit deltas.
        screen->orbitCamera = cam;
        const float shift = screen->feedbackHud.update(!screen->player || modal || layout.reading ||
            screen->reveal.moving(), screen->raidHeld || screen->raidFrame.manual ||
            screen->raidFrame.moving() || goal.has_value() || actors.actions.targeting(),
            actors.reducedMotion(),actors.actions.notice());
        cam.x += shift;
        cam.y += shift*.4f;
        screen->solids.present(cam, screen->biome, screen->current.items(), width, height);
        actors.flight = travel.flight(cue, cam, layout.origin, ground,
            screen->manualSequence == travel.sequence ? nullptr : &screen->guideFocus, inset);
        travel.presence.draw(layout.ticket,screen->guideViewport,actors.flight,travel.menuPose,
                             travel.fromMenu,travel.reduced,width,height,delta);
        actors.menuPose = travel.menuPose;
        if (screen->refreshShadow && !screen->staged) {
            if (!screen->prepareSun()) screen->shadowsReady=false;
            screen->refreshShadow=false;
        }
        screen->drawnCamera = cam;
        if (!projection.prepare(scene, cam, width, height,
                {screen->biome, screen->waterSeed, screen->low, screen->span, scene.eyeNight[3],
                 float(time), screen->bounds, screen->current.lamps, screen->shadowsReady ? screen->sun.x : nullptr}))
            return 0;
        projection.adapt(screen->actors.pass.actorProjection, scene, height);
    } else if (!wild::setWorldView(scene, x, y, z, width, height))
        return 0;
    const auto *world = screen->terrainReady ? &projection : nullptr;
    if (screen->reveal.moving())
        return screen->submit(width, height, nullptr, 0, &scene, world);
    auto &ui = screen->ui;
    ui.begin();
    auto &actions = screen->actors.actions;
    screen->feedbackHud.drawSpells(ui, screen->actors.spellOverlay(), sw, sh,
        !screen->player || (modal && !actions.choosingSpell()) || layout.reading || screen->paused);
    screen->feedbackHud.draw(ui,screen->drawnCamera,sw,sh,english != 0);
    const auto target=wild::primaryHome(screen->homeX,screen->homeZ,screen->current.items());
    actions.home(target.x,target.z,target.built?target.y:screen->heightAt(target.x,target.z),target.built);
    if (!actions.draw(ui, sw, sh, day, time, money, english != 0, screen->player,
                      screen->paused, screen->speed, screen->drawnCamera)) {
        drawHudHeader(ui, sw, sh, day, time, money, english != 0, actions.dayClock());
        actions.guided(ui, sw, sh, english != 0, layout.menuTool ? layout.menuTool : tutorial.guidedTool());
    }
    screen->actors.played(layout, voiceSeconds);
    if (!layout.reading) tutorial.drawControls(ui, sw, sh, money);
    space.apply(ui);
    if (layout.reading) tutorial.drawReading(ui, sw, sh);
    if (!screen->submit(width, height, ui.vertices.data(), ui.vertices.size(), &scene, world)) return 0;
    screen->drawnWidth = width;
    screen->drawnHeight = height;
    return 1;
}
EMSCRIPTEN_KEEPALIVE void wildClose() {
    upload.reset();
    screen.reset();
}
#ifdef WILD_WEB_PROBE
// Pixel contract for the shared HLSL shaders, independent of atlas artwork.
EMSCRIPTEN_KEEPALIVE int wildProbe(int bgra) {
    if (screen)
        return 0;
    Screen probe;
    constexpr unsigned char pixels[] = {238, 174, 79, 255, 46,  174, 130, 128,
                                        134, 80,  60, 255, 150, 108, 32,  255};
    if (!probe.open(bgra, pixels, 2, 2))
        return 0;
    auto v = [](float x, float y) {
        return UiVertex{16 + 288 * x, 16 + 148 * y, x, y, 1, 1, 1, 1, 0, 0, 1, 1};
    };
    const UiVertex quad[] = {v(0, 0), v(0, 1), v(1, 1), v(1, 1), v(1, 0), v(0, 0)};
    return probe.submit(320, 180, quad, 6);
}
#endif
}
