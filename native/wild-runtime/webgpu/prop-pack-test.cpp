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
int main(int argc, char **argv) {
    try {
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
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
