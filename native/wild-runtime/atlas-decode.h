#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>

// The exact RGBA byte stream is also read by CPU UI tests. Ownership stays
// with the caller so the web renderer can discard it as soon as it uploads.
bool decodeAtlas(std::vector<uint8_t>& pixels, size_t count, const uint8_t* src, size_t bytes);
