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
            return reader.done() && range.first == 0 && range.count == 1 && elements.size() == 12;
        } catch (const std::runtime_error &) { return false; }
    };
    if (!valid(good)) return 1;
    for (size_t i = 0; i < good.size(); ++i)
        if (valid({good.begin(), good.begin()+i})) return 2;
    for (size_t p : {size_t(0), size_t(12), size_t(20), good.size()-4, good.size()-16}) {
        auto bad = good;
        std::memset(bad.data()+p, 0xff, 4);
        if (valid(bad)) return 3;
    }
}
