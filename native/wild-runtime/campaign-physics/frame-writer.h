#pragma once
#include "frame-reader.h"
#include <stdexcept>
#include <string_view>

namespace wild::campaign {
// Same WGP1 layout as frames.mjs. The caller has already encoded the pose
// and exit records in wire order. Storage survives until the next write.
class FrameWriter {
    std::string bytes_;

    void length(std::size_t n) {
        for (unsigned i = 0; i < 4; ++i)
            bytes_.push_back(static_cast<char>((n >> (8 * i)) & 255));
    }

  public:
    std::string_view write(std::string_view json, const std::vector<std::uint8_t> &binary = {}) {
        if (json.empty() || json.size() > FrameReader::maxJson || binary.size() > FrameReader::maxBinary ||
            json.find('\n') != std::string_view::npos)
            throw std::invalid_argument("Invalid campaign frame");
        bytes_.reserve(12 + json.size() + binary.size());
        bytes_.assign("WGP1", 4);
        length(json.size());
        length(binary.size());
        bytes_.append(json.data(), json.size());
        if (!binary.empty())
            bytes_.append(reinterpret_cast<const char *>(binary.data()), binary.size());
        return bytes_;
    }
};
} // namespace wild::campaign
