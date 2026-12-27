#include "prop-pack.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
// Run against the actual staged byte stream, including the last partial page.
static void checkPages(const std::filesystem::path &root) {
    using namespace wild::webgpu;
    for (unsigned biome = 0; biome < 6; ++biome) {
        // Cover geometry shares a single atlas and is loaded before the static pages.
        {
            std::ifstream source(root / ("ground" + std::to_string(biome) + ".wgl"), std::ios::binary);
            std::vector<uint8_t> data((std::istreambuf_iterator<char>(source)), {});
            std::vector<PropMesh> meshes;
            std::vector<PropTexture> textures;
            std::vector<wild::geometry::Payload> geometry;
            const std::vector<std::string> names{"ground", "tuft", "verge"};
            auto load = [&] { return propPage(data.data(), data.size(), 0, meshes, textures, geometry, &names); };
            check(data.size() <= (5u << 20) && load() && meshes.size() == names.size() &&
                  geometry.size() == names.size() && textures.size() == 1, "cover page");
            check(!textures[0].bc7 && textures[0].width == 1024 && textures[0].height == 1024,
                  "ground atlas");
            for (const auto &mesh : meshes)
                check(mesh.reach > 0 && std::isfinite(mesh.reach) && !mesh.texture, "invalid cover mesh");
            const auto *prior = geometry.front().records.data();
            data.pop_back();
            check(!load() && geometry.front().records.data() == prior, "short cover page accepted");
        }
        std::ifstream input(root / ("props" + std::to_string(biome) + ".wgl"), std::ios::binary);
        unsigned first = 0, pages = 0;
        size_t borrowed = 0;
        while (first < 20) {
            uint32_t header[6];
            check(bool(input.read(reinterpret_cast<char *>(header), sizeof header)), "missing page");
            const auto bytes = header[4], offset = header[5];
            check(bytes <= (48u << 20) && offset > sizeof header && uint64_t(offset)+28 < bytes, "page size");
            std::vector<uint8_t> data(bytes);
            std::memcpy(data.data(), header, sizeof header);
            check(bool(input.read(reinterpret_cast<char *>(data.data()+sizeof header), bytes-sizeof header)),
                  "short page");
            std::vector<PropMesh> meshes;
            std::vector<PropTexture> textures;
            std::vector<wild::geometry::Payload> geometry;
            auto load = [&] { return propPage(data.data(), bytes, first, meshes, textures, geometry); };
            check(load() && !meshes.empty() && meshes.size() == geometry.size(), "invalid page");
            // Compare the transient path with the owned stream used to refine a file.
            world_pack::MemoryRange memory(data.data()+offset, bytes-offset);
            std::istream stream(&memory);
            world_pack::Reader reader(stream, bytes-offset);
            for (size_t i = 0; i < geometry.size(); ++i) {
                const auto &m = meshes[i];
                const auto &g = geometry[i];
                const auto id = world_pack::sourceId(static_cast<const uint8_t *>(m.vertices), m.vertexCount,
                                                     static_cast<const uint8_t *>(m.indices), m.indexCount);
                auto source = reader.directory(m.vertexCount, m.indexCount, id);
                auto owned = source.load(uint32_t(source.directory.pages.size()), stream);
                check(g.records.size() == owned.records.size() &&
                      !std::memcmp(g.records.data(), owned.records.data(), g.records.size()*sizeof(wild::geometry::Meshlet)),
                      "inconsistent meshlet cut");
                check(g.indexSize() && g.indexSize() == owned.indexSize() &&
                      !std::memcmp(g.indexData(), owned.indexData(), g.indexSize()), "inconsistent indices");
                if (source.indexBytes == (world_pack::narrowIndices(m.vertexCount) ? 2u : 4u)) {
                    check(g.indices.empty() && g.indexData() == memory.data()+source.firstByte,
                          "copied packed indices");
                    borrowed += g.indexSize();
                }
            }
            check(reader.done(), "unused record");
            auto original = geometry.front().records.data();
            // No source range may overlap the directory or the attached hierarchy.
            for (size_t field : {24u + 60u, 24u + 64u, 24u + header[2]*96u + 8u}) {
                uint32_t saved;
                std::memcpy(&saved, data.data()+field, 4);
                for (uint32_t invalid : {0u, offset - 1}) {
                    std::memcpy(data.data()+field, &invalid, 4);
                    check(!load() && geometry.front().records.data() == original, "invalid source span accepted");
                }
                std::memcpy(data.data()+field, &saved, 4);
            }
            data[offset + 12] ^= 1; // source ID
            check(!load() && geometry.front().records.data() == original, "stale geometry accepted");
            data[offset + 12] ^= 1;
            std::memset(data.data()+bytes-4, 0xff, 4);
            check(!load() && geometry.front().records.data() == original, "bad final index accepted");
            first += unsigned(meshes.size());
            ++pages;
        }
        check(input.peek() == std::char_traits<char>::eof(), "trailing page");
        std::cout << "biome " << biome << " pages " << pages << " meshes " << first << " borrowed bytes " << borrowed << '\n';
    }
}

