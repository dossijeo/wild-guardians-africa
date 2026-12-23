#pragma once
#include "rigid-body.h"
namespace wild::physics {
struct ConstraintRow {
    Point axis{}, armA{}, armB{}, responseA{}, responseB{};
    double inverse = 0, target = 0;
};
struct HingeRows {
    std::array<ConstraintRow, 3> anchors{}, angles{};
    double speedLow = 0, speedHigh = 0;
};
bool prepareAnchors(const RigidBody &, const RigidBody &, const HingeSetup &, HingeRows &,
                    SolverStep step = SolverStep::Tick) noexcept;
bool prepareAngles(const RigidBody &, const RigidBody &, const HingeSetup &, HingeRows &,
                   SolverStep step = SolverStep::Tick) noexcept;
void solveAnchors(RigidBody &, RigidBody &, const HingeRows &) noexcept;
void solveAngles(RigidBody &, RigidBody &, const HingeRows &, bool damp,
                 SolverStep step = SolverStep::Tick) noexcept;
using Bodies = std::array<RigidBody, 14>;
bool articulatedStep(Bodies &, const Hinges &, const Point &gravity) noexcept;
} // namespace wild::physics
