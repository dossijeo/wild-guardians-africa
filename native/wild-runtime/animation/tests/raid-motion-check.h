#pragma once
#include "../../motion/palette-batch.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <vector>

namespace raid_test {
class MotionCheck {
    struct Actor {
        std::uint64_t id = 0;
        std::vector<wild::motion::JointMatrix> start;
        double maxDelta = 0;
    };
    std::array<Actor, 6> actors_{};
    std::vector<unsigned char> frozen_;
    bool started_ = false, observed_ = false;

  public:
    void start(const wild::motion::PaletteBatch &batch, const std::vector<unsigned char> &frozen) {
        if (started_ || batch.size() != actors_.size() || frozen.empty() || frozen.size() % 4)
            throw std::runtime_error("Invalid initial raid motion frame");
        for (std::size_t i = 0; i < actors_.size(); ++i) {
            const auto id = batch.id(i);
            const auto n = batch.count(i), off = batch.offset(i);
            if (!id || !n || off > batch.used() || n > batch.used() - off || !batch.data())
                throw std::runtime_error("Invalid initial raid palette");
            for (std::size_t j = 0; j < i; ++j)
                if (actors_[j].id == id)
                    throw std::runtime_error("Duplicate raid identity");
            for (std::size_t j = 0; j < n; ++j)
                for (float v : batch.data()[off + j].v)
                    if (!std::isfinite(v))
                        throw std::runtime_error("Nonfinite initial raid palette");
            actors_[i].id = id;
            actors_[i].start.assign(batch.data() + off, batch.data() + off + n);
        }
        frozen_ = frozen;
        started_ = true;
    }
    void observe(const wild::motion::PaletteBatch &batch) {
        if (!started_ || batch.size() != actors_.size())
            throw std::runtime_error("Invalid observed raid batch");
        std::array<bool, 6> seen{};
        for (std::size_t i = 0; i < batch.size(); ++i) {
            const auto id = batch.id(i);
            const auto n = batch.count(i), off = batch.offset(i);
            std::size_t index = 0;
            while (index < actors_.size() && actors_[index].id != id)
                ++index;
            if (index == actors_.size() || seen[index] || n != actors_[index].start.size() ||
                off > batch.used() || n > batch.used() - off || !batch.data())
                throw std::runtime_error("Raid palette identity or length changed");
            seen[index] = true;
            for (std::size_t j = 0; j < n; ++j)
                for (std::size_t k = 0; k < 16; ++k) {
                    const double value = batch.data()[off + j].v[k];
                    if (!std::isfinite(value))
                        throw std::runtime_error("Nonfinite observed raid palette");
                    actors_[index].maxDelta =
                        std::max(actors_[index].maxDelta, std::abs(value - actors_[index].start[j].v[k]));
                }
        }
        observed_ = true;
    }
    bool changed() const noexcept {
        if (!started_ || !observed_)
            return false;
        for (const auto &actor : actors_)
            if (actor.maxDelta > 1e-6)
                return true;
        return false;
    }
    void finish(const std::vector<unsigned char> &pixels) {
        if (!started_ || pixels.size() != frozen_.size() || !changed())
            throw std::runtime_error("Raid palettes did not animate");
        std::size_t changedPixels = 0, changingActors = 0;
        double maximum = 0;
        for (const auto &a : actors_) {
            maximum = std::max(maximum, a.maxDelta);
            if (a.maxDelta > 1e-6)
                ++changingActors;
        }
        for (std::size_t i = 0; i < pixels.size(); i += 4) {
            int difference = 0;
            for (int c = 0; c < 3; ++c)
                difference = std::max(difference, std::abs(int(pixels[i + c]) - int(frozen_[i + c])));
            if (difference >= 4)
                ++changedPixels;
        }
        if (changedPixels < 10)
            throw std::runtime_error("Raid scene did not visibly change");
        std::cout << "RAID_MOTION actorsChanged=" << changingActors << " maxMatrixDelta=" << maximum
                  << " changedRGBPixels=" << changedPixels << '\n';
    }
};
} // namespace raid_test
