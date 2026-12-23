#pragma once
#include "rise-ground.h"
#include "../physics/contact-offset.h"
namespace wild::motion {
struct RiseContacts {
    std::array<double, 3> reference{};
    physics::ContactList solids{};
    const physics::ContactList *peers = nullptr;
    const animation::SupportAsset *skin = nullptr;
};
bool riseEnvelope(const animation::SupportAsset &recovery, const animation::SupportAsset *skin,
                  const JointMatrix *palette, std::size_t count, const std::array<double, 3> &origin,
                  physics::ContactBox &out) noexcept;
bool separateRise(Transform &hip, const Matrix &parent, const physics::ContactBox &bounds,
                  double predictedLift, const RiseContacts &contacts, physics::ShiftXZ &memory,
                  physics::ContactResult &out) noexcept;
} // namespace wild::motion
