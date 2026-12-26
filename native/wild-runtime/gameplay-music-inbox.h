#pragma once
#include "gameplay-music-events.h"
#include <json.hpp>

// The regular LivePipe delivers exactly one confirmed response at a time.
// Retain the state between frames, but consume each batch of facts just once.
class GameplayMusicInbox {
    uint64_t latest_ = 0;
    bool alert_ = false, retreat_ = false;

  public:
    GameplayMusicFrame frame;
    void reset() { *this = {}; }
    void accept(const nlohmann::json &publication, uint64_t session) {
        const auto seq = publication.at("sequence").get<uint64_t>();
        if (!session || !seq || seq <= latest_)
            return;
        if (publication.at("starting") == true) {
            frame.session = session;
            frame.baseline = seq;
            frame.blessed = publication.at("blessed");
        }
        if (frame.session != session)
            return;
        latest_ = seq;
        frame.awakeningReady = publication.at("ready");
        frame.dueCinematicAct = publication.at("act");
        frame.postgame = publication.at("postgame");
        if (seq == frame.baseline)
            return;
        for (const auto &row : publication.at("facts"))
            frame.events.push_back(
                {seq, row.at(0).get<std::string>(), row.at(1).get<std::string>(), row.at(2).get<int>()});
    }
    bool defer(const std::string &cue) {
        if (!frame.session)
            return false;
        if (cue == "game_attack_alert")
            return alert_ = true;
        if (cue == "game_attack_over")
            return retreat_ = true;
        return false;
    }
    template <class Play> void finish(bool replacedAlert, bool replacedRetreat, Play play) {
        bool dawn = false;
        for (const auto &fact : frame.events)
            dawn |= fact.type == "Dawn";
        if (alert_ && !replacedAlert)
            play("game_attack_alert");
        if (retreat_ && !replacedRetreat && !dawn && !frame.result)
            play("game_attack_over");
        alert_ = retreat_ = false;
        frame.events.clear();
    }
};
