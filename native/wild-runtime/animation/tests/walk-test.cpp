#include "../walk.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::animation;
    using wild::motion::Matrix;
    int failures = 0;
    auto check = [&](bool ok, const char *message) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", message);
            ++failures;
        }
    };
    // Parent is a yaw rotation plus translation; both feet are children.
    Matrix parent;
    const double a = .6, c = std::cos(a), s = std::sin(a);
    parent.v = {c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 2, 1, -3, 1};
    Rig rig(
        {Node{-1, false, parent}, Node{0, true, Matrix{}}, Node{0, true, Matrix{}}, Node{0, true, Matrix{}}},
        {Joint{1, Matrix{}}, Joint{2, Matrix{}}, Joint{3, Matrix{}}});
    Matrix local[4] = {parent, Matrix{}, Matrix{}, Matrix{}};
    const auto spineBefore = local[1].v;
    check(balanceLion(rig, 1, local, 4), "lion correction");
    check(local[1].v != spineBefore, "lion spine moves");
    check(local[0].v == parent.v && local[2].v == Matrix{}.v && local[3].v == Matrix{}.v,
          "lion changes only spine");
    check(std::abs(local[1].v[12]) < 1e-10 && std::abs(local[1].v[13]) < 1e-10, "lion preserves translation");
    check(!balanceLion(rig, 4, local, 4), "invalid spine");
    check(!balanceLion(rig, 1, local, 3), "invalid lion count");
    check(!balanceLion(rig, 1, nullptr, 4), "null lion matrices");
    Matrix world[4] = {parent, parent, parent, parent};
    world[2].v[13] = 1.0;
    world[3].v[13] = 1.4;
    Matrix feetLocal[4] = {parent, Matrix{}, Matrix{}, Matrix{}};
    std::array<Hoof, 2> feet{{Hoof{2, {0, 0, 0}, {1, 0, 0}}, Hoof{3, {0, 0, 0}, {1, 0, 0}}}};
    const auto lowBefore = feetLocal[2].v, highBefore = feetLocal[3].v;
    check(plantHooves(rig, feet, world, feetLocal, 4), "hoof correction");
    check(feetLocal[2].v != lowBefore, "low foot turns toward ground");
    check(feetLocal[3].v == highBefore, "raised foot retains animation");
    check(feetLocal[0].v == parent.v && feetLocal[1].v == Matrix{}.v, "hoof changes only feet");
    auto bad = feet;
    bad[0].node = 9;
    check(!plantHooves(rig, bad, world, feetLocal, 4), "invalid hoof node");
    check(!plantHooves(rig, feet, world, feetLocal, 3), "invalid hoof count");
    check(!plantHooves(rig, feet, nullptr, feetLocal, 4), "null world");
    check(!plantHooves(rig, feet, world, nullptr, 4), "null local");
    bad = feet;
    bad[0].anchor[0] = std::numeric_limits<double>::quiet_NaN();
    check(!plantHooves(rig, bad, world, feetLocal, 4), "invalid anchor");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
