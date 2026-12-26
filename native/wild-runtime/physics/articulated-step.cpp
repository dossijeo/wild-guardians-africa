#include "terrain-contact.h"
#include "terrain-hull.h"
#include "box-support.h"
#include "box-filter.h"
#include <algorithm>
#include <cmath>
#include <optional>

namespace wild::physics {
namespace {
struct GroundContacts {
    struct Boxes {
        std::array<std::array<PlaneContact, 3>, std::tuple_size_v<Bodies>> rows{};
        std::array<std::size_t, std::tuple_size_v<Bodies>> counts{};
    };
    const FittedLaunch &fit;
    GroundPlane plane;
    const TerrainView *terrain = nullptr;
    const terrain_detail::TerrainHulls *hulls = nullptr;
    std::array<PlaneContact, std::tuple_size_v<Bodies>> rows{};
    std::optional<Boxes> boxes{};
    bool prepare(const Bodies &next) noexcept {
        if (terrain && terrain->solids.count && !terrain->solids.data)
            return false;
        if (terrain && terrain->solids.count && !boxes)
            boxes.emplace();
        if (boxes)
            boxes->counts.fill(0);
        for (std::size_t i = 0; i < next.size(); ++i) {
            if (terrain) {
                GroundPlane face{};
                Point point{};
                double gap{};
                if (!terrainSupportDistinct(*terrain, next[i], fit.launch.parts[i], fit.volumes[i],
                                            (*hulls)[i], face, point, gap) ||
                    !prepareContactAt(next[i], point, face, rows[i], SolverStep::Contact))
                    return false;
            } else if (!prepareContact(next[i], fit.launch.parts[i], fit.volumes[i], plane, rows[i],
                                       SolverStep::Contact))
                return false;
            if (terrain && boxes) {
                bool candidate = false;
                if (!box_detail::mayTouch(next[i], fit.launch.parts[i], fit.volumes[i], (*hulls)[i],
                                          terrain->solids, candidate))
                    return false;
                if (!candidate)
                    continue;
                box_detail::Extents bounds{};
                if (!box_detail::project(next[i], fit.launch.parts[i], fit.volumes[i], bounds))
                    return false;
                for (std::size_t j = 0; j < terrain->solids.count; ++j) {
                    GroundPlane face{};
                    Point point{};
                    bool touching = false;
                    if (!box_detail::contact(bounds, terrain->solids.data[j], face, point, touching))
                        return false;
                    if (!touching)
                        continue;
                    auto &count = boxes->counts[i];
                    if (count == boxes->rows[i].size() ||
                        !prepareContactAt(next[i], point, face, boxes->rows[i][count], SolverStep::Contact))
                        return false;
                    ++count;
                }
            }
        }
        return true;
    }
    void solve(Bodies &next) noexcept {
        for (std::size_t i = 0; i < next.size(); ++i) {
            solveContact(next[i], rows[i]);
            if (boxes)
                for (std::size_t j = 0; j < boxes->counts[i]; ++j)
                    solveContact(next[i], boxes->rows[i][j]);
        }
    }
    // With frozen orientations, a tree has a unique set of anchor-compatible
    // positions up to a common translation. Remove residual solver drift while
    // preserving the system COM, except for actual floor intrusion.
    bool stabilize(Bodies &next) const noexcept {
        Point shift{};
        double total = 0;
        double lift = 0;
        for (std::size_t i = 0; i < next.size(); ++i) {
            auto &pose = next[i].pose;
            const double mass = 1 / next[i].inverseMass;
            total += mass;
            if (i) {
                const auto &h = fit.launch.hinges[i - 1];
                const auto &parent = next[h.parent].pose;
                const auto a = rotateVector(parent.orientation, h.a1),
                           b = rotateVector(pose.orientation, h.a2);
                for (int k = 0; k < 3; ++k) {
                    const double target = parent.center[k] + a[k] - b[k];
                    shift[k] += mass * (pose.center[k] - target);
                    pose.center[k] = target;
                }
            }
        }
        if (!std::isfinite(total) || total <= 0)
            return false;
        for (double &v : shift)
            v /= total;
        Point down{-plane.normal[0], -plane.normal[1], -plane.normal[2]};
        for (std::size_t i = 0; i < next.size(); ++i) {
            auto part = fit.launch.parts[i];
            for (int k = 0; k < 3; ++k)
                next[i].pose.center[k] += shift[k];
            part.body = next[i].pose;
            Point support{};
            // Use a single vertical correction on a height field. Sliding
            // along a face normal could cross a triangle or tile boundary.
            if (terrain) {
                GroundPlane face{};
                double gap{};
                if (!terrainSupportDistinct(*terrain, next[i], part, fit.volumes[i], (*hulls)[i], face,
                                            support, gap))
                    return false;
                lift = std::max(lift, -gap);
                continue;
            }
            if (!supportPoint(part, fit.volumes[i], down, support))
                return false;
            double gap = -plane.height;
            for (int k = 0; k < 3; ++k)
                gap += plane.normal[k] * support[k];
            if (!std::isfinite(gap))
                return false;
            if (gap < 0)
                lift = std::max(lift, -gap);
        }
        for (auto &body : next)
            for (int k = 0; k < 3; ++k) {
                body.pose.center[k] += lift * plane.normal[k];
                if (!std::isfinite(body.pose.center[k]))
                    return false;
            }
        return true;
    }
};

bool solveStep(Bodies &next, const Hinges &hinges, const Point &gravity, GroundContacts *ground) noexcept {
    const auto step = ground ? SolverStep::Contact : SolverStep::Tick;
    for (auto &body : next) {
        if (!(body.inverseMass > 0) || !std::isfinite(body.inverseMass) || !accelerate(body, gravity, step))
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
        if (!prepareAnchors(a, b, h, rows[i], step) || !prepareAngles(a, b, h, rows[i], step))
            return false;
    }
    if (ground && !ground->prepare(next))
        return false;
    // Alternate sweep direction to propagate impulses from root to limbs and back.
    for (int pass = 0; pass < (ground ? 8 : 12); ++pass) {
        for (std::size_t k = 0; k < hinges.size(); ++k) {
            const auto i = pass % 2 ? hinges.size() - 1 - k : k;
            auto &a = next[hinges[i].parent], &b = next[i + 1];
            solveAnchors(a, b, rows[i]);
            solveAngles(a, b, rows[i], pass == 0, step);
        }
        if (ground)
            ground->solve(next);
    }
    for (auto &body : next)
        if (!advancePose(body, step))
            return false;
    return true;
}

bool advanceTick(Bodies &bodies, const Hinges &hinges, const Point &gravity,
                 GroundContacts *ground) noexcept {
    Bodies next = bodies;
    for (int sub = 0; sub < (ground ? contactSubsteps : 1); ++sub)
        if (!solveStep(next, hinges, gravity, ground))
            return false;
    if (ground && !ground->stabilize(next))
        return false;
    bodies = next;
    return true;
}
} // namespace

bool articulatedStep(Bodies &bodies, const Hinges &hinges, const Point &gravity) noexcept {
    return advanceTick(bodies, hinges, gravity, nullptr);
}

bool planeStep(Bodies &bodies, const FittedLaunch &fit, const GroundPlane &plane,
               const Point &gravity) noexcept {
    GroundContacts ground{fit, plane};
    return advanceTick(bodies, fit.launch.hinges, gravity, &ground);
}
bool terrain_detail::stepPrepared(Bodies &bodies, const FittedLaunch &fit, const TerrainHulls &hulls,
                                  TerrainView terrain, const Point &gravity) noexcept {
    GroundContacts ground{fit, GroundPlane{}, &terrain, &hulls};
    return advanceTick(bodies, fit.launch.hinges, gravity, &ground);
}
bool terrainStep(Bodies &bodies, const FittedLaunch &fit, TerrainView terrain,
                 const Point &gravity) noexcept {
    terrain_detail::TerrainHulls hulls{};
    if (!terrain_detail::prepareTerrainHulls(fit, hulls))
        return false;
    return terrain_detail::stepPrepared(bodies, fit, hulls, terrain, gravity);
}
} // namespace wild::physics
