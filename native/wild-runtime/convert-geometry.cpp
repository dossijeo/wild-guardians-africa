#include "world-geometry-pack.h"
#include <filesystem>
#include <fstream>
#include <iostream>

int main(int argc, char **argv) {
    if (argc != 3 && argc != 4) return 2;
    try {
        std::ifstream input(std::filesystem::u8path(argv[1]), std::ios::binary | std::ios::ate);
        auto length = input.tellg();
        if (length < 24 || length > 256*1024*1024) throw std::runtime_error("Invalid WGL size");
        std::vector<uint8_t> bytes(static_cast<size_t>(length));
        input.seekg(0);
        if (!input.read(reinterpret_cast<char *>(bytes.data()), length)) throw std::runtime_error("WGL read");
        auto field = [&](size_t offset) {
            uint32_t v;
            std::memcpy(&v, bytes.data()+offset, 4);
            return v;
        };
        auto count = field(8);
        if (std::memcmp(bytes.data(),"WGL1",4) || field(4) != 1 || field(16) != bytes.size() ||
            !count || count > 2000 || 24 + count*96 > bytes.size())
            throw std::runtime_error("Invalid WGL header");
        std::ofstream out;
        out.exceptions(std::ios::failbit | std::ios::badbit);
        out.open(std::filesystem::u8path(argv[2]), std::ios::binary);
        // Build-only offsets let a packager copy complete records in mesh order
        // without knowing the record layout or rebuilding the hierarchy.
        std::ofstream offsets;
        if (argc == 4) {
            offsets.exceptions(std::ios::failbit | std::ios::badbit);
            offsets.open(std::filesystem::u8path(argv[3]));
            offsets << "0\n";
        }
        const float weights[] = {.12f, .12f, .12f, .3f, .3f};
        size_t clusters = 0, pages = 0;
        for (uint32_t i = 0; i < count; ++i) {
            auto at = 24 + 96*i;
            auto vc = field(at+52), ic = field(at+56), vo = field(at+60), io = field(at+64);
            if (vo + 32ull*vc > bytes.size() || io + 4ull*ic > bytes.size())
                throw std::runtime_error("Invalid WGL mesh");
            const auto *v = bytes.data()+vo, *ix = bytes.data()+io;
            // Coincident vertices in the two topologies can separate during
            // growth. Never collapse them or simplify across organ boundaries.
            const auto *name = reinterpret_cast<const char *>(bytes.data()+at);
            const auto *end = static_cast<const char *>(std::memchr(name, 0, 48));
            const bool bridge = end && end-name > 8 && !std::memcmp(name,"crop:",5) &&
                                end[-3]==':' && end[-2]=='b' && end[-1]>='1' && end[-1]<='4';
            std::vector<uint8_t> locks;
            if (bridge) locks.assign(vc, 1);
            auto h = wild::geometry::build({v, vc, 32, ix, ic, bridge ? nullptr : weights, bridge ? 0u : 5u,
                                            bridge ? 0u : 24u, bridge ? locks.data() : nullptr});
            world_pack::write(out, h, vc, ic, world_pack::sourceId(v,vc,ix,ic));
            if (argc == 4) offsets << out.tellp() << '\n';
            clusters += h.meshlets.size();
            pages += h.pages.size();
        }
        out.close();
        if (argc == 4) offsets.close();
        std::cout << argv[2] << " meshes=" << count << " clusters=" << clusters << " pages=" << pages << '\n';
    } catch (const std::exception &error) {
        std::cerr << argv[1] << ": " << error.what() << '\n';
        return 1;
    }
}
