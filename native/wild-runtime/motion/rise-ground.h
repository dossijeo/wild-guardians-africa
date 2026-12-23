#pragma once
#include "../animation/recovery.h"
#include "../animation/support.h"
namespace wild::motion {
bool riseClearance(const animation::SupportAsset &, const JointMatrix *, std::size_t,
                   const std::array<double, 3> &, animation::Surface, void *, double &) noexcept;
bool orientRise(Transform &, const Matrix &, const Matrix &, const std::array<double, 3> &, double age,
                double clipDuration, animation::Surface, void *) noexcept;
bool shiftRise(Transform &, const Matrix &, const std::array<double, 3> &) noexcept;
bool liftRise(Transform &, const Matrix &, double dy) noexcept;
double riseTarget(double entryClearance, double age) noexcept;
} // namespace wild::motion
