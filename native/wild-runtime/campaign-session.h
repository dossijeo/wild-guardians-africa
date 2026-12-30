#pragma once
#include "session-thread.h"
#include "live-pipe.h"
#ifdef WILD_CPP_HOST
#include "camera-terrain.h"
struct CampaignCamera {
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
            pipe->visualWork(work.wake,[requests=work.requests] { return requests->run(); });
#endif
            pipe->open();
            return pipe;
        },
        visual, effects, session, 1, true, std::nullopt, std::move(start));
}
