#include "layout.h"
#include <iostream>
#include <stdexcept>

namespace fs = std::filesystem;
using namespace wild::resource;

static void require(bool value) {
    if (!value) throw std::runtime_error("Invalid mounted range");
}

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    const auto path = fs::absolute(argv[1]);
    if (fs::exists(path)) return 3;
    try {
        // Embedded archive at byte 9. Two aligned members followed by bytes
        // belonging to another asset in the same simulated delivery file.
        std::string bytes(9 + 196 + 3, 'X');
        auto number = [&](size_t p, uint64_t value, size_t count) {
            for (size_t i = 0; i < count; ++i) bytes[9 + p + i] = char(value >> (8 * i));
        };
        number(0, 0x31535257, 4);
        number(4, 2, 4);
        number(8, 78, 4);
        number(12, 0, 4);
        number(16, 196, 8);
        for (size_t i = 0; i < 2; ++i) {
            const size_t p = 24 + i * 27;
            number(p, 128 + i * 64, 8);
            number(p + 8, 4, 8);
            number(p + 16, 10, 1);
            bytes.replace(9 + p + 17, 10, i ? "biome0.wvg" : "biome0.wgl");
        }
        bytes.replace(9 + 128, 4, "WGL1");
        bytes.replace(9 + 192, 4, "WVG2");
        std::ofstream(path, std::ios::binary).write(bytes.data(), bytes.size());
        auto m = std::make_shared<Mount>();
        require(!m->add("../outside", path, {0, 2}));
        require(!m->add("invalid", path, {9, 200}));
        require(m->add("world/biome0.wrs", path, {9, 196}));
        require(!m->add("world/biome0.wrs", path, {0, 4}));
        require(m->add("wild-ui.wgu", path, {205, 3}));
        require(m->add("gameplay-music/a.wrs", path, {9, 196}));
        publish(std::move(m));
        fs::path root(Mount::root);
        require(motionDirectory(root / "motion-packs"));
        require(!motionDirectory(root / "other"));
        auto score = locate(root / "gameplay-music/a.wrs");
        score.key = "biome0.wgl";
        auto stem = score.stream();
        require(stem && stem.region().start - score.outer.start == 128 && stem.region().length == 4);
        auto model = locate(root / "world/biome0.wgl").stream();
        auto geometry = locate(root / "world/geometry/biome0.wvg");
        auto in = geometry.stream(true);
        require(model.get() == 'W' && model.region().start == 137 && in.tellg() == 4);
        auto ui = locate(root / "wild-ui.wgu").stream();
        require(ui.seekg(2).get() == 'X' && ui.get() == EOF);
        require(!available(root / "missing"));
        publish({});
        require(!motionDirectory(root / "motion-packs"));
        require(!available(root / "world/biome0.wgl"));
        Input deferred(geometry.path, in.region());
        char tag[4];
        require(deferred.read(tag, 4) && std::string(tag, 4) == "WVG2" && deferred.get() == EOF);
        Region whole{9, 196};
        require(!Input(path, "missing.wgl", false, &whole));
        require(!Input(path, "missing.wgl", true, &whole));
        Region shortHeader{9, 4};
        require(!Input(path, "biome0.wgl", false, &shortHeader));
        Region truncated{9, 195};
        require(!Input(path, "biome0.wvg", false, &truncated));
    } catch (const std::exception &error) {
        std::cerr << error.what() << '\n';
        fs::remove(path);
        return 1;
    }
    fs::remove(path);
    std::cout << "Mounted WRS bounds and deferred pages OK\n";
}
