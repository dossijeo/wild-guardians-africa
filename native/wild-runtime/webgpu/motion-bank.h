#pragma once
#include "../motion/animal-motion.h"
#include "../motion/animal-sampler.h"
#include "../motion/impact-assets.h"
#include <array>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <string_view>
namespace wild::webgpu {
// Single owner: entries are never replaced, so sampler pointers remain stable.
class MotionBank {
    struct Entry {
        std::shared_ptr<const wild::motion::AnimalMotion> motion;
        wild::motion::AnimalSampler sampler;
        std::shared_ptr<const wild::motion::ImpactAssets> impact;
        Entry(std::shared_ptr<const wild::motion::AnimalMotion> data)
            : motion(std::move(data)), sampler(motion->asset, motion->support) {}
    };
    static constexpr std::array<std::string_view, 5> names_ = {"warthog", "lion", "rhino", "hyena",
                                                               "buffalo"};
    std::array<std::unique_ptr<Entry>, 5> entries_{};
    bool failure_ = false;
    static size_t index(std::string_view species) noexcept {
        for (size_t i = 0; i < names_.size(); ++i)
            if (names_[i] == species)
                return i;
        return names_.size();
    }

  public:
    MotionBank() = default;
    MotionBank(const MotionBank &) = delete;
    MotionBank &operator=(const MotionBank &) = delete;
    void poll() noexcept {}
    wild::motion::AnimalSampler *request(std::string_view species) noexcept {
        size_t i = index(species);
        return i < entries_.size() && entries_[i] ? &entries_[i]->sampler : nullptr;
    }
    std::shared_ptr<const wild::motion::AnimalMotion> share(std::string_view species) const noexcept {
        size_t i = index(species);
        return i < entries_.size() && entries_[i] ? entries_[i]->motion : nullptr;
    }
    bool ready(std::string_view species) const noexcept { return bool(share(species)); }
    bool failed() const noexcept { return failure_; }
    std::shared_ptr<const motion::ImpactAssets> impact(std::string_view species) const noexcept {
        const size_t i = index(species);
        return i < entries_.size() && entries_[i] ? entries_[i]->impact : nullptr;
    }
    bool install(std::string_view species, const std::uint8_t *motion, size_t motionBytes,
                 const std::uint8_t *support, size_t supportBytes,
                 const std::array<wild::motion::ImpactAssets::Bytes, 4> *extras = nullptr) noexcept {
        size_t i = index(species);
        if (i == entries_.size())
            return false;
        if (entries_[i])
            return false;
        try {
            auto data = std::make_shared<const wild::motion::AnimalMotion>(
                std::string(species), motion, motionBytes, support, supportBytes);
            auto entry = std::make_unique<Entry>(std::move(data));
            if (extras)
                entry->impact = std::make_shared<const wild::motion::ImpactAssets>(
                    entry->motion, (*extras)[0], (*extras)[1], (*extras)[2], (*extras)[3]);
            entries_[i] = std::move(entry);
            return true;
        } catch (...) {
            failure_ = true;
            return false;
        }
    }
};
} // namespace wild::webgpu
