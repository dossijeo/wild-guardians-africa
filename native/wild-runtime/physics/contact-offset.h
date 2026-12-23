#pragma once
#include <array>
#include <cstddef>
namespace wild::physics {
struct ContactBox {
    std::array<double, 3> min{}, max{};
    bool active = true;
};
struct ContactList {
    const ContactBox *data = nullptr;
    std::size_t count = 0;
};
struct ShiftXZ {
    double x = 0, z = 0;
};
struct ContactResult {
    ShiftXZ shift{};
    std::size_t unresolved = 0;
};
bool clearOffset(const ContactBox &padded, ContactList peers, ContactList solids, ShiftXZ &out) noexcept;
bool resolveOffset(const ContactBox &bounds, const std::array<double, 3> &reference, ContactList solids,
                   const ContactList *peers, ShiftXZ &peerOffset, ContactResult &out) noexcept;
} // namespace wild::physics
