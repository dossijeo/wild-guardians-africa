#pragma once
#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace wild::campaign {
class FrameReader {
    std::array<unsigned char, 12> header_{};
    std::size_t headerSize_ = 0, jsonSize_ = 0, binarySize_ = 0;
    std::string json_;
    std::vector<std::uint8_t> binary_;
    bool invalid_ = false, parsed_ = false;
    static std::uint32_t le(const unsigned char *p) noexcept {
        return std::uint32_t(p[0]) | (std::uint32_t(p[1]) << 8) | (std::uint32_t(p[2]) << 16) |
               (std::uint32_t(p[3]) << 24);
    }

  public:
    static constexpr std::size_t maxJson = 96u * 1024u * 1024u;
    static constexpr std::size_t maxBinary = 4u * 1024u * 1024u;

    bool append(const char *data, std::size_t size) {
        if (invalid_)
            return false;
        if (size && !data) {
            invalid_ = true;
            return false;
        }
        try {
            if (!parsed_) {
                const auto n = std::min(size, header_.size() - headerSize_);
                if (n) {
                    std::memcpy(header_.data() + headerSize_, data, n);
                    data += n;
                    size -= n;
                    headerSize_ += n;
                }
                if (headerSize_ < header_.size())
                    return true;
                if (std::memcmp(header_.data(), "WGP1", 4) != 0) {
                    invalid_ = true;
                    return false;
                }
                jsonSize_ = le(header_.data() + 4);
                binarySize_ = le(header_.data() + 8);
                if (!jsonSize_ || jsonSize_ > maxJson || binarySize_ > maxBinary) {
                    invalid_ = true;
                    return false;
                }
                parsed_ = true;
                if (size > jsonSize_ + binarySize_) {
                    invalid_ = true;
                    return false;
                }
                json_.reserve(jsonSize_);
                binary_.reserve(binarySize_);
            }
            const auto remaining = jsonSize_ - json_.size() + binarySize_ - binary_.size();
            if (size > remaining) {
                invalid_ = true;
                return false;
            }
            const auto n = std::min(size, jsonSize_ - json_.size());
            if (n) {
                if (std::memchr(data, '\n', n)) {
                    invalid_ = true;
                    return false;
                }
                json_.append(data, n);
                data += n;
                size -= n;
            }
            if (size) {
                const auto *p = reinterpret_cast<const std::uint8_t *>(data);
                binary_.insert(binary_.end(), p, p + size);
            }
            return true;
        } catch (...) {
            invalid_ = true;
            return false;
        }
    }
    bool ready() const noexcept {
        return !invalid_ && parsed_ && json_.size() == jsonSize_ && binary_.size() == binarySize_;
    }
    const std::string &json() const noexcept { return json_; }
    const std::vector<std::uint8_t> &binary() const noexcept { return binary_; }
    void swapJson(std::string &response) noexcept {
        response.swap(json_);
        invalid_ = true;
    }
    void reset() noexcept {
        headerSize_ = jsonSize_ = binarySize_ = 0;
        json_.clear();
        binary_.clear();
        invalid_ = parsed_ = false;
    }
};
} // namespace wild::campaign
