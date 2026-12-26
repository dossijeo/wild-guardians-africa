#define SDL_MAIN_HANDLED
#include "gameplay-music-presentation.h"
#include <SDL3/SDL_main.h>
#include <iostream>

namespace {
using namespace gameplay_cues;
void check(bool v, const char *why) {
    if (!v) throw std::runtime_error(why);
}
void selectionChecks() {
    GameplayMusicFrame f;
    f.session = 12;
    f.baseline = 40;
    Selection select;
    auto choose = [&](Cue current = Cue::none, bool audible = true, bool raid = false) {
        return select.choose(f, 'a', raid, current, audible);
    };
    f.events = {{40, "CampaignWon", ""}, {39, "GameOver", ""}};
    check(choose() == Cue::none, "replayed save history");
    f.events = {{41, "VillageFounded", "v1"}};
    check(choose() == Cue::founded && choose() == Cue::none, "foundation");
    f.events = {{42, "VillageFounded", "v1"}, {42, "NightStarted", ""}};
    check(choose() == Cue::dusk, "night 1");
    f.events = {{43, "NightStarted", ""}};
    check(choose(Cue::none, true, true) == Cue::none, "night during raid");
    f.events = {{44, "NightStarted", ""}};
    check(choose() == Cue::breeze, "night 2");
    f.events = {{45, "RaidWaveSpawned", "w0"}, {45, "RaidSpawned", "r1"}};
    check(choose() == Cue::raid && choose() == Cue::none, "priority or duplicate");
    f.events = {{46, "RaidSpawned", "r1"}, {46, "RaidWaveSpawned", "w1"}};
    check(choose() == Cue::wave, "raid identity");
    f.nowMs = 4363;
    f.events = {{47, "RaidWaveSpawned", "w2"}};
    check(choose() == Cue::none, "two bars early");
    f.nowMs = 4364;
    f.events = {{48, "RaidWaveSpawned", "w3"}};
    check(choose() == Cue::wave, "two bars late");
    f.events = {{49, "farmEntry", ""}, {49, "BlessingRemoved", ""}};
    check(choose() == Cue::none, "invented cue");
    f.events = {{50, "BlessingThreatened", ""}};
    check(choose(Cue::vigil) == Cue::threat, "danger delayed");
    f.events = {{51, "BlessingDestroyed", "b1"}, {51, "BlessingDestroyed", "b2"}};
    check(choose() == Cue::destroyed && choose() == Cue::none, "group losses");
    f.events = {{52, "RaidEnded", ""}};
    check(choose() == Cue::retreat, "retreat");
    f.awakeningReady = true;
    f.events = {{53, "RaidEnded", ""}, {53, "AgriculturalEventApplied", "", 1},
                {53, "Dawn", ""}, {53, "AwakeningReady", ""}};
    check(choose(Cue::retreat) == Cue::calm, "simultaneous dawn");
    check(choose(Cue::calm) == Cue::none && choose() == Cue::ready && choose() == Cue::none,
          "ready after tail");
    f.events = {{54, "Dawn", ""}, {54, "AwakeningReady", ""}};
    check(choose() == Cue::special, "fallback alternation");
    f.awakeningReady = false;
    check(choose() == Cue::none, "stale ready");
    for (int i = 1; i <= 4; ++i) {
        f.events = {{54u + uint64_t(i), "Dawn", "", i}};
        check(choose() == std::array<Cue, 4>{Cue::calm, Cue::wounded, Cue::victorious, Cue::special}[i-1],
              "confirmed dawn variant");
    }
    f.events = {{59, "BlessingApplied", ""}};
    check(choose() == Cue::awakening, "first awakening");
    f.events = {{60, "BlessingApplied", ""}};
    check(choose() == Cue::brief, "later awakening");
    f.events = {{61, "AgriculturalEventApplied", "", 1}};
    check(choose() == Cue::bonus, "bonus");
    f.events = {{62, "AgriculturalEventApplied", "", -1}};
    check(choose() == Cue::loss, "loss");
    f.dueCinematicAct = 3;
    f.events = {{63, "Dawn", ""}};
    check(choose() == Cue::memory, "memory");
    f.cinematic = true;
    f.events = {{64, "Dawn", ""}};
    check(choose() == Cue::none, "cinematic audio collision");
    f.cinematic = false;
    f.dueCinematicAct = 0;
    f.completedNights = 99;
    f.events = {{65, "NightStarted", ""}};
    check(choose() == Cue::vigil, "vigil");
    f.completedNights = 100;
    f.events = {{66, "Dawn", ""}};
    check(choose() != Cue::victory, "unconfirmed win");
    f.dueCinematicAct = 10;
    f.cinematic = true;
    f.events = {{67, "Dawn", ""}, {67, "CampaignWon", ""}};
    check(choose() == Cue::none, "act 10 early");
    f.events.clear();
    f.cinematic = false;
    f.result = true;
    check(choose() == Cue::victory && choose() == Cue::none, "return after skip");
    f.events = {{68, "CampaignWon", ""}};
    check(choose() == Cue::none, "double victory");
    f.result = false;
    f.postgame = true;
    f.events = {{69, "PostgameStarted", ""}};
    check(choose(Cue::victory) == Cue::postgame, "continue");
    f.events = {{70, "NightStarted", ""}};
    f.completedNights = 99;
    check(choose() != Cue::vigil, "postgame vigil");
    f.session++;
    f.postgame = false;
    f.completedNights = 100;
    f.events = {{41, "GameOver", ""}, {41, "Dawn", ""}};
    check(choose() == Cue::defeat && choose() == Cue::none, "insolvent night 100");
    f.session++;
    f.blessed = true;
    f.events = {{41, "BlessingApplied", ""}};
    check(choose() == Cue::brief, "first awakening replayed after reload");
    f.events = {{42, "RaidSpawned", "r9"}};
    check(choose(Cue::none, false) == Cue::none && choose() == Cue::none, "muted event replayed");
}
void clocks() {
    const std::vector<gameplay_loop::Range> ranges{{0, 96000}, {96000, 192000}};
    for (char bank : {'a', 'b'}) {
        const uint64_t start = (bank == 'a' ? 68976 : 58128) - 4800;
        for (auto cursor : {start, start + 192000 - 14400, start + 2 * (192000 - 14400)})
            check(beatDelay(bank, cursor, 20000, ranges, 14400) == 4800, "wrapped grid");
        check(beatDelay(bank, start, 0, ranges, 14400) == 0, "starved clock");
        check(beatDelay(bank, start - 4800, 20000, ranges, 14400) == 0, "excessive wait");
    }
    Ducker d;
    SDL_AudioSpec spec{SDL_AUDIO_F32, 2, 48000};
    auto ramp = [&](Cue c, int ms) {
        const auto start = d.level;
        d.target = duck(c);
        std::vector<float> b(size_t(96 * ms), 1.f);
        Ducker::mix(&d, &spec, b.data(), int(b.size() * sizeof(float)));
        check(!d.left && std::abs(b.back() - duck(c)) < .00001f, "envelope end");
        check(std::abs(b[b.size()/2-1] - .5f * (start + duck(c))) < .001f, "envelope midpoint");
    };
    ramp(Cue::raid, 35);
    ramp(Cue::brief, 35);
    ramp(Cue::vigil, 300);
    ramp(Cue::none, 350);
}

void realClips(const std::filesystem::path &directory) {
    Library lib(directory);
    for (char bank : {'a', 'b'}) {
        lib.preload(bank, true);
        for (size_t n = 1; n < ids.size(); ++n) {
            const auto deadline = SDL_GetTicks() + 5000;
            const auto cue = Cue(n);
            while (!lib.find(bank, cue)) {
                check(SDL_GetTicks() < deadline, "loader timeout");
                SDL_Delay(1);
            }
            const auto sound = *lib.find(bank, cue);
            check(bool(sound), ids[n]);
            Mixer mixer;
            mixer.play(cue, bank, sound, 100);
            std::vector<float> block(2 * 512);
            mixer.render(block.data(), 100);
            check(mixer.now.frame == 0 && mixer.delay == 0, "quantized start");
            float peak = 0;
            for (size_t i = 0; i < sound->frames;) {
                const auto frames = std::min(size_t(512), sound->frames - i);
                mixer.render(block.data(), frames);
                for (size_t j = 0; j < frames * 2; ++j) {
                    const auto ref = sound->samples()[2*i+j] * gain(cue) / 32768.f;
                    check(std::abs(block[j] - ref) < .00001f, "PCM mismatch");
                    peak = std::max(peak, std::abs(block[j]));
                }
                i += frames;
            }
            check(!mixer.now.active() && peak > .01f && peak < .65f, "duration or peak");
            if (cue == Cue::vigil) {
                mixer.play(cue, bank, sound, 0);
                mixer.render(block.data(), 512);
                mixer.play(Cue::raid, bank, *lib.find(bank, Cue::raid), 0);
                for (size_t j = 0; j < Mixer::fade; j += 256) mixer.render(block.data(), 256);
                check(mixer.tail.frame == 512 + Mixer::fade && mixer.now.frame == Mixer::fade &&
                      !mixer.left, "alert or displacement fade");
            }
        }
        std::cout << "Bank " << bank << " PCM samples checked in all 22 cues\n";
    }
}
void transport(const std::filesystem::path &directory, bool ramps, int day) {
    std::ifstream input(directory / "index.json");
    const auto index = nlohmann::json::parse(input);
    auto blank = [&](const GameplayMixQueue::Key &k) {
        const auto &w = index.at("packs").at(k.pack).at("tracks").at(0).at("windows").at(k.window);
        GameplayMixWindow audio;
        audio.startFrame = w.at("startSample").get<uint64_t>() + k.offset;
        audio.endFrame = k.count ? audio.startFrame + *k.count : w.at("endSample").get<uint64_t>();
        audio.mutedTracks = 10;
        audio.pcm.resize(2 * (audio.endFrame - audio.startFrame));
        return audio;
    };
    GameplayMixQueue q(blank, {}, [&](const GameplayMixQueue::Key &k) {
        return GameplayRampWindow{blank(k), *k.ramp};
    });
    GameplayMusicPresentation p(q, ramps);
    p.prepare(directory);
    GameplayMusicPresentation::Confirmed c{true, true, false, day, 302., false, .6f};
    GameplayMusicFrame f;
    f.session = 4;
    f.baseline = 99;
    f.events = {{99, "CampaignWon", ""}};
    const auto deadline = SDL_GetTicks() + 7000;
    auto step = [&] {
        f.nowMs = SDL_GetTicks();
        if (!p.update(c, f)) throw std::runtime_error(p.error());
        check(SDL_GetTicks() < deadline, "dummy timeout");
        SDL_Delay(3);
    };
    auto pump = [&](auto predicate) {
        do { step(); } while (!predicate());
    };
    const char original = day == 1 ? 'a' : 'b', next = day == 1 ? 'b' : 'a';
    pump([&] { return p.stats().cursor > 1024; });
    check(p.cueStats().played == 0, "load played historical event");
    c.day++;
    c.time = 0;
    c.suspended = f.hiring = true;
    f.events = {{100, "Dawn", "", 2}, {100, "RaidEnded", ""}};
    pump([&] { return p.cueStats().position > 1024; });
    check(!p.stats().cursor && p.cueStats().current == Cue::wounded &&
          p.cueStats().bank == original && p.cueStats().played == 1, "hiring or bank");
    f.paused = true;
    step();
    const auto frozen = p.cueStats().position;
    SDL_Delay(45);
    step();
    check(p.cueStats().position == frozen, "manual pause");
    c.suspended = f.hiring = f.paused = false;
    pump([&] { return p.stats().cursor > 1024; });
    f.completedNights = 99;
    f.events = {{101, "NightStarted", ""}};
    pump([&] { return p.cueStats().current == Cue::vigil; });
    check(p.cueStats().bank == next && p.cueStats().baseTarget == 0, "new bank or vigil");
    f.events = {{102, "RaidSpawned", "raid-1"}};
    step();
    check(p.cueStats().current == Cue::raid && p.replacesAlert(), "alert failed to replace vigil");
    step();
    check(!p.replacesAlert(), "repeated SFX replacement");
    c.suspended = true;
    f.cinematic = true;
    f.completedNights++;
    f.dueCinematicAct = 10;
    f.events = {{103, "Dawn", ""}, {103, "CampaignWon", ""}};
    step();
    const auto stopped = p.stats().cursor;
    check(p.cueStats().current == Cue::none, "music during film");
    f.events.clear();
    f.cinematic = false;
    f.result = true;
    pump([&] { return p.cueStats().position > 2048; });
    check(p.cueStats().current == Cue::victory && p.cueStats().played == 4 &&
          p.stats().cursor == stopped && p.cueStats().bank == next, "suspended victory");
    f.result = false;
    f.postgame = true;
    f.events = {{104, "PostgameStarted", ""}};
    step();
    check(p.cueStats().current == Cue::postgame, "continue after film");
    c.gain = 0;
    f.events = {{105, "RaidSpawned", "raid-2"}};
    step();
    check(!p.replacesAlert() && p.cueStats().current == Cue::none, "silent fallback");
    c.gain = .6f;
    step();
    check(!p.replacesAlert() && p.cueStats().current == Cue::none, "stale alert");
    f.paused = true;
    f.events = {{106, "RaidSpawned", "raid-3"}};
    step();
    check(!p.replacesAlert(), "paused alarm suppressed fallback");
    f.paused = false;
    step();
    check(!p.replacesAlert() && p.cueStats().current == Cue::none, "paused alarm replayed");
    f.session++;
    f.postgame = false;
    f.result = true;
    f.events = {{100, "GameOver", ""}};
    pump([&] { return p.cueStats().position > 1024; });
    check(!p.stats().cursor && p.cueStats().played == 1 && p.cueStats().current == Cue::defeat,
          "defeat in a fresh session");
    f.result = false;
    step();
    check(p.cueStats().current == Cue::none, "defeat outlived result screen");
    p.leave();
    check(p.stats().status == GameplayMusicPlayer::Status::idle &&
          p.cueStats().current == Cue::none, "leave");
    std::cout << "SDL dummy " << original << "->" << next << " ramps=" << ramps
              << " hire/pause/vigil/alert/movie/victory/postgame/mute/defeat passed\n";
}
} // namespace

int main(int argc, char **argv) {
    try {
        SDL_SetMainReady();
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        check(argc == 2, "expected gameplay-music directory");
        const auto dir = std::filesystem::u8path(argv[1]);
        selectionChecks();
        clocks();
        realClips(dir);
        for (bool ramps : {false, true})
            for (int day : {1, 2}) transport(dir, ramps, day);
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        SDL_Quit();
        return 1;
    }
}
