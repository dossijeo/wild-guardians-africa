#include "water-bed.h"
#include <array>
#include <iostream>
#include <stdexcept>
struct Chunk {
    int cx, cz;
    std::vector<float> heights;
    std::vector<float> water;
};
struct Bed {
    unsigned width = 0, height = 0;
    float low = 0, span = 0;
    std::vector<uint8_t> pixels;
};
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
int main() {
    try {
        auto sample = [](float x, float z, float &h, float &s) {
            h = x * .01f + z * .02f;
            s = 2;
        };
        std::vector<Chunk> cs;
        for (int z = -1; z <= 1; z++)
            for (int x = -1; x <= 1; x++)
                cs.push_back({x, z, std::vector<float>(2401, 2), {1}});
        Bed b;
        check(wild::prepareBed(b, cs, -1, -1, 3, 3, sample), "square");
        check(b.width == 289 && b.height == 289 && b.low == 0 && b.span == 4, "size and range");
        for (unsigned j = 0; j < b.height; j++)
            for (unsigned i = 0; i < b.width; i++) {
                float x = std::min(-72.f + i * .5f, std::nextafter(72.f, -72.f));
                float z = std::min(-72.f + j * .5f, std::nextafter(72.f, -72.f));
                long v = std::lround(65535.f * std::clamp((x * .01f + z * .02f) / 4, 0.f, 1.f));
                size_t p = (size_t(j) * b.width + i) * 4;
                check(b.pixels[p] == uint8_t(v >> 8) && b.pixels[p + 1] == uint8_t(v) &&
                          b.pixels[p + 2] == 128 && b.pixels[p + 3] == 255,
                      "reference encoding");
            }
        std::vector<Chunk> rect{{-2, 3, std::vector<float>(2401, -1), {1}},
                                {0, 3, std::vector<float>(2401, 5), {}}};
        Bed r;
        check(wild::prepareBed(r, rect, -2, 3, 3, 2, sample), "rectangle");
        check(r.width == 289 && r.height == 193 && r.low == -1 && r.span == 6, "rectangle range");
        check(r.pixels[(size_t(150) * r.width + 150) * 4 + 3] == 0, "hole");
        auto original = r.pixels;
        rect.push_back(rect[0]);
        check(!wild::prepareBed(r, rect, -2, 3, 3, 2, sample) && r.pixels == original,
              "duplicate transaction");
        rect.pop_back();
        rect[0].heights.clear();
        check(!wild::prepareBed(r, rect, -2, 3, 3, 2, sample), "bad heights");
        check(!wild::prepareBed(r, cs, -1, -1, 3, 3, [](float, float, float &, float &) { throw 1; }),
              "sample failure");
        std::cout << "PASS square encoding rectangular holes and invalid inputs\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
