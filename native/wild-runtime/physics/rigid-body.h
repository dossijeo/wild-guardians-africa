#pragma once
#include "body-mass.h"
#include "fixed-step.h"
namespace wild::physics {
// Pose locates the segment origin. Linear velocity follows its center of mass.
// Velocity vectors are world-space, inverse inertia is local and row-major.
struct RigidBody {
    BodyState pose{};
    Point localCenter{}, linear{}, angular{};
    std::array<double, 9> inverseInertia{};
    double inverseMass = 0, angularDamping = 0;
};
Point rotateVector(const Quaternion &, const Point &) noexcept;
Point worldCenter(const RigidBody &) noexcept;
Point worldInverseInertia(const RigidBody &, const Point &) noexcept;
bool startBody(const PartSetup &, const BodyMass &, const Point &velocity, const Point &torqueImpulse,
               RigidBody &) noexcept;
// A contact tick is subdivided to refresh the support and angular Jacobians
// during fast changes of orientation. Both modes use the same simulation clock.
enum class SolverStep { Tick, Contact };
inline constexpr int contactSubsteps = 4;
constexpr double interval(SolverStep step) noexcept {
    return step == SolverStep::Contact ? FixedStep::seconds / contactSubsteps : FixedStep::seconds;
}
// Split a fixed tick so constraints act on velocities before integration.
bool accelerate(RigidBody &, const Point &gravity, SolverStep step = SolverStep::Tick) noexcept;
bool advancePose(RigidBody &, SolverStep step = SolverStep::Tick) noexcept;
bool freeStep(RigidBody &, const Point &gravity) noexcept;
} // namespace wild::physics
