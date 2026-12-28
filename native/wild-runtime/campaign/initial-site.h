#pragma once
#include <atomic>
#include <string>
#include <string_view>

namespace wild::campaign {
// Only the authored building shapes and culture come from the reference site.
// The caller owns an unopened slot and must run this before starting a session.
std::string resolveSite(std::string_view fresh, std::string_view reference,
                        const std::atomic<bool> *cancelled=nullptr);
}
