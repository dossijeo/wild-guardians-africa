#include "world-geometry-pack.h"
#include <sstream>
#include <limits>
#include <string>

#include "world-terrain-geometry.h"

int main() {
    const auto check = [](bool ok) { if (!ok) throw std::runtime_error("Invalid terrain packing"); };
    {
        constexpr size_t grid = wild::render::TerrainTopology::grid;
        std::vector<wild::GroundVertex> vertices(2 * grid);
        for (size_t i = 0; i < vertices.size(); ++i) {
            vertices[i].x = float(i / grid * 48 + i % 49);
            vertices[i].z = float(i % grid / 49);
        }
        wild::render::ResidentGround ground;
        check(ground.build(vertices) && ground.indices.size() % 2 == 0);
        bool seen[2]{};
        for (auto &m : ground.meshlets) {
            const unsigned sector = m.bounds.x >= 48;
            seen[sector] = true;
            check(m.firstIndex + m.indexCount <= ground.indices.size());
            for (unsigned i = 0; i < m.indexCount; ++i)
                check(ground.indices[m.firstIndex + i] / grid == sector);
        }
        check(seen[0] && seen[1]);
    }

    float vertices[3][8] = {{0,0,0}, {1,0,0}, {0,0,1}};
    uint32_t indices[]{0,1,2};
    const auto h = wild::geometry::build({vertices,3,32,indices,3});
    std::ostringstream stream;
    world_pack::write(stream,h,3,3,42);
    const auto text = stream.str();
    const std::vector<uint8_t> good(text.begin(), text.end());
    auto valid = [](const std::vector<uint8_t> &data) {
        try {
            world_pack::MemoryRange memory(data.data(), data.size());
            std::istream input(&memory);
            world_pack::Reader reader(input, data.size());
            const auto source = reader.directory(3,3,42);
            auto first = source.load(source.directory.roots, input);
            return reader.done() && first.records.size() == 1 && first.indices.size() == 8;
        } catch (const std::exception &) { return false; }
    };
    if (!valid(good)) return 1;
    auto convert = [&](const uint32_t *values, uint32_t count) {
        wild::geometry::PageSource source;
        source.vertices = count;
        auto &d = source.directory;
        d.pages = h.pages;
        d.records = h.meshlets;
        d.refinement = h.refinement;
        d.validate(3, world_pack::narrowIndices(count) ? 2 : 4);
        std::istringstream input(std::string(reinterpret_cast<const char *>(values),12));
        return source.load(1,input).indices;
    };
    uint32_t narrow[]{65535,0,1234}, wide[]{65536,1,1234};
    const auto a = convert(narrow,65536), b = convert(wide,65537);
    const uint16_t expected[]{65535,0,1234,0};
    if (a.size() != 8 || b.size() != 12 || std::memcmp(a.data(),expected,8) ||
        std::memcmp(b.data(),wide,12)) return 4;
    try {
        convert(wide,65536);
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
