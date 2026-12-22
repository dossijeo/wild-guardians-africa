#include "gameplay-wrap-mixer.h"
#include <iostream>
using namespace gameplay_scene;
using J = nlohmann::json;
void check(bool v, const char *m) {
    if (!v)
        throw std::runtime_error(m);
}
void checkRampSeam(J idx) {
    auto &bank = idx["packs"]["a"];
    bank["source"]["navigation"]["sections"] = J::array({{{"start", 0.1}, {"end", 0.5}}});
    for (auto &track : bank["tracks"]) {
        auto w = track["windows"][0];
        track["windows"] = J::array();
        for (int i = 0; i < 3; i++) {
            w["startSample"] = i * 8000;
            w["endSample"] = (i + 1) * 8000;
            track["windows"].push_back(w);
        }
    }
    // Both 12,000-frame decks straddle source boundaries at different instants.
    auto decode = [](const auto &path, const music_window::Range &r) {
        check(path.stem() == "s0", "unexpected audible stem");
        std::vector<int16_t> pcm(16000);
        for (int i = 0; i < 8000; ++i)
            pcm[i * 2] = pcm[i * 2 + 1] = int16_t(i + r.startSample);
        return pcm;
    };
    Levels initial{}, target{};
    target[0] = 1;
    RampPlan plan({240, .21, 1, .08, {}}, initial, 0);
    plan.transition(target, 3);
    const auto mix = mixGameplayRampWrap({}, "a", 2, idx, plan, 144000, decode);
    check(mix.audio.startFrame == 12000 && mix.audio.endFrame == 24000 && mix.audio.pcm.size() == 24000,
          "seam size");
    check(mix.audio.decodedTracks == 1 && mix.audio.mutedTracks == 9, "distinct track count");
    for (int i = 0; i < 12000; ++i) {
        double t = double(144000 + i) / 48000.;
        plan.advance(t);
        const float gain = float(plan.value(0, t));
        const double a = double(i) / 12000.;
        const auto expected =
            std::lround((1 - a) * std::lround((12000 + i) * gain) + a * std::lround(i * gain));
        check(mix.audio.pcm[i * 2] == expected && mix.audio.pcm[i * 2 + 1] == expected,
              "seam phase or source offset");
    }
    check(std::abs(mix.plan.value(0, 3.25) - .5) < 1e-6 && mix.plan.pending().empty(), "post-seam envelope");
    bool rejected = false;
    try {
        mixGameplayRampWrap({}, "a", 2, idx, plan, UINT64_MAX - 11999, decode);
    } catch (const std::overflow_error &) {
        rejected = true;
    }
    check(rejected, "seam clock overflow");
}
struct MediaRuntime {
    MediaRuntime() {
        music_window::check(CoInitializeEx(nullptr, COINIT_MULTITHREADED), "COM init");
        const auto hr = MFStartup(MF_VERSION, MFSTARTUP_FULL);
        if (FAILED(hr))
            CoUninitialize();
        music_window::check(hr, "MF startup");
    }
    ~MediaRuntime() {
        MFShutdown();
        CoUninitialize();
    }
};
int main(int argc, char **argv) {
    try {
        if (argc == 2) {
            MediaRuntime mf;
            auto dir = std::filesystem::u8path(argv[1]);
            auto index = loadGameplayMusicIndex(dir);
            for (const std::string pack : {"a", "b"}) {
                auto initial = index.at("packs").at(pack).at("policy").at("levels").at("day").get<Levels>();
                RampPlan fixed({110, 1.437, 1, 2, {}}, initial, 0);
                auto audio = mixGameplayRampWindow(dir, pack, 0, index, fixed, 0).audio;
                auto ref = mixGameplayWindow(dir, pack, "day", 0, index);
                check(!audio.pcm.empty() && audio.pcm == ref.pcm, "real PCM mismatch");
                std::cout << "PASS real static mix " << pack << " frames " << audio.pcm.size() / 2
                          << std::endl;
            }
        }
        J idx = {{"version", 1}, {"codec", "mp3"}, {"masterScale", 1}};
        J bank;
        bank["tracks"] = J::array();
        bank["source"]["safetyGain"] = 1;
        for (int i = 0; i < 10; i++) {
            auto id = "s" + std::to_string(i);
            J ws = J::array();
            for (int n = 0; n < 3; n++)
                ws.push_back({{"startByte", 0},
                              {"endByte", 1},
                              {"firstSample", n * 480},
                              {"startSample", n * 480},
                              {"endSample", (n + 1) * 480}});
            bank["tracks"].push_back({{"id", id}, {"file", "a/" + id + ".mp3"}, {"windows", ws}});
        }
        idx["packs"]["a"] = bank;
        checkRampSeam(idx);
        std::array<int, 10> count{};
        auto decode = [&](const std::filesystem::path &path, const music_window::Range &range) {
            auto s = path.stem().string();
            int id = std::stoi(s.substr(1));
            ++count.at(id);
            std::vector<int16_t> pcm((range.endSample - range.startSample) * 2);
            for (size_t n = 0; n < pcm.size(); n += 2) {
                pcm[n] = int16_t((id + 1) * 1000);
                pcm[n + 1] = int16_t(-(id + 1) * 1000);
            }
            return pcm;
        };
        Policy policy{240, .001, 1, .02, {}};
        Levels levels{};
        levels[0] = 1;
        levels[1] = .5;
        RampPlan stat(policy, levels, 0);
        auto a = mixGameplayRampWindow({}, "a", 0, idx, stat, 48000, decode);
        check(a.audio.decodedTracks == 2 && a.audio.mutedTracks == 8, "static counts");
        for (size_t i = 0; i < a.audio.pcm.size(); i += 2)
            check(a.audio.pcm[i] == 2000 && a.audio.pcm[i + 1] == -2000, "static PCM");
        check(count[0] == 1 && count[1] == 1, "duplicate decoding");
        count.fill(0);
        levels[1] = 0;
        RampPlan plan(policy, levels, 0);
        Levels target = levels;
        target[1] = 1;
        plan.transition(target, 0);
        // The returned plan must preserve the onset set by the first sample.
        for (auto last : {0., 1.}) {
            auto start = levels;
            start.back() = last;
            auto next = target;
            next.back() = last;
            RampPlan queued(policy, start, 0);
            queued.transition(next, 0);
            auto first = mixGameplayRampWindow({}, "a", 0, idx, queued, 47520, decode);
            check(std::abs(first.plan.value(1, 1.011) - .5) < 1e-8, "window delayed scheduled onset");
        }
        count.fill(0);
        plan.advance(.9);
        auto one = mixGameplayRampWindow({}, "a", 0, idx, plan, 48000, decode);
        auto two = mixGameplayRampWindow({}, "a", 1, idx, one.plan, 48480, decode);
        for (int n = 0; n < 960; n++) {
            double t = 1. + double(n) / 48000.;
            double level = std::clamp((t - 1.001) / .02, 0., 1.);
            int16_t ref = int16_t(std::lround(float(1000) + float(2000) * float(level)));
            const auto &buf = n < 480 ? one.audio.pcm : two.audio.pcm;
            size_t k = size_t(n % 480) * 2;
            check(buf[k] == ref && buf[k + 1] == -ref, "cross-window PCM");
        }
        check(count[0] == 2 && count[1] == 2, "once per window");
        auto interrupted = two.plan;
        interrupted.transition(levels, 1.02);
        check(interrupted.pending().size() == 1 && interrupted.pending()[0].track == 1, "interrupted queue");
        double when = interrupted.pending()[0].when;
        interrupted.advance(when - .1);
        check(std::abs(interrupted.value(1, when) - 1) < 1e-8, "interrupted continuity");
        check(std::abs(interrupted.value(1, when + .01) - .5) < 1e-8, "interrupt reversal");
        auto third = mixGameplayRampWindow({}, "a", 2, idx, interrupted, 96048, decode);
        for (int n = 0; n < 480; n++) {
            double t = double(96048 + n) / 48000.;
            double level = std::clamp(1. - (t - when) / .02, 0., 1.);
            auto ref = int16_t(std::lround(float(1000) + float(2000) * float(level)));
            check(third.audio.pcm[size_t(n) * 2] == ref && third.audio.pcm[size_t(n) * 2 + 1] == -ref,
                  "interrupted PCM");
        }
        bool bad = false;
        idx["packs"]["a"]["tracks"][0]["file"] = "../bad";
        try {
            mixGameplayRampWindow({}, "a", 0, idx, stat, 0, decode);
        } catch (const std::exception &) {
            bad = true;
        }
        check(bad, "path validation");
        std::cout << "static, every ramp sample across two windows, interruption, decode counts and invalid "
                     "path OK; peak="
                  << two.audio.scratchPeakBytes << "\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        return 1;
    }
}
