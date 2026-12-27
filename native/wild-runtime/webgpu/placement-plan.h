#pragma once
#include "../world-placement-json.h"
#include "../world-sun.h"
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
    struct Cursor {
        std::size_t page = 0, offset = 0;
    };
    static bool nextStructure(const PlacementPlan &plan, Cursor &cursor, unsigned &id,
                              const float *&row) noexcept {
        while (cursor.page < plan.pages.size()) {
            const auto &p = plan.pages[cursor.page];
            if (p.instances.size() % 8)
                return false;
            while (cursor.offset + 8 <= p.instances.size()) {
                const auto at = cursor.offset;
                cursor.offset += 8;
                const float index = p.instances[at + 6];
                if (!std::isfinite(index) || index < 0 || std::floor(index) != index ||
                    index >= float(p.names.size()))
                    return false;
                if (p.names[static_cast<std::size_t>(index)].rfind("crop:", 0) == 0)
                    continue;
                id = p.id;
                row = p.instances.data() + at;
                return true;
            }
            ++cursor.page;
            cursor.offset = 0;
        }
        row = nullptr;
        return true;
    }

  public:
    const std::vector<WorldItem> &items() const noexcept { return items_; }
    unsigned count = 0;
    float lamps[48]{};
    std::vector<PlacementPage> pages;
    template <class Height>
    bool build(const nlohmann::json &state, float focusX, float focusZ, Height heightAt) {
        count = 0;
        std::fill_n(lamps, 48, 0.f);
        items_.clear();
        prepareCatalog();
        for (auto &p : pages)
            p.instances.clear();
        if (!wild::placeWorld(items_, state, true, focusX, focusZ, heightAt))
            return false;
        int lamp = 0;
        for (const auto &item : items_) {
            const auto entry = std::find_if(std::begin(catalog_), std::end(catalog_),
                                            [&](const Entry &e) { return item.mesh == e.name; });
            if (entry == std::end(catalog_))
                return false;
            auto p =
                std::find_if(pages.begin(), pages.end(), [&](const auto &v) { return v.id == entry->id; });
            if (p == pages.end())
                return false;
            const auto slot = std::find(p->names.begin(), p->names.end(), item.mesh);
            if (slot == p->names.end())
                return false;
            p->instances.insert(p->instances.end(),
                                {item.x, item.y, item.z, item.scale, item.yaw, item.radius,
                                 float(slot - p->names.begin()), item.scaleX});
            wild::sun::addEntrance(item, lamps, lamp);
        }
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
        Cursor a{}, b{};
        for (;;) {
            unsigned ai = 0, bi = 0;
            const float *ar = nullptr, *br = nullptr;
            if (!nextStructure(*this, a, ai, ar) || !nextStructure(other, b, bi, br))
                return false;
            if (!ar || !br)
                return ar == br;
            if (ai != bi || !std::equal(ar, ar + 8, br))
                return false;
        }
    }
};
} // namespace wild::webgpu
