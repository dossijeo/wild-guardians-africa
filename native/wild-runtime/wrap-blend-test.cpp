#define SDL_MAIN_HANDLED
#include "wrap-blend-job.h"
#include "gameplay-mix-queue.h"
#include <SDL3/SDL.h>
#include <json.hpp>
#include <chrono>
#include <condition_variable>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <mutex>
#include <stdexcept>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
template <class F> bool wait(F f) {
    for (int i = 0; i < 1000; i++) {
        if (f())
            return true;
        SDL_Delay(2);
    }
    return f();
}
int main(int argc, char **argv) {
    try {
        check(argc == 2, "index directory");
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            std::ifstream in(std::filesystem::u8path(argv[1]) / "index.json");
            auto index = nlohmann::json::parse(in);
            GameplayMixQueue queue(std::filesystem::u8path(argv[1]));
            uint64_t session = 0;
            for (auto id : {"a", "b"}) {
                const auto &pack = index.at("packs").at(id);
                std::vector<gameplay_wrap::Range> ranges;
                for (const auto &w : pack.at("tracks").at(0).at("windows"))
                    ranges.push_back({w.at("startSample"), w.at("endSample")});
                const auto &last = pack.at("source").at("navigation").at("sections").back();
                auto plan = gameplay_wrap::plan(ranges, last.at("start"), last.at("end"));
                check(plan.fadeFrames == 192000 && plan.fadeStart + plan.fadeFrames == plan.duration,
                      "web wrap rule");
                check(plan.tail.size() == 1 && plan.head.size() == 1, "real window coverage");
                check(queue.begin(++session), "mix queue start");
                auto mix = [&](size_t window, bool wrap) {
                    const GameplayMixQueue::Key key{session, id, "day", window, wrap};
                    const auto ticket = queue.request(key);
                    check(ticket != 0, "queue rejected request");
                    const auto deadline = SDL_GetTicks() + 30000;
                    while (SDL_GetTicks() < deadline) {
                        if (auto result = queue.take()) {
                            check(result->ticket == ticket && result->key == key, "wrong window delivered");
                            if (!result->window)
                                throw std::runtime_error(result->error);
                            return std::move(*result->window);
                        }
                        SDL_Delay(5);
                    }
                    throw std::runtime_error("real mix timeout");
                };
                const auto started = SDL_GetTicks();
                const auto fade = mix(ranges.size() - 1, true);
                check(fade.startFrame == plan.fadeStart && fade.endFrame == plan.duration &&
                          fade.pcm.size() == plan.fadeFrames * 2 && fade.decodedTracks == 8 &&
                          fade.mutedTracks == 2,
                      "wrong wrap extent or layers");
                std::cout << id << " wrap_ms=" << SDL_GetTicks() - started
                          << " scratch_pcm_bytes=" << fade.scratchPeakBytes << std::endl;
                const auto tail = mix(ranges.size() - 1, false);
                const auto head = mix(0, false);
                check(tail.pcm.size() >= fade.pcm.size() && head.pcm.size() >= fade.pcm.size(),
                      "short mix source");
                for (size_t i = 0; i < fade.pcm.size(); ++i) {
                    const auto a = tail.pcm[tail.pcm.size() - fade.pcm.size() + i];
                    const auto b = head.pcm[i];
                    const double f = double(i / 2) / double(plan.fadeFrames);
                    check(std::abs(fade.pcm[i] - (a + (b - a) * f)) <= .500001, "wrong wrap sample");
                }
                queue.retire(session);
            }
            const std::vector<gameplay_wrap::Range> shortLayout{{0, 9600}, {9600, 14400}};
            auto plan = gameplay_wrap::plan(shortLayout, 0, .3);
            check(plan.fadeFrames == 12000 && plan.fadeStart == 2400 && plan.tail.size() == 2 &&
                      plan.head.size() == 2,
                  "partial window spans");
            std::vector<int16_t> tail(plan.fadeFrames * 2, 1000), head(plan.fadeFrames * 2, 3000);
            WrapBlendJob job;
            check(job.begin(1), "begin");
            auto id = job.submit(1, std::move(tail), std::move(head));
            check(id, "submit");
            std::optional<WrapBlendJob::Result> result;
            check(wait([&] {
                      result = job.take();
                      return bool(result);
                  }),
                  "result timeout");
            check(result->session == 1 && result->ticket == id && result->error.empty() &&
                      result->pcm.size() == 24000,
                  "result");
            check(result->pcm[0] == 1000 && result->pcm[12000] == 2000 && result->pcm.back() == 3000,
                  "linear envelopes");
            SDL_AudioSpec spec{SDL_AUDIO_S16, 2, 48000};
            auto *stream =
                SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, nullptr, nullptr);
            check(stream, "dummy open");
            check(SDL_PutAudioStreamData(stream, result->pcm.data(), int(result->pcm.size() * 2)), "enqueue");
            const int queued = SDL_GetAudioStreamQueued(stream);
            check(queued == 48000, "queued bytes");
            SDL_Delay(25);
            check(SDL_GetAudioStreamQueued(stream) == queued, "paused advanced");
            check(SDL_ResumeAudioStreamDevice(stream), "resume");
            check(wait([&] { return SDL_GetAudioStreamQueued(stream) < queued; }), "resume did not consume");
            check(SDL_PauseAudioStreamDevice(stream), "pause");
            check(SDL_ClearAudioStream(stream), "clear on retire");
            SDL_DestroyAudioStream(stream);
            job.retire(1);
            check(job.begin(2), "begin long");
            auto start = std::chrono::steady_clock::now();
            check(job.submit(2, std::vector<int16_t>(gameplay_wrap::maxFade * 2, 1000),
                             std::vector<int16_t>(gameplay_wrap::maxFade * 2, 3000)),
                  "long submit");
            result.reset();
            check(wait([&] {
                      result = job.take();
                      return bool(result);
                  }),
                  "long blend timeout");
            auto ms =
                std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
            check(result->pcm.size() == gameplay_wrap::maxFade * 2, "long result");
            std::cout << "four-second fade worker_ms=" << ms
                      << " pcm_bytes=" << result->pcm.size() * sizeof(int16_t) << "\n";
            job.retire(2);
            job.shutdown();
            struct Gate {
                std::mutex mu;
                std::condition_variable cv;
                bool entered = false, release = false;
            } gate;
            WrapBlendJob delayed([&](const auto &a, const auto &b) {
                std::unique_lock<std::mutex> l(gate.mu);
                gate.entered = true;
                gate.cv.notify_all();
                gate.cv.wait_for(l, std::chrono::seconds(3), [&] { return gate.release; });
                l.unlock();
                return gameplay_wrap::blend(a, b);
            });
            check(delayed.begin(7), "begin delayed");
            check(delayed.submit(7, std::vector<int16_t>(100, 1), std::vector<int16_t>(100, 2)),
                  "submit delayed");
            {
                std::unique_lock<std::mutex> l(gate.mu);
                check(gate.cv.wait_for(l, std::chrono::seconds(2), [&] { return gate.entered; }),
                      "delayed gate");
            }
            delayed.retire(7);
            check(delayed.begin(8), "new session");
            {
                std::lock_guard<std::mutex> l(gate.mu);
                gate.release = true;
            }
            gate.cv.notify_all();
            SDL_Delay(30);
            check(!delayed.take(), "retired output leaked");
            delayed.shutdown();
        }
        SDL_Quit();
        std::cout << "A/B web fade, partial spans, worker blend, dummy pause and retire OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
