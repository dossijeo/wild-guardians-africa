#pragma once
#include "camera-window.h"
#include "world-frame.h"
#include <atomic>
#include <memory>
#include <mutex>

namespace wild::terrain {
// The campaign map and its route graph never follow the camera. The owner
// thread samples only the missing visual tiles and yields between them.
struct CameraTerrain {
    CameraWindow window;
    WorldFrame frame;
    unsigned cursor = 0;
    std::shared_ptr<const CameraTerrain> previous;
    std::vector<WorldChunk> initial;
    explicit CameraTerrain(CameraWindow center, const WorldFrame &home,
                           std::shared_ptr<const CameraTerrain> current)
        : window(center), previous(std::move(current)) {
        frame.seed = home.seed;
        frame.biome = home.biome;
        frame.culture = home.culture;
        frame.villageX = home.villageX;
        frame.villageZ = home.villageZ;
        frame.x = home.x;
        frame.z = home.z;
        frame.landscapeRevision = home.landscapeRevision;
        for (const auto &item : home.items)
            if (item.mesh.rfind("unit:",0) == 0) frame.items.push_back(item);
        frame.chunks.reserve(25);
        if (!previous) {
            for (const auto &chunk : home.chunks)
                if (std::abs(chunk.cx-center.x)<=2 && std::abs(chunk.cz-center.z)<=2)
                    initial.push_back(chunk);
        }
    }
    bool step();
};

// Shared only by one campaign and its visual consumer. Cancellation and
// publication are serialised with the replacement of the single request.
class CameraRequests {
    using Work = std::shared_ptr<CameraTerrain>;
    std::mutex guard;
    Work job, ready;
    bool failed = false;
  public:
    void replace(Work next = {}) {
        std::lock_guard lock(guard);
        job = std::move(next);
        ready.reset();
        failed = false;
    }
    Work take(bool &error) {
        std::lock_guard lock(guard);
        error = failed;
        return std::move(ready);
    }
    bool run() {
        Work work;
        {
            std::lock_guard lock(guard);
            work = job;
        }
        if (!work) return false;
        bool done = false, error = false;
        try { done = work->step(); }
        catch (...) { error = true; }
        std::lock_guard lock(guard);
        if (job != work) return bool(job);
        if (!error && !done) return true;
        failed = error;
        if (!error) ready = std::move(job);
        job.reset();
        return false;
    }
};
} // namespace wild::terrain
