#pragma once
#include "palette-view.h"
#include "exit-view.h"
#include <memory>
#include <string>
#include <vector>

namespace wild::campaign {
// Owned snapshot, detached from pipe and session; immutable when published.
struct FrameBody {
    std::vector<PaletteView> poses;
    std::vector<std::shared_ptr<const ExitView>> exits;
    const PaletteView *find(const std::string &id) const noexcept {
        for (const auto &pose : poses)
            if (pose.id == id)
                return &pose;
        return nullptr;
    }
};
} // namespace wild::campaign
