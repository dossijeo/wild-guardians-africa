#pragma once
#include <cstddef>
#include <optional>
#include <stdexcept>
#include <vector>

enum class WorldCreateKind {
    Vertices,
    Indices,
    Terrain,
    TerrainIndices,
    Meshlets,
    Water,
    Instances,
    InstanceTransfer,
    SunDepth,
    Texture
};
struct WorldCreateStep {
    WorldCreateKind kind;
    size_t texture = 0;
};
class WorldCreatePlan {
    std::vector<WorldCreateStep> steps;
    size_t cursor = 0;
    bool cancelled = false;

  public:
    WorldCreatePlan(bool water, size_t textures) {
        steps = {{WorldCreateKind::Vertices},
                 {WorldCreateKind::Indices},
                 {WorldCreateKind::Terrain},
                 {WorldCreateKind::TerrainIndices},
                 {WorldCreateKind::Meshlets}};
        if (water)
            steps.push_back({WorldCreateKind::Water});
        steps.push_back({WorldCreateKind::Instances});
        steps.push_back({WorldCreateKind::InstanceTransfer});
        steps.push_back({WorldCreateKind::SunDepth});
        for (size_t i = 0; i < textures; i++)
            steps.push_back({WorldCreateKind::Texture, i});
    }
    std::optional<WorldCreateStep> next() const {
        if (cancelled || cursor == steps.size())
            return std::nullopt;
        return steps[cursor];
    }
    void complete() {
        if (cancelled || cursor >= steps.size())
            throw std::logic_error("no pending creation");
        ++cursor;
    }
    void cancel() { cancelled = true; }
    bool done() const { return !cancelled && cursor == steps.size(); }
    bool isCancelled() const { return cancelled; }
    size_t remaining() const { return cancelled ? 0 : steps.size() - cursor; }
};
