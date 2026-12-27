#pragma once
#include "../world-placement-json.h"
#include "../world-instances.h"
#include <algorithm>
#include <cmath>
#include <iterator>
#include <cstddef>
#include <string>
#include <utility>
#include <vector>
namespace wild::webgpu {
struct PlacementPage {
    unsigned id = 0;
    std::vector<std::string> names;
    std::vector<float> instances;
};
class PlacementPlan {
    struct Entry {
        const char *name;
        unsigned id;
    };
    inline static constexpr Entry catalog_[] = {
#include "placement-map.inc"
    };
    std::vector<WorldItem> items_;
    // All atlas pages remain here even if empty; capacities survive rebuilds.

    void prepareCatalog() {
        if (!pages.empty())
            return;
        for (const auto &entry : catalog_) {
            auto p =
                std::find_if(pages.begin(), pages.end(), [&](const auto &v) { return v.id == entry.id; });
            if (p == pages.end()) {
                pages.push_back({entry.id, {}, {}});
                p = std::prev(pages.end());
            }
            p->names.emplace_back(entry.name);
        }
        std::sort(pages.begin(), pages.end(), [](const auto &a, const auto &b) { return a.id < b.id; });
    }
  public:
    const std::vector<WorldItem> &items() const noexcept { return items_; }
    unsigned count = 0;
    float lamps[48]{};
    std::vector<PlacementPage> pages;
    template <class Height>
    bool build(const nlohmann::json &state, float focusX, float focusZ, Height heightAt) {
        count = 0;
        items_.clear();
        prepareCatalog();
        for (auto &p : pages)
            p.instances.clear();
        if (!wild::placeWorld(items_, state, true, focusX, focusZ, heightAt))
            return false;
        if (!render::prepareItems(items_, lamps, [&](const std::string &mesh, const auto &item) {
            const auto entry = std::find_if(std::begin(catalog_), std::end(catalog_),
                                            [&](const Entry &e) { return mesh == e.name; });
            if (entry == std::end(catalog_))
                return false;
            auto p =
                std::find_if(pages.begin(), pages.end(), [&](const auto &v) { return v.id == entry->id; });
            if (p == pages.end())
                return false;
            const auto slot = std::find(p->names.begin(), p->names.end(), mesh);
            if (slot == p->names.end())
                return false;
            p->instances.insert(p->instances.end(),
                                {item.x, item.y, item.z, item.scale, item.yaw, item.radius,
                                 float(slot - p->names.begin()), item.scaleX});
            return true;
        })) return false;
        count = static_cast<unsigned>(items_.size());
        return true;
    }
    bool sameGeometry(const PlacementPlan &other) const noexcept {
        if (pages.size() != other.pages.size())
            return false;
        for (std::size_t i = 0; i < pages.size(); ++i)
            if (pages[i].id != other.pages[i].id || pages[i].instances != other.pages[i].instances)
                return false;
        return true;
    }
    bool sameStructures(const PlacementPlan &other) const noexcept {
        return render::sameStructures(items_, other.items_);
    }
};
} // namespace wild::webgpu
