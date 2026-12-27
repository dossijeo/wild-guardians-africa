#include "atlas-decode.h"
#include <meshoptimizer.h>

bool decodeAtlas(std::vector<uint8_t>& pixels, size_t count, const uint8_t* src, size_t bytes) {
    if (!src || !count || count > 8192u * 8192u || !bytes ||
        bytes > meshopt_encodeVertexBufferBound(count, 4))
        return false;
    pixels.resize(count * 4);
    if (meshopt_decodeVertexBuffer(pixels.data(), count, 4, src, bytes) != 0) {
        pixels.clear();
        return false;
    }
    return true;
}
