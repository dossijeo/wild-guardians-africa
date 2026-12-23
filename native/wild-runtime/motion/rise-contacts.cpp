#include "rise-contacts.h"
#include <cmath>

namespace wild::motion {
bool separateRise(Transform &hip, const Matrix &parent, const physics::ContactBox &bounds,
                  double predictedLift, const RiseContacts &contacts, physics::ShiftXZ &memory,
                  physics::ContactResult &out) noexcept {
    if (!std::isfinite(predictedLift))
        return false;
    for (double v : hip.v)
        if (!std::isfinite(v))
            return false;
    for (double v : parent.v)
        if (!std::isfinite(v))
            return false;
    for (double v : contacts.reference)
        if (!std::isfinite(v))
            return false;
    if (!std::isfinite(memory.x) || !std::isfinite(memory.z))
        return false;
    physics::ContactBox moved = bounds;
    moved.min[1] += predictedLift;
    moved.max[1] += predictedLift;
    for (int i = 0; i < 3; ++i)
        if (!std::isfinite(moved.min[i]) || !std::isfinite(moved.max[i]) || moved.min[i] > moved.max[i])
            return false;
    physics::ShiftXZ nextMemory = memory;
    physics::ContactResult nextResult{};
    if (!physics::resolveOffset(moved, contacts.reference, contacts.solids, contacts.peers, nextMemory,
                                nextResult))
        return false;
    if (!std::isfinite(nextResult.shift.x) || !std::isfinite(nextResult.shift.z))
        return false;
    Transform nextHip = hip;
    if (!shiftRise(nextHip, parent, {nextResult.shift.x, 0, nextResult.shift.z}))
        return false;
    hip = nextHip;
    memory = nextMemory;
    out = nextResult;
    return true;
}
} // namespace wild::motion
