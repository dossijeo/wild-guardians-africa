#pragma once
#include "world-view.h"

// Opt-in full application test. Read only the published HUD and campaign.
// All inputs use normal WorldView controls. No simulation delta is injected.
struct NightSmoke {
    enum class Result { pending, failed, passed, reload };
#ifdef WILD_CPP_HOST
    bool requestedSave = false, reopened = false;
    bool expansion = false, gate = false, lesson = false;
    bool field = false;
    int expectedPick = -1;
    bool sawHarvest = false;
    // Both Windows exports from --farm-saves start in the harvest clip.
    // Check mixer starts after the handoff so silent or stalled loads cannot pass.
    Result harvestContact(WorldView &view) {
        if (view.renderer.assetWarning()) return Result::failed;
        const auto audio = view.live.waterStats();
        bool carried = false;
        for (const auto &actor : view.live.actors()) {
            if (actor.clip == "harvest" && audio.active) sawHarvest = true;
            if (actor.clip == "carry") carried = true;
        }
        if (!carried || audio.active) return Result::pending;
        const bool ok = sawHarvest && audio.harvestStarted == size_t(expectedPick) &&
                        !audio.pullStarted && !audio.pickupStarted;
        std::printf("HARVEST_%s active=%d expected=%d pick=%zu pull=%zu pickup=%zu time=%.6f\n",
                    ok ? "OK" : "FAIL", int(sawHarvest), expectedPick, audio.harvestStarted,
                    audio.pullStarted, audio.pickupStarted, view.card.game.time);
        return ok ? Result::passed : Result::failed;
    }
    std::string restoredOffer;
    int initialCoins = 0;
    float fingerX=0, fingerY=0;
    int sweepIndex=0;
    float sweepX=0,sweepY=0,stepX=0,stepY=0;
    Uint64 lastSweepNs=0;
    // A save without an active ticket exercises the first offer in the projected
    // hit area as touch, with a field sweep unless hold was explicitly enabled.
    Result harvestSeeds(WorldView &view,int w,int h,Uint64 now) {
        auto &c=view.controls;
        const auto &game=view.card.game;
        if (view.renderer.assetWarning()) return Result::failed;
        if (!stage) {
            if (c.live.crops.empty()) return Result::pending;
            const auto &plant=c.live.crops.front();
            const auto saved = nlohmann::json::parse(game.snapshot);
            if (saved.contains("wildMicro") && saved.at("wildMicro").contains("ticket")) {
                restoredOffer = saved.at("wildMicro").at("ticket").at("id").get<std::string>();
                initial = saved.at("time").get<double>();
            } else {
                c.focusCenter(plant.x,plant.z,false);
            }
            initialCoins=game.money;
            lastProgressNs=now;
            ++stage;
            return Result::pending;
        }
        if (now-lastProgressNs>30000000000ULL) {
            std::fprintf(stderr,"FIELD_TIMEOUT stage=%u balance=%d time=%.6f\n",stage,int(game.money),game.time);
            return Result::failed;
        }
        // A restored ticket must be playable in the initial camera. Moving
        // the camera first would both mask a bad framing and cancel the offer.
        if (!restoredOffer.empty()) {
            if (game.time <= initial || !c.live.field.selectable()) return Result::pending;
            if (!c.live.field.offering(restoredOffer) || game.money != initialCoins) return Result::failed;
            std::printf("FIELD_RESTORED %s balance=%d time=%.6f\n",restoredOffer.c_str(),initialCoins,game.time);
            return Result::passed;
        }
        auto finger=[&](Uint32 type){
            SDL_Event e{};
            e.type=type;
            e.tfinger.fingerID=3;
            e.tfinger.x=fingerX;
            e.tfinger.y=fingerY;
            view.event(e,w,h);
        };
        if (stage==1) {
            wild::engine::UiSpace space;
            space.resize(w,h,true);
            if(!c.live.field.selectable()) return Result::pending;
            int left=space.width,right=0,top=space.height,bottom=0;
            for (int y=6;y<space.height;y+=12) for (int x=6;x<space.width;x+=12) {
                if(c.sessionHit(x,y)!=180) continue;
                left=std::min(left,x);right=std::max(right,x);
                top=std::min(top,y);bottom=std::max(bottom,y);
            }
            if(left<=right && top<=bottom) {
                const int midX=(left+right)/2,midY=(top+bottom)/2;
                if(c.sessionHit(midX,midY)!=180)return Result::failed;
                fingerX=sweepX=float(midX)/space.width;
                fingerY=sweepY=float(midY)/space.height;
                stepX=66.f/space.width;stepY=23.f/space.height;
                lastSweepNs=now;sweepIndex=0;
                if (const char *file=SDL_getenv("WG_FIELD_IMAGE")) {
                    SlotPhoto image;
                    if (!view.renderer.photograph(image)) return Result::failed;
                    image.confirm(std::filesystem::u8path(file));
                    image.finish();
                }
                finger(SDL_EVENT_FINGER_DOWN);
                if (!c.live.field.held()) return Result::failed;
                ++stage;
                return Result::pending;
            }
        }
        // Five passes across the projected cluster, coalesced exactly like
        // a sparse mobile pointer stream. Nothing is paid by this harness.
        if(stage==2 && !c.live.field.holdMode() && game.money==initialCoins && c.live.field.held() &&
           sweepIndex<10 && now-lastSweepNs>=45000000ULL) {
            const int band=sweepIndex/2;
            fingerX=sweepX+((sweepIndex+1)%4<2?-stepX:stepX);
            fingerY=sweepY+(band-2)*stepY;
            finger(SDL_EVENT_FINGER_MOTION);
            lastSweepNs=now;
            ++sweepIndex;
        }
        if (stage==2 && game.money!=initialCoins) {
            finger(SDL_EVENT_FINGER_UP);
            latest=game.time;
            ++stage;
        }
        if (stage==3 && game.time>latest+.5) {
            if (game.money!=initialCoins+1 || c.live.field.held()) return Result::failed;
            std::printf("FIELD_OK seeds %d -> %d time=%.6f\n",initialCoins,int(game.money),game.time);
            return Result::passed;
        }
        return Result::pending;
    }
    // Open either side of tutorialPresent. A reading stays visible after
    // restore, but only the first presentation may animate from narration.
    Result growthLesson(WorldView &view, Uint64 now) {
        const auto &line = view.live.reading.view();
        if (!line || line->id != "magic.growth" || !line->reading || view.renderer.assetWarning())
            return Result::failed;
        if (!view.showReading() || !view.narrator) return Result::pending;
        const auto *bank = view.renderer.tutorialGestures();
        if (!bank) return Result::pending;
        const bool speaking = view.narrator->gesture(*bank, 0., false).has_value();
        if (!line->narrate && speaking) return Result::failed;
        if (!stage) {
            if (line->narrate && !speaking) return Result::pending;
            lastProgressNs = now;
            ++stage;
        }
        if (now - lastProgressNs < (line->narrate ? 300000000ULL : 1000000000ULL)) return Result::pending;
        if (line->narrate != speaking) return Result::failed;
        std::printf("LESSON_OK %s speaking=%d time=%.6f\n",line->language.c_str(),int(speaking),view.card.game.time);
        return Result::passed;
    }
    // Open a real checkpoint taken during a gate request. Observe the
    // published scene and wait for both ends of a full passage.
    Result passage(WorldView &view) {
        const auto &items = view.frame->items;
        const WorldItem *leaf = nullptr, *jambs = nullptr;
        for (const auto &item : items) {
            if (item.mesh.find("_puerta_hoja") != std::string::npos) leaf = &item;
            else if (item.mesh.find("_puerta") != std::string::npos) jambs = &item;
        }
        if (!leaf || !jambs || leaf->mesh != jambs->mesh + "_hoja" || view.renderer.assetWarning())
            return Result::failed;
        const float angle = jambs->yaw - leaf->yaw;
        if (angle < -0.0001f || angle > 1.571f) return Result::failed;
        if (!stage) {
            view.controls.focusCenter(jambs->x,jambs->z,false);
            wild::orbitCamera(view.controls.camera,270,-36);
            wild::zoomCamera(view.controls.camera,10);
            ++stage;
            return Result::pending;
        }
        const auto capture = [&](const char *name) {
            if (const char *dir = SDL_getenv("WG_GATE_IMAGES")) {
                SlotPhoto shot;
                if (!view.renderer.photograph(shot)) throw std::runtime_error("Missing gate photo");
                shot.confirm(std::filesystem::u8path(dir)/name);
                shot.finish();
            }
            std::printf("Gate %s %s angle=%.6f time=%.6f\n",leaf->mesh.c_str(),name,angle,view.card.game.time);
            ++stage;
        };
        if (stage == 1 && angle > 1.57f) capture("open.png");
        else if (stage == 2 && angle < 1.25f && angle > .1f) capture("moving.png");
        else if (stage == 3 && angle < .001f) {
            capture("closed.png");
            std::printf("GATE_OK\n");
            return Result::passed;
        }
        return Result::pending;
    }
    unsigned stage = 0;
    std::vector<WorldChunk> reference;
    std::vector<WorldItem> units;
    WorldFrame::WaterBed bed;
    // The postgame fixture has two validated sites. Submit regular owner
    // commands, then compare the running landscape with a real slot reload.
    Result settlement(WorldView &view, Uint64 now) {
        auto &frame = *view.frame;
        auto &game = view.card.game;
        auto &controls = view.controls;
        if (game.day != 101 || !view.live.testing || view.renderer.assetWarning()) return Result::failed;
        std::vector<WorldItem> buildings;
        for (auto &item : frame.items) if (item.mesh.rfind("unit:",0)==0) buildings.push_back(item);
        auto focused = [&](float x,float z) {
            controls.focusCenter(x,z,false);
            lastProgressNs = now;
            frames = 0;
        };
        auto capture = [&](const char *name) {
            if (const char *dir = SDL_getenv("WG_EXPANSION_IMAGES")) {
                SlotPhoto shot;
                if (!view.renderer.photograph(shot)) throw std::runtime_error("Missing scene photo");
                shot.confirm(std::filesystem::u8path(dir)/name);
                shot.finish();
            }
        };
        if (reopened) {
            if (stage == 5) { focused(125,12); ++stage; return Result::pending; }
            if (now-lastProgressNs < 1500000000ULL) return Result::pending;
            if (bed.pixels!=frame.bed.pixels || bed.size!=frame.bed.size || bed.low!=frame.bed.low ||
                bed.span!=frame.bed.span) return Result::failed;
            if (game.money != 70695 || reference.size()!=frame.chunks.size() || buildings.size()!=units.size())
                return Result::failed;
            for (size_t i=0;i<reference.size();++i) {
                const auto &a=reference[i], &b=frame.chunks[i];
                if (a.cx!=b.cx || a.cz!=b.cz || a.heights!=b.heights || a.colors!=b.colors ||
                    a.mask!=b.mask || a.water!=b.water || a.props.size()!=b.props.size()) {
                    std::fprintf(stderr,"Changed tile %d %d heights=%d colors=%d mask=%d water=%d props=%zu/%zu\n",
                        a.cx,a.cz,a.heights!=b.heights,a.colors!=b.colors,a.mask!=b.mask,a.water!=b.water,
                        a.props.size(),b.props.size());
                    return Result::failed;
                }
                for (size_t j=0;j<a.props.size();++j) {
                    const auto &p=a.props[j], &q=b.props[j];
                    if (p.slot!=q.slot || p.x!=q.x || p.y!=q.y || p.z!=q.z || p.scale!=q.scale ||
                        p.radius!=q.radius || p.yaw!=q.yaw) return Result::failed;
                }
            }
            for (size_t i=0;i<units.size();++i) {
                const auto &a=units[i], &b=buildings[i];
                if (a.mesh!=b.mesh || a.x!=b.x || a.y!=b.y || a.z!=b.z || a.yaw!=b.yaw)
                    return Result::failed;
            }
            capture("reload.png");
            std::printf("EXPANSION_OK chunks=%zu buildings=%zu money=%d\n",reference.size(),units.size(),game.money);
            return Result::passed;
        }
        if (stage==0) {
            reference=frame.chunks;
            focused(53,-32);
            ++stage;
            return Result::pending;
        }
        if (now-lastProgressNs<1500000000ULL) return Result::pending;
        if (stage==1 || stage==3) {
            const bool first=stage==1;
            capture(first?"before.png":"second-site.png");
            auto culture=nlohmann::json::parse(game.snapshot).at("culture");
            view.live.testing->queue({{"action","foundVillage"},{"x",first?53:125},{"z",first?-32:12},{"culture",culture}});
            controls.live.busy=true;
            lastProgressNs=now;
            ++stage;
            return Result::pending;
        }
        if (stage==2 || stage==4) {
            const unsigned ordinal=stage/2;
            size_t relief=0, cover=0;
            for (size_t i=0;i<reference.size();++i) {
                const auto &a=reference[i], &b=frame.chunks.at(i);
                relief+=a.heights!=b.heights;
                cover+=a.props.size()!=b.props.size();
            }
            std::printf("EXPANSION revision=%llu units=%zu money=%d relief=%zu vegetation=%zu\n",
                static_cast<unsigned long long>(frame.landscapeRevision),buildings.size(),game.money,relief,cover);
            if (frame.landscapeRevision!=ordinal || buildings.size()!=10*(ordinal+1) || !relief || !cover ||
                game.money!=(ordinal==1?150695:70695)) return Result::failed;
            reference=frame.chunks;
            units=buildings;
            bed=frame.bed;
            capture(ordinal==1?"first.png":"live.png");
            ++stage;
            if (ordinal==1) focused(125,12);
            else {
                SDL_Event save{};
                save.type=SDL_EVENT_KEY_DOWN;
                save.key.down=true;
                save.key.key=SDLK_S;
                view.event(save,1280,720);
            }
            return Result::pending;
        }
        if (!controls.live.saveConfirmation) return Result::failed;
        reopened=true;
        lastProgressNs=0;
        return Result::reload;
    }
#endif
    int startDay = 0, nights = 0;
    unsigned frames = 0, updates = 0;
    double initial = 0, latest = 0;
    Uint64 lastProgressNs = 0;

