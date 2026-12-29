#pragma once
#include "animal-sampler.h"
#include "animal-motion.h"
#if defined(WILD_CAMPAIGN_FRAMES) && defined(WILD_CPP_HOST)
#include "impact-assets.h"
#endif
#include "../resources/layout.h"
#include "../campaign-loader.h"
#include <array>
#include <cstdio>
#include <filesystem>
#include <future>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>

namespace wild::motion {
// Single caller. Assets and sampler occupy a stable allocation until close().
class AnimalBank {
    struct Loaded {
        std::shared_ptr<const AnimalMotion> data;
        AnimalSampler sampler;
#if defined(WILD_CAMPAIGN_FRAMES) && defined(WILD_CPP_HOST)
        std::shared_ptr<const ImpactAssets> impact;
#endif
        Loaded(const std::filesystem::path &dir, const std::string &name)
            : data(std::make_shared<const AnimalMotion>(dir, name)), sampler(data->asset, data->support) {
#if defined(WILD_CAMPAIGN_FRAMES) && defined(WILD_CPP_HOST)
            // Read on the bank worker, never in the contact frame.
            try {
                impact = std::make_shared<const ImpactAssets>(dir, data);
            } catch (const std::exception &error) {
                std::fprintf(stderr, "Animal impact %s: %s\n", name.c_str(), error.what());
            }
#endif
        }
    };
    struct Draft {
        std::unique_ptr<Loaded> data;
        std::string error;
    };
    enum class State { idle, queued, loading, ready, failed };
    static constexpr std::array<std::string_view, 5> names_ = {"warthog", "lion", "rhino", "hyena",
                                                               "buffalo"};
    BackgroundJob<std::unique_ptr<Draft>> job_;
    std::array<std::unique_ptr<Loaded>, 5> entries_{};
    std::array<State, 5> states_{};
    std::filesystem::path dir_;
    int active_ = -1;
    bool open_ = false, stopped_ = false, failure_ = false;
    void failedAt(std::size_t i, const char *why) {
        states_[i] = State::failed;
        failure_ = true;
        std::fprintf(stderr, "AnimalBank %.*s: %s\n", int(names_[i].size()), names_[i].data(), why);
    }
    void schedule() {
        if (!open_ || active_ >= 0)
            return;
        for (std::size_t i = 0; i < states_.size(); i++)
            if (states_[i] == State::queued) {
                const auto directory = dir_;
                const std::string name(names_[i]);
                try {
                    job_.start(std::packaged_task<std::unique_ptr<Draft>()>([directory, name] {
                        auto draft = std::make_unique<Draft>();
                        try {
                            draft->data = std::make_unique<Loaded>(directory, name);
                        } catch (const std::exception &e) {
                            draft->error = e.what();
                        } catch (...) {
                            draft->error = "Unknown load failure";
                        }
                        return draft;
                    }));
                    active_ = int(i);
                    states_[i] = State::loading;
                } catch (const std::exception &e) {
                    failedAt(i, e.what());
                } catch (...) {
                    failedAt(i, "Cannot schedule load");
                }
                return;
            }
    }

  public:
    AnimalBank() = default;
    AnimalBank(const AnimalBank &) = delete;
    AnimalBank &operator=(const AnimalBank &) = delete;
    void open(const std::filesystem::path &directory) {
        if (stopped_)
            throw std::logic_error("AnimalBank shut down");
        if (!wild::resource::motionDirectory(directory))
            throw std::invalid_argument("Motion directory must be absolute");
        close();
        dir_ = directory;
        open_ = true;
    }
    void poll() {
        if (!open_)
            return;
        if (active_ >= 0) {
            try {
                auto draft = job_.poll();
                if (draft) {
                    const auto i = std::size_t(active_);
                    active_ = -1;
                    if (draft->data) {
                        entries_[i] = std::move(draft->data);
                        states_[i] = State::ready;
                    } else
                        failedAt(i, draft->error.empty() ? "Load failed" : draft->error.c_str());
                }
            } catch (const std::exception &e) {
                const auto i = std::size_t(active_);
                active_ = -1;
                failedAt(i, e.what());
            } catch (...) {
                const auto i = std::size_t(active_);
                active_ = -1;
                failedAt(i, "Unknown load failure");
            }
        }
        schedule();
    }
    AnimalSampler *request(std::string_view species) {
        if (!open_)
            return nullptr;
        for (std::size_t i = 0; i < names_.size(); i++)
            if (names_[i] == species) {
                if (states_[i] == State::ready)
                    return &entries_[i]->sampler;
                if (states_[i] == State::idle)
                    states_[i] = State::queued;
                schedule();
                return nullptr;
            }
        return nullptr;
    }
    // Observe residency without requesting, polling, or starting a load.
    std::shared_ptr<const AnimalMotion> share(std::string_view species) const noexcept {
        if (!open_)
            return {};
        for (std::size_t i = 0; i < names_.size(); ++i)
            if (names_[i] == species)
                return states_[i] == State::ready && entries_[i] ? entries_[i]->data : nullptr;
        return {};
    }
#if defined(WILD_CAMPAIGN_FRAMES) && defined(WILD_CPP_HOST)
    std::shared_ptr<const ImpactAssets> impact(std::string_view species) const noexcept {
        for (std::size_t i = 0; i < names_.size(); ++i)
            if (names_[i] == species && entries_[i]) return entries_[i]->impact;
        return {};
    }
#endif
    bool failed(std::string_view species) const noexcept {
        for (std::size_t i = 0; i < names_.size(); ++i)
            if (names_[i] == species)
                return states_[i] == State::failed;
        return true;
    }
    bool failed() const noexcept { return failure_; }
    void close() {
        open_ = false;
        job_.cancel();
        active_ = -1;
        for (auto &entry : entries_)
            entry.reset();
        states_.fill(State::idle);
        failure_ = false;
        dir_.clear();
    }
    void shutdown() {
        if (stopped_)
            return;
        close();
        job_.shutdown();
        stopped_ = true;
    }
};
} // namespace wild::motion
