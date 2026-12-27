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
    if (!valid(good) || good[3] != '2' || good.back() || good[good.size()-2]) return 1;
    // A previous release stored the same payload as three uint32_t values.
    auto old = good;
    old[3] = '1';
    old.resize(good.size()+4);
    std::memcpy(old.data()+good.size()-8, h.indices.data(), 12);
    if (!valid(old)) return 6;
    for (auto *range : {static_cast<const std::vector<uint8_t> *>(&old), &good}) {
        auto data = *range;
        const auto *v = reinterpret_cast<const uint8_t *>(vertices);
        const auto *e = reinterpret_cast<const uint8_t *>(indices);
        const auto id = world_pack::sourceId(v, 3, e, 3);
        std::memcpy(data.data()+12, &id, 4);
        world_pack::MemoryRange buffer(data.data(), data.size());
        std::istream input(&buffer);
        world_pack::Reader reader(input, buffer);
        auto upload = reader.initial(v, 3, e, 3).payload;
        check(reader.done() && upload.records.size() == 1 && upload.indexSize() == 8);
        check(bool(upload.borrowed) == (range == &good));
        check(!std::memcmp(upload.indexData(), good.data()+good.size()-8, 8));
        std::memset(data.data()+good.size()-8, 0xff, 2);
        try {
            world_pack::Reader invalid(input, buffer);
            invalid.initial(v, 3, e, 3);
            return 10;
        } catch (const std::runtime_error &) {}
    }
    auto record = [&](uint32_t count, uint32_t maximum) {
        auto data = h;
        data.indices = {maximum, 1, 0};
        std::ostringstream stream;
        world_pack::write(stream, data, count, 3, 42);
        return stream.str();
    };
    try {
        record(65536, 65536);
        return 7;
    } catch (const std::invalid_argument &) {}
    const auto compact = record(65536, 65535), full = record(65537, 65536);
    std::istringstream input(compact + full);
    world_pack::Reader reader(input, compact.size() + full.size());
    auto small = reader.directory(65536, 3, 42);
    auto large = reader.directory(65537, 3, 42);
    if (!reader.done() || compact.size() + 4 != full.size() ||
        small.indexBytes != 2 || large.indexBytes != 4) return 8;
    const uint16_t compactData[]{65535,1,0,0};
    const uint32_t fullData[]{65536,1,0};
    if (std::memcmp(large.load(1,input).indices.data(), fullData, 12) ||
        std::memcmp(small.load(1,input).indices.data(), compactData, 8)) return 9;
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
