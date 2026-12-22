#pragma once
#include "gameplay-mix-window.h"
#include "gameplay-wrap-mixer.h"
#include "gameplay-ramp-mix-window.h"
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <sstream>
#include <string>
#include <thread>
#include <utility>

// One owner/presentation thread. Mixer and optional wake callback run on the worker.
// Wake must be quick, nonblocking and must not call back into this object.
class GameplayMixQueue {
  public:
    struct Key {
        uint64_t session;
        std::string pack, scene;
        size_t window;
        bool wrap = false;
        uint64_t clock = 0;
        std::optional<gameplay_scene::RampPlan> ramp{};
        uint64_t offset = 0;
        std::optional<uint64_t> count{};
        bool operator==(const Key &k) const {
            return session == k.session && pack == k.pack && scene == k.scene && window == k.window &&
                   wrap == k.wrap;
        }
    };
    struct Result {
        uint64_t ticket;
        Key key;
        std::optional<GameplayMixWindow> window;
        std::string error;
        std::optional<gameplay_scene::RampPlan> ramp{};
    };
    using Mixer = std::function<GameplayMixWindow(const Key &)>;
    using Wake = std::function<void()>;
    using RampMixer = std::function<GameplayRampWindow(const Key &)>;
    explicit GameplayMixQueue(Mixer mixer, Wake wake = {}, RampMixer rampMixer = {})
        : mixer_(std::move(mixer)), wake_(std::move(wake)), rampMixer_(std::move(rampMixer)) {
        if (!mixer_)
            throw std::invalid_argument("missing mixer");
        worker_ = std::thread([this] { run(); });
    }

  private:
    // The single mixer thread owns the cache across both request types.
    struct Bank {
        std::filesystem::path dir;
        uint64_t session = 0;
        nlohmann::json index;
        explicit Bank(std::filesystem::path directory) : dir(std::move(directory)) {}
        const nlohmann::json &forSession(uint64_t id) {
            if (session != id) {
                index = loadGameplayMusicIndex(dir);
                session = id;
            }
            return index;
        }
    };
    GameplayMixQueue(std::shared_ptr<Bank> bank, Wake wake)
        : GameplayMixQueue(
              [bank](const Key &k) {
                  const auto &index = bank->forSession(k.session);
                  return k.wrap ? mixGameplayWrapWindow(bank->dir, k.pack, k.scene, k.window, index)
                                : mixGameplayWindow(bank->dir, k.pack, k.scene, k.window, index);
              },
              std::move(wake),
              [bank](const Key &k) {
                  if (k.wrap)
                      return mixGameplayRampWrap(bank->dir, k.pack, k.window, bank->forSession(k.session),
                                                 *k.ramp, k.clock, [](const auto &path, const auto &range) {
                                                     return music_window::decode(path, range);
                                                 });
                  return mixGameplayRampWindow(
                      bank->dir, k.pack, k.window, bank->forSession(k.session), *k.ramp, k.clock,
                      [](const auto &path, const auto &range) { return music_window::decode(path, range); },
                      k.offset, k.count);
              }) {}

