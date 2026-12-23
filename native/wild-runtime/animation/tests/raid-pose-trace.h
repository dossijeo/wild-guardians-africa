#pragma once
#include "../../world-frame.h"
#include "../../motion/palette-batch.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <iostream>
#include <stdexcept>
#include <vector>

namespace raid_test {
class PoseTrace {
    struct Actor {
        std::uint64_t id = 0;
        std::array<char, 128> initialClip{}, lastClip{};
        double initialTime = 0, lastTime = 0, x = 0, z = 0, maxMove = 0, maxMatrix = 0;
        std::size_t timeChanges = 0, clipChanges = 0;
        std::vector<wild::motion::JointMatrix> initial;
    };
    std::array<Actor, 6> actors_{};
    bool started_ = false;
    double startDay_ = 0, endDay_ = 0;
    std::size_t frames_ = 0;
    static void copyClip(std::array<char, 128> &to, const std::string &from) {
        if (from.size() >= to.size())
            throw std::runtime_error("Raid clip name too long");
        std::memcpy(to.data(), from.data(), from.size());
        to[from.size()] = '\0';
    }

  public:
    void observe(double dayTime, const std::vector<WorldActor> &live,
                 const wild::motion::PaletteBatch &batch) {
        if (!std::isfinite(dayTime) || batch.size() != actors_.size() || !batch.data())
            throw std::runtime_error("Invalid raid trace frame");
        std::array<const WorldActor *, 6> selected{};
        std::size_t found = 0;
        for (const auto &actor : live)
            if (actor.model == "warthog" && actor.sampleId) {
                if (found == selected.size())
                    throw std::runtime_error("Raid composition changed");
                selected[found++] = &actor;
            }
        if (found != selected.size())
            throw std::runtime_error("Raid composition changed");
        if (!started_) {
            startDay_ = dayTime;
            for (std::size_t i = 0; i < selected.size(); ++i) {
                const auto &a = *selected[i];
                if (!std::isfinite(a.x) || !std::isfinite(a.z) || !std::isfinite(a.time))
                    throw std::runtime_error("Invalid initial raid actor");
                for (std::size_t j = 0; j < i; ++j)
                    if (actors_[j].id == a.sampleId)
                        throw std::runtime_error("Duplicate raid actor");
                auto &row = actors_[i];
                row.id = a.sampleId;
                row.x = a.x;
                row.z = a.z;
                row.initialTime = row.lastTime = a.time;
                copyClip(row.initialClip, a.clip);
                copyClip(row.lastClip, a.clip);
                std::size_t j = 0;
                while (j < batch.size() && batch.id(j) != a.sampleId)
                    ++j;
                if (j == batch.size() || !batch.count(j) || batch.offset(j) > batch.used() ||
                    batch.count(j) > batch.used() - batch.offset(j))
                    throw std::runtime_error("Initial raid palette missing");
                const auto *p = batch.data() + batch.offset(j);
                for (std::size_t k = 0; k < batch.count(j); ++k)
                    for (float v : p[k].v)
                        if (!std::isfinite(v))
                            throw std::runtime_error("Nonfinite initial raid palette");
                row.initial.assign(p, p + batch.count(j));
            }
            started_ = true;
        } else {
            for (auto &row : actors_) {
                const WorldActor *a = nullptr;
                for (const auto *candidate : selected)
                    if (candidate->sampleId == row.id) {
                        if (a)
                            throw std::runtime_error("Duplicate raid actor");
                        a = candidate;
                    }
                if (!a || !std::isfinite(a->x) || !std::isfinite(a->z) || !std::isfinite(a->time))
                    throw std::runtime_error("Invalid or missing raid actor");
                std::size_t j = 0;
                while (j < batch.size() && batch.id(j) != row.id)
                    ++j;
                if (j == batch.size() || batch.count(j) != row.initial.size() ||
                    batch.offset(j) > batch.used() || batch.count(j) > batch.used() - batch.offset(j))
                    throw std::runtime_error("Raid palette changed");
                if (a->time != row.lastTime)
                    ++row.timeChanges;
                if (a->clip != row.lastClip.data())
                    ++row.clipChanges;
                copyClip(row.lastClip, a->clip);
                row.lastTime = a->time;
                row.maxMove = std::max(row.maxMove, std::hypot(double(a->x) - row.x, double(a->z) - row.z));
                const auto *p = batch.data() + batch.offset(j);
                for (std::size_t k = 0; k < row.initial.size(); ++k)
                    for (std::size_t n = 0; n < 16; ++n) {
                        const double v = p[k].v[n];
                        if (!std::isfinite(v))
                            throw std::runtime_error("Nonfinite raid palette");
                        row.maxMatrix = std::max(row.maxMatrix, std::abs(v - row.initial[k].v[n]));
                    }
            }
        }
        endDay_ = dayTime;
        ++frames_;
    }
    void report() const {
        if (!started_)
            throw std::runtime_error("Raid trace has no frames");
        std::cout << "RAID_POSE_TRACE frames=" << frames_ << " dayStart=" << startDay_
                  << " dayEnd=" << endDay_ << '\n';
        for (const auto &a : actors_)
            std::cout << " id=" << a.id << " clip=" << a.initialClip.data() << "->" << a.lastClip.data()
                      << " time=" << a.initialTime << "->" << a.lastTime << " timeChanges=" << a.timeChanges
                      << " clipChanges=" << a.clipChanges << " maxDisplacement=" << a.maxMove
                      << " maxMatrixDelta=" << a.maxMatrix << '\n';
    }
};
} // namespace raid_test
