#include "plane-contact.h"
#include <algorithm>
#include <cmath>

namespace wild::physics {
namespace {
double dot(const Point &a, const Point &b) noexcept { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
double speed(const RigidBody &b, const ConstraintRow &row) noexcept {
    return dot(b.linear, row.axis) + dot(b.angular, row.armA);
}
void impulse(RigidBody &b, const ConstraintRow &row, double amount) noexcept {
    for (int k = 0; k < 3; k++) {
        b.linear[k] += row.axis[k] * amount * b.inverseMass;
        b.angular[k] += row.responseA[k] * amount;
    }
}
} // namespace
void solveContact(RigidBody &body, PlaneContact &contact) noexcept {
    const double vn = speed(body, contact.normal);
    // The pre-step target stays fixed across sweeps. Removing it once the body
    // starts to separate would undo the bounce and penetration correction.
    const double target = contact.normal.target;
    const double old = contact.normalImpulse;
    contact.normalImpulse = std::max(0.0, old + (target - vn) * contact.normal.inverse);
    impulse(body, contact.normal, contact.normalImpulse - old);

    const double old1 = contact.friction1, old2 = contact.friction2;
    double f1 = old1 - speed(body, contact.t1) * contact.t1.inverse;
    double f2 = old2 - speed(body, contact.t2) * contact.t2.inverse;
    const double limit = std::max(0.0, contact.mu * contact.normalImpulse), magnitude = std::hypot(f1, f2);
    if (magnitude > limit && magnitude > 0) {
        const double scale = limit / magnitude;
        f1 *= scale;
        f2 *= scale;
    }
    contact.friction1 = f1;
    contact.friction2 = f2;
    impulse(body, contact.t1, f1 - old1);
    impulse(body, contact.t2, f2 - old2);
}
} // namespace wild::physics
