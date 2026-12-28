#pragma once
#include "world-frame.h"
#include <cstdint>

namespace wild::render {
// A guide can be appended after publication and reallocate the array.
// Record a slot, never a pointer into mutable pose storage.
struct CastSource {
    size_t index = SIZE_MAX;
    static bool eligible(const WorldActor &a) {
        return a.model == "guardian" && a.id != "tutorial-guide";
    }
    // Camera cues use the full publication even before the model is resident.
    static CastSource published(const std::vector<WorldActor> &rows) {
        CastSource result;
        for (size_t i = 0; i < rows.size() && result.index == SIZE_MAX; ++i)
            result.observe(rows[i], i);
        return result;
    }
    bool present() const { return index != SIZE_MAX; }
    void observe(const WorldActor &a, size_t i) {
        if (index == SIZE_MAX && eligible(a)) index = i;
    }
    const WorldActor *get(const std::vector<WorldActor> &rows) const {
        return index < rows.size() ? &rows[index] : nullptr;
    }
};
} // namespace wild::render
