#pragma once
#include "session-thread.h"
#include "live-pipe.h"
#ifdef WILD_CPP_HOST
#include "camera-terrain.h"
// Single pending query and reply. Never hold the mailbox while checking
// the terrain, nor send a speculative input through the session clock.
class WallQueries {
    using Probe=wild::campaign::WallProbe;
    std::mutex mutex;
    std::optional<Probe> next;
    std::optional<std::pair<unsigned,int>> reply;
  public:
    void post(Probe probe) {
        std::lock_guard lock(mutex);
        next=std::move(probe);
    }
    auto take() {
        std::lock_guard lock(mutex);
        return std::exchange(reply,std::nullopt);
    }
    void run(CampaignHost &engine) {
        std::optional<Probe> job;
        {
            std::lock_guard lock(mutex);
            job=std::exchange(next,std::nullopt);
        }
        if (!job) return;
        int result=Probe::unavailable;
        try { result=engine.previewWall(*job); }
        catch (const std::exception &) { return; }
        std::lock_guard lock(mutex);
        reply=std::make_pair(job->revision,result);
    }
};
struct CampaignCamera {
    std::shared_ptr<WallQueries> walls = std::make_shared<WallQueries>();
    std::shared_ptr<wild::campaign::TransportWake> wake = std::make_shared<wild::campaign::TransportWake>();
    std::shared_ptr<wild::terrain::CameraRequests> requests = std::make_shared<wild::terrain::CameraRequests>();
};
#endif
// The only thread that opens, starts, polls and closes LivePipe is SessionThread.
inline std::unique_ptr<SessionThread<LivePipe>> openCampaignSession(VisualPublication &visual,
                                                                    ResponseEffects &effects,
                                                                    uint64_t session,
                                                                    ResponseEffects::Json start
#ifdef WILD_CPP_HOST
                                                                    , CampaignCamera work = {}
#endif
                                                                    ) {
    if (!start.is_object() || start.value("action", "") != "start")
        throw std::invalid_argument("invalid campaign start");
    return std::make_unique<SessionThread<LivePipe>>(
        [=] {
            auto pipe = std::make_unique<LivePipe>();
#ifdef WILD_CPP_HOST
            pipe->visualWork(work.wake,[requests=work.requests,walls=work.walls](CampaignHost &engine) {
                walls->run(engine);
                return requests->run();
            });
#endif
            pipe->open();
            return pipe;
        },
        visual, effects, session, 1, true, std::nullopt, std::move(start));
}
