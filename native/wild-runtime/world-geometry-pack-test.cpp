#include "world-geometry-pack.h"
#include <sstream>
#include <limits>
#include <string>

int main() {
    float vertices[3][8] = {{0,0,0}, {1,0,0}, {0,0,1}};
    uint32_t indices[]{0,1,2};
    const auto h = wild::geometry::build({vertices,3,32,indices,3});
    std::ostringstream stream;
    world_pack::write(stream,h,3,3,42);
    const auto text = stream.str();
    const std::vector<uint8_t> good(text.begin(), text.end());
    auto valid = [](const std::vector<uint8_t> &data) {
        try {
            world_pack::Reader reader(data);
            std::vector<wild::geometry::Meshlet> records;
            std::vector<uint8_t> elements;
            auto range = reader.append(3,3,42,records,elements);
            return reader.done() && range.first == 0 && range.count == 1 && elements.size() == 8;
        } catch (const std::runtime_error &) { return false; }
    };
    if (!valid(good)) return 1;
    std::vector<uint8_t> streamBytes;
    uint32_t narrow[]{65535,0,1234}, wide[]{65536,1,1234};
    world_pack::appendIndices(streamBytes,reinterpret_cast<const uint8_t *>(narrow),3,65536);
    world_pack::appendIndices(streamBytes,reinterpret_cast<const uint8_t *>(wide),3,65537);
    const uint16_t expected[]{65535,0,1234,0};
    if (streamBytes.size() != 20 || std::memcmp(streamBytes.data(),expected,8) ||
        std::memcmp(streamBytes.data()+8,wide,12)) return 4;
    try {
        world_pack::appendIndices(streamBytes,reinterpret_cast<const uint8_t *>(wide),3,65536);
        return 5;
    } catch (const std::runtime_error &) {}
    for (size_t i = 0; i < good.size(); ++i)
        if (valid({good.begin(), good.begin()+i})) return 2;
    for (size_t p : {size_t(0), size_t(12), size_t(20), good.size()-4, good.size()-16}) {
        auto bad = good;
        std::memset(bad.data()+p, 0xff, 4);
        if (valid(bad)) return 3;
    }
}
