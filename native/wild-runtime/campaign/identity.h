#pragma once
#include <array>
#include <random>
#include <string>

namespace wild::campaign {
inline std::string newIdentity() {
    std::random_device random;
    std::uniform_int_distribution<unsigned> octet(0, 255);
    std::array<unsigned, 16> bytes{};
    for (auto &value : bytes) value = octet(random);
    bytes[6] = 0x40 | (bytes[6] & 15);
    bytes[8] = 0x80 | (bytes[8] & 63);
    constexpr char digits[] = "0123456789ABCDEF";
    std::string id;
    id.reserve(36);
    for (size_t i = 0; i < bytes.size(); ++i) {
        if (i == 4 || i == 6 || i == 8 || i == 10) id += '-';
        id += digits[bytes[i] >> 4];
        id += digits[bytes[i] & 15];
    }
    return id;
}
} // namespace wild::campaign
