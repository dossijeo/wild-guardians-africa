#pragma once
#include "session-thread.h"
#include "live-pipe.h"
// The only thread that opens, starts, polls and closes LivePipe is SessionThread.
inline std::unique_ptr<SessionThread<LivePipe>> openCampaignSession(VisualPublication &visual,
                                                                    ResponseEffects &effects,
                                                                    uint64_t session,
                                                                    ResponseEffects::Json start) {
    if (!start.is_object() || start.value("action", "") != "start")
        throw std::invalid_argument("invalid campaign start");
    return std::make_unique<SessionThread<LivePipe>>(
        [] {
            auto pipe = std::make_unique<LivePipe>();
            pipe->open();
            return pipe;
        },
        visual, effects, session, 1, true, std::nullopt, std::move(start));
}
