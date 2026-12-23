#include "rise-contacts.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::motion;
    using namespace wild::animation;
    using namespace wild::physics;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    SupportPoint a{{-1, 0, 0}, {0, 0, 0, 0}, {1, 0, 0, 0}}, b{{2, 1, 1}, {0, 0, 0, 0}, {1, 0, 0, 0}};
    SupportAsset recovery{"test", 1, {a}, {}};
    SupportAsset skin{"test", 1, {b}, {}};
    JointMatrix palette{};
    for (int i = 0; i < 4; i++)
        palette.v[i * 5] = 1;
    palette.v[12] = 2;
    const std::array<double, 3> origin{10, 3, -4};
    ContactBox bounds{};
    check(riseEnvelope(recovery, nullptr, &palette, 1, origin, bounds), "recovery envelope");
    check(near(bounds.min[0], 11) && near(bounds.max[0], 11) && near(bounds.min[1], 3),
          "transformed recovery point");
    check(riseEnvelope(recovery, &skin, &palette, 1, origin, bounds), "extra skin envelope");
    check(near(bounds.min[0], 11) && near(bounds.max[0], 14) && near(bounds.max[1], 4),
          "skin expands bounds");
    const auto saved = bounds;
    palette.v[0] = std::numeric_limits<float>::quiet_NaN();
    check(!riseEnvelope(recovery, &skin, &palette, 1, origin, bounds), "nonfinite envelope rejected");
    check(bounds.min == saved.min && bounds.max == saved.max, "failed envelope unchanged");
    palette.v[0] = 1;
    Matrix parent;
    Transform hip;
    ShiftXZ memory{};
    ContactResult out{};
    RiseContacts empty{};
    empty.reference = {0, 0, 0};
    ContactBox body{{-.5, 0, -.5}, {.5, 1, .5}, true};
    check(separateRise(hip, parent, body, 0, empty, memory, out), "empty separation");
    check(near(out.shift.x, 0) && near(out.shift.z, 0) && out.unresolved == 0, "empty no shift");
    ContactBox wall{{.2, -1, -1}, {1, 2, 1}, true};
    RiseContacts contacts{};
    contacts.reference = {-2, 0, 0};
    contacts.solids = {&wall, 1};
    check(separateRise(hip, parent, body, 0, contacts, memory, out), "wall separation");
    check(out.shift.x < 0 && near(out.shift.z, 0) && near(hip.v[0], out.shift.x), "shift applied to hip");
    Transform above;
    ContactBox lowWall{{.2, -1, -1}, {1, .5, 1}, true};
    contacts.solids = {&lowWall, 1};
    check(separateRise(above, parent, body, 10, contacts, memory, out), "predicted lift");
    check(near(out.shift.x, 0) && near(out.shift.z, 0), "lift clears lower obstacle");
    Matrix singular = parent;
    singular.v[0] = 0;
    contacts.solids = {&wall, 1};
    const auto beforeHip = hip.v;
    const auto beforeMemory = memory;
    const auto beforeOut = out;
    check(!separateRise(hip, singular, body, 0, contacts, memory, out), "singular parent rejected");
    check(hip.v == beforeHip && memory.x == beforeMemory.x && memory.z == beforeMemory.z &&
              out.shift.x == beforeOut.shift.x && out.shift.z == beforeOut.shift.z &&
              out.unresolved == beforeOut.unresolved,
          "failed separation unchanged");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
