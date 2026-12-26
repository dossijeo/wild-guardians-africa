#pragma once
#include <cstdint>
#include <string>
#include <vector>

// Publication sequence is shared by all facts from one confirmed update.
// id distinguishes instances, e.g. a raid or wave id. Do not send previews.
struct GameplayMusicEvent {
    uint64_t sequence = 0;
    std::string type, id;
    // Agriculture: sign of the actual effect. Dawn: 0 unavailable, 1 calm,
    // 2 important damage, 3 great defence, 4 special day.
    int value = 0;
};
struct GameplayMusicFrame {
    uint64_t session = 0, baseline = 0, nowMs = 0;
    int completedNights = 0, dueCinematicAct = 0;
    bool postgame = false, hiring = false, paused = false, cinematic = false, result = false,
         awakeningReady = false, blessed = false;
    std::vector<GameplayMusicEvent> events;
};