int main(int argc, char **argv) {
    try {
        if (argc == 3 && std::string(argv[1]) == "--pages") {
            checkPages(std::filesystem::u8path(argv[2]));
            return 0;
        }
        check(argc == 2, "world path");
        for (int i = 0; i < 6; i++) {
            auto f = std::filesystem::u8path(argv[1]) / ("biome" + std::to_string(i) + ".wgl");
            std::ifstream in(f, std::ios::binary);
            check(bool(in), "file");
            std::vector<uint8_t> b((std::istreambuf_iterator<char>(in)), {});
            std::vector<wild::webgpu::PropMesh> m;
            std::vector<wild::webgpu::PropTexture> t;
            check(wild::webgpu::propPack(b.data(), b.size(), m, t), "valid pack");
            check(m.size() == 20 && !t.empty(), "output count");
            for (auto &v : m)
                check(v.vertexCount && v.indexCount && v.texture < t.size() &&
                          static_cast<const uint8_t *>(v.vertices) >= b.data() &&
                          static_cast<const uint8_t *>(v.vertices) < b.data() + b.size(),
                      "view");
            auto old = m[0].vertices;
            check(!wild::webgpu::propPack(b.data(), b.size() - 1, m, t) && m[0].vertices == old,
                  "truncation transaction");
            auto copy = b;
            copy[0] = 0;
            check(!wild::webgpu::propPack(copy.data(), copy.size(), m, t), "bad magic");
            copy = b;
            auto u = [&](size_t p) {
                return unsigned(copy[p]) | (unsigned(copy[p + 1]) << 8) | (unsigned(copy[p + 2]) << 16) |
                       (unsigned(copy[p + 3]) << 24);
            };
            // Corrupt a real packed atlas without changing the enclosing file size.
            // Neither failure may replace the previously published views.
            for (unsigned k = 0; k < u(12); ++k) {
                const auto at = 24 + 96 * u(8) + k * 16;
                if (u(at + 12) == u(at) * u(at + 4) * 4) continue;
                const auto offset = u(at + 8);
                copy[offset] ^= 1;
                check(!wild::webgpu::propPack(copy.data(), copy.size(), m, t) && m[0].vertices == old,
                      "invalid BC7M tag");
                copy[offset] ^= 1;
                copy[at + 12] ^= 1;
                check(!wild::webgpu::propPack(copy.data(), copy.size(), m, t) && m[0].vertices == old,
                      "invalid BC7M length");
                copy[at + 12] ^= 1;
                break;
            }
            auto vo = u(24 + 60);
            copy[vo] = 0;
            copy[vo + 1] = 0;
            copy[vo + 2] = 0xc0;
            copy[vo + 3] = 0x7f;
            check(!wild::webgpu::propPack(copy.data(), copy.size(), m, t), "nan vertex");
            copy = b;
            copy[24 + 96 + 5] = "0"[0];
            check(!wild::webgpu::propPack(copy.data(), copy.size(), m, t), "duplicate name");
            copy = b;
            auto io = u(24 + 64);
            copy[io] = copy[io + 1] = copy[io + 2] = copy[io + 3] = 255;
            check(!wild::webgpu::propPack(copy.data(), copy.size(), m, t), "invalid index");
            std::cout << "biome " << i << " PASS textures=" << t.size() << '\n';
        }
        const auto world = std::filesystem::u8path(argv[1]);
        for (int file = 0; file < 6; file++) {
            auto f = file < 5 ? world / ("village" + std::to_string(file) + ".wgl")
                              : world.parent_path() / "wild-labs.wgl";
            std::ifstream in(f, std::ios::binary);
            check(bool(in), "named file");
            std::vector<uint8_t> b((std::istreambuf_iterator<char>(in)), {});
            auto u = [&](size_t p) {
                return unsigned(b[p]) | (unsigned(b[p + 1]) << 8) | (unsigned(b[p + 2]) << 16) |
                       (unsigned(b[p + 3]) << 24);
            };
            unsigned count = u(8);
            check(count >= 2, "named count");
            auto name = [&](unsigned i) {
                const char *p = reinterpret_cast<const char *>(b.data() + 24 + size_t(i) * 96);
                return std::string(p);
            };
            std::vector<std::string> n{name(count - 1), name(0)};
            std::vector<wild::webgpu::PropMesh> m;
            std::vector<wild::webgpu::PropTexture> t;
            check(wild::webgpu::namedPack(b.data(), b.size(), n, m, t), "named selection");
            check(m.size() == 2 && m[0].vertices == b.data() + u(24 + size_t(count - 1) * 96 + 60) &&
                      m[1].vertices == b.data() + u(24 + 60),
                  "requested order");
            if (file == 5) {
                check(wild::webgpu::namedPack(b.data(), b.size(), {"crop:maiz:1", "wall:zarzas_intacto"}, m, t) &&
                          m.size() == 2 && !m[0].castsSun && m[1].castsSun, "static sun caster selection");
            }
            auto first = m[0].vertices;
            check(!wild::webgpu::namedPack(b.data(), b.size(), {n[0], n[0]}, m, t) && m[0].vertices == first,
                  "duplicate requested");
            check(!wild::webgpu::namedPack(b.data(), b.size(), {"missing"}, m, t), "missing name");
            check(!wild::webgpu::namedPack(b.data(), b.size(), {}, m, t), "empty request");
            for (const auto &tex : t)
                std::cout << f.filename().u8string() << " atlas " << tex.width << "x" << tex.height << '\n';
        }
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
