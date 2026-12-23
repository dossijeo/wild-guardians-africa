#pragma once
#include "hinge.h"
namespace wild::physics {
struct GroundPlane {
    Point normal{0, 1, 0};
    double height = 0, skin = .05, friction = .825, restitution = .02;
};
struct PlaneContact {
    ConstraintRow normal{}, t1{}, t2{};
    double gap = 0, normalImpulse = 0, friction1 = 0, friction2 = 0, mu = 0;
};
bool prepareContactAt(const RigidBody &, const Point &, const GroundPlane &, PlaneContact &,
                      SolverStep step = SolverStep::Tick) noexcept;
bool prepareContact(const RigidBody &, const PartSetup &, const CollisionVolume &, const GroundPlane &,
                    PlaneContact &, SolverStep step = SolverStep::Tick) noexcept;
void solveContact(RigidBody &, PlaneContact &) noexcept;
bool planeStep(Bodies &, const FittedLaunch &, const GroundPlane &, const Point &gravity) noexcept;
} // namespace wild::physics