  public:
    explicit GameplayMixQueue(std::filesystem::path directory, Wake wake = {})
        : GameplayMixQueue(std::make_shared<Bank>(std::move(directory)), std::move(wake)) {}
    GameplayMixQueue(const GameplayMixQueue &) = delete;
    GameplayMixQueue &operator=(const GameplayMixQueue &) = delete;
    ~GameplayMixQueue() { shutdown(); }
    // New session ids must increase. This invalidates old results without waiting for active I/O.
    bool begin(uint64_t session) {
        std::lock_guard<std::mutex> l(mu_);
        if (stopping_ || !session || session <= lastSession_)
            return false;
        lastSession_ = session;
        session_ = session;
        invalidate();
        return true;
    }
    // Returns 0 on invalid or retired input. Identical outstanding static requests share a ticket.
    uint64_t request(const Key &key) {
        std::lock_guard<std::mutex> l(mu_);
        if (stopping_ || !session_ || key.session != session_ || (key.pack != "a" && key.pack != "b") ||
            (key.scene != "day" && key.scene != "night" && key.scene != "attack") || key.window > 65535)
            return 0;
        if ((key.offset || key.count) && (!key.ramp || key.wrap || (key.count && !*key.count)))
            return 0;
        if (key.ramp && !rampMixer_)
            return 0;
        if (!key.ramp && latest_ && !latest_->key.ramp && latest_->key == key)
            return latest_->ticket;
        Request r{++ticket_, key, ++epoch_};
        latest_ = r;
        pending_ = r;
        result_.reset();
        cv_.notify_one();
        return r.ticket;
    }
    std::optional<Result> take() {
        std::lock_guard<std::mutex> l(mu_);
        if (!result_)
            return std::nullopt;
        auto out = std::move(result_);
        result_.reset();
        if (latest_ && latest_->ticket == out->ticket)
            latest_.reset();
        return out;
    }
    void retire(uint64_t session) {
        std::lock_guard<std::mutex> l(mu_);
        if (!stopping_ && session_ == session) {
            session_ = 0;
            invalidate();
        }
    }
    // Final join can wait for an in-flight decode. Call outside presentation/audio and before MF/COM
    // teardown.
    void shutdown() {
        {
            std::lock_guard<std::mutex> l(mu_);
            if (!stopping_) {
                stopping_ = true;
                session_ = 0;
                invalidate();
            }
        }
        cv_.notify_all();
        if (worker_.joinable())
            worker_.join();
    }

  private:
    struct Request {
        uint64_t ticket;
        Key key;
        uint64_t epoch;
    };
    void invalidate() {
        ++epoch_;
        pending_.reset();
        latest_.reset();
        result_.reset();
    }
    void run() {
        HRESULT co = CoInitializeEx(nullptr, COINIT_MULTITHREADED),
                mf = FAILED(co) ? co : MFStartup(MF_VERSION, MFSTARTUP_FULL);
        std::string initError;
        if (FAILED(co) || FAILED(mf)) {
            std::ostringstream s;
            s << "COM/MF startup 0x" << std::hex << uint32_t(FAILED(co) ? co : mf);
            initError = s.str();
        }
        for (;;) {
            Request r;
            {
                std::unique_lock<std::mutex> l(mu_);
                cv_.wait(l, [&] { return stopping_ || pending_.has_value(); });
                if (stopping_)
                    break;
                r = std::move(*pending_);
                pending_.reset();
            }
            Result value{r.ticket, r.key, std::nullopt, {}};
            try {
                if (!initError.empty())
                    throw std::runtime_error(initError);
                GameplayMixWindow mixed;
                if (r.key.ramp) {
                    auto ramped = rampMixer_(r.key);
                    mixed = std::move(ramped.audio);
                    value.ramp = std::move(ramped.plan);
                } else
                    mixed = mixer_(r.key);
                const auto frames = mixed.endFrame - mixed.startFrame;
                if (mixed.endFrame <= mixed.startFrame || frames > 48000u * 7 || mixed.decodedTracks > 10 ||
                    mixed.mutedTracks != 10 - mixed.decodedTracks || mixed.pcm.size() != frames * 2)
                    throw std::runtime_error("incomplete mixed window");
                value.window = std::move(mixed);
            } catch (const std::exception &e) {
                value.ramp.reset();
                value.error = std::string(e.what()).substr(0, 512);
            } catch (...) {
                value.ramp.reset();
                value.error = "unknown mixer error";
            }
            bool publish = false;
            {
                std::lock_guard<std::mutex> l(mu_);
                if (!stopping_ && session_ == r.key.session && epoch_ == r.epoch && latest_ &&
                    latest_->ticket == r.ticket) {
                    result_ = std::move(value);
                    publish = true;
                }
            }
            if (publish && wake_)
                try {
                    wake_();
                } catch (...) {
                }
        }
        if (SUCCEEDED(mf))
            MFShutdown();
        if (SUCCEEDED(co))
            CoUninitialize();
    }
    Mixer mixer_;
    Wake wake_;
    RampMixer rampMixer_;
    std::mutex mu_;
    std::condition_variable cv_;
    std::thread worker_;
    bool stopping_ = false;
    uint64_t session_ = 0, lastSession_ = 0, ticket_ = 0, epoch_ = 0;
    std::optional<Request> pending_, latest_;
    std::optional<Result> result_;
};