    Result afterDraw(WorldView &view, int w, int h) {
        const auto &hud = view.controls.live;
        const auto &game = view.card.game;
        if (!view.active || !hud.available || hud.outcome)
            return Result::failed;
        const auto now = SDL_GetTicksNS();
        if (!lastProgressNs)
            lastProgressNs = now;
        // Observe confirmed progress and dawn even while the next authority
        // request is in flight. Busy only prevents sending new UI input.
        if (startDay) {
            ++frames;
            if (game.day == startDay && game.time > latest) {
                latest = game.time;
                ++updates;
                lastProgressNs = now;
            }
            if (hud.hiring) {
                if (!updates || hud.raid || game.day - startDay != 1 || game.nights - nights != 1)
                    return Result::failed;
                std::printf("NIGHT_END ns=%llu day=%d nights=%d time=%.6f frames=%u updates=%u\n",
                            static_cast<unsigned long long>(now), game.day, game.nights, game.time, frames,
                            updates);
                return Result::passed;
            }
        }
        if (now >= lastProgressNs && now - lastProgressNs > 45000000000ULL) {
            const auto &reading = view.live.reading.view();
            std::fprintf(stderr,
                         "NIGHT_STALLED day=%d time=%.6f active=%d busy=%d paused=%d authorityPaused=%d "
                         "raid=%d hiring=%d tutorial=%s visible=%d\n",
                         game.day, game.time, int(hud.active), int(hud.busy), int(hud.paused),
                         int(view.live.sessionPaused()), int(hud.raid), int(hud.hiring),
                         reading ? reading->id.c_str() : "none", int(view.showReading()));
            return Result::failed;
        }
        if (view.reveal.moving() || hud.busy)
            return Result::pending;

        const auto key = [&](SDL_Keycode code) {
            SDL_Event input{};
            input.type = SDL_EVENT_KEY_DOWN;
            input.key.down = true;
            input.key.key = code;
            view.event(input, w, h);
        };
        if (!hud.active) return Result::failed;
#ifdef WILD_CPP_HOST
        if (field) return harvestSeeds(view,w,h,now);
        if (expectedPick >= 0) return harvestContact(view);
        if (lesson) return growthLesson(view, now);
        if (gate) {
            if (!stage) initial = game.time;
            if (game.time > latest) {
                lastProgressNs = now;
                latest = game.time;
            }
            // In these three enclosures the first crossing should finish
            // during field work. Waiting for harvest hid a blocked leaf.
            if (game.time - initial > 20) {
                std::fprintf(stderr,"Gate still occupied at %.6f (stage %u)\n",game.time,stage);
                return Result::failed;
            }
            return passage(view);
        }
        if (expansion) return settlement(view, now);
        // Exercise the real save command and profile publication during a live raid.
        if (!requestedSave) {
            if (!hud.raid || hud.paused || hud.hiring) return Result::failed;
            requestedSave = true;
            key(SDLK_S);
            return Result::pending;
        }
        if (!reopened) {
            if (!hud.saveConfirmation) return Result::failed;
            reopened = true;
            lastProgressNs = 0;
            return Result::reload;
        }
#endif
        if (!startDay) {
            if (!hud.raid || hud.hiring || hud.paused)
                return Result::failed;
            startDay = game.day;
            nights = game.nights;
            initial = latest = game.time;
            lastProgressNs = now;
            if (hud.speed == 1)
                key(SDLK_X);
            if (hud.speed == 2)
                key(SDLK_X);
            if (hud.speed != 5)
                return Result::failed;
            std::printf("NIGHT_BEGIN ns=%llu day=%d time=%.6f speed=%d size=%dx%d\n",
                        static_cast<unsigned long long>(SDL_GetTicksNS()), startDay, initial, hud.speed, w,
                        h);
            std::fflush(stdout);
            return Result::pending;
        }
        return Result::pending;
    }
};
