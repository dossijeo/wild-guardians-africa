#include "hinge.h"
#include <cmath>

namespace wild::physics {
bool articulatedStep(Bodies &bodies, const Hinges &hinges, const Point &gravity) noexcept {
    Bodies next = bodies;
    for (auto &body : next) {
        if (!(body.inverseMass > 0) || !std::isfinite(body.inverseMass) || !accelerate(body, gravity))
            return false;
        for (double v : body.inverseInertia)
            if (!std::isfinite(v))
                return false;
    }
    std::array<HingeRows, std::tuple_size_v<Hinges>> rows{};
    for (std::size_t i = 0; i < hinges.size(); ++i) {
        const auto &h = hinges[i];
        if (h.parent < 0 || static_cast<std::size_t>(h.parent) > i)
            return false;
        const auto &a = next[h.parent], &b = next[i + 1];
        if (!prepareAnchors(a, b, h, rows[i]) || !prepareAngles(a, b, h, rows[i]))
            return false;
    }
    // Alternate sweep direction to propagate impulses from root to limbs and back.
    for (int pass = 0; pass < 12; ++pass) {
        for (std::size_t k = 0; k < hinges.size(); ++k) {
            const auto i = pass % 2 ? hinges.size() - 1 - k : k;
            auto &a = next[hinges[i].parent], &b = next[i + 1];
            solveAnchors(a, b, rows[i]);
            solveAngles(a, b, rows[i], pass == 0);
        }
    }
    for (auto &body : next)
        if (!advancePose(body))
            return false;
    bodies = next;
    return true;
}
} // namespace wild::physics
