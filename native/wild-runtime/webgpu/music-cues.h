#pragma once
#include "../gameplay-music-inbox.h"
#include "../gameplay-music-intent.h"
#include "../gameplay-music-selection.h"

namespace wild::webgpu {
// One inbox per campaign. The browser reports the cue actually playing or
// loading. Keep event identity, priorities and the outgoing bank in WASM.
class MusicCues {
    GameplayMusicInbox inbox;
    GameplayMusicProjection projection;
    gameplay_cues::Selection selection;
    char bank = 0, warm = 0;
    bool raid = false;
    std::string reply;
  public:
    const char *update(const uint8_t *data, size_t size, unsigned current, double now, bool paused) {
        using namespace gameplay_cues;
        using Json = nlohmann::json;
        Json command = Json::object();
        auto &frame = inbox.frame;
        if (size) {
            const auto packet = Json::parse(data, data + size);
            const auto &events = packet.at("music");
            if (events.at("starting") == true) {
                inbox.reset();
                selection = {};
                projection = {};
                bank = warm = 0;
            }
            inbox.accept(events, 1);
            if (!frame.session) return nullptr;
            frame.completedNights = packet.at("nights");
            frame.result = packet.at("result");
            raid = packet.at("raid");
            const auto day = packet.at("day").get<int>();
            const char next = day % 2 ? 'a' : 'b';
            if (auto change = projection.update(true, true, frame.result || packet.value("hiring", false),
                                                day, packet.at("time"), raid, .55f)) {
                const auto &i = change->intent;
                command["score"] = {{"pack", i.pack == 'b' ? 1 : 0}, {"scene", int(i.scene)},
                                    {"gain", i.gain}, {"blocked", i.paused}};
            }
            if (!bank || std::none_of(frame.events.begin(), frame.events.end(),
                                      [](const auto &e) { return e.type == "Dawn"; }))
                bank = next;
            const char prepare = raid || packet.at("late") == true ? next : 0;
            if (warm != prepare) {
                auto &urls = command["prime"] = Json::array();
                warm = prepare;
                if (warm) for (int i = 1; i < int(Cue::count); ++i)
                    if (danger(Cue(i)) || Cue(i) == Cue::retreat)
                        urls.push_back(path(warm, Cue(i)));
            }
        }
        if (!frame.session || current >= unsigned(Cue::count)) return nullptr;
        frame.nowMs = uint64_t(now);
        auto active = Cue(current);
        if ((active == Cue::ready && !frame.awakeningReady) ||
            (result(active) && (!frame.result || frame.postgame))) {
            command["stop"] = true;
            active = Cue::none;
        }
        const auto cue = selection.choose(frame, bank, raid, active, true);
        inbox.finish(false, false, [](const auto &) {});
        if (cue != Cue::none) {
            const bool urgent = danger(cue) || cue == Cue::retreat;
            if (!urgent || !paused) {
                command["cue"] = int(cue);
                command["path"] = path(bank, cue);
                command["gain"] = gain(cue);
                command["duck"] = duck(cue);
                command["urgent"] = urgent;
                if (cue == Cue::raid) command["replace"] = "game_attack_alert";
                if (cue == Cue::retreat) command["replace"] = "game_attack_over";
            }
        }
        if (command.empty()) return nullptr;
        reply = command.dump();
        return reply.c_str();
    }
  private:
    static std::string path(char bank, gameplay_cues::Cue cue) {
        return std::string(bank == 'b' ? "B/" : "A/") + gameplay_cues::ids[size_t(cue)] + ".opus";
    }
};
} // namespace wild::webgpu
