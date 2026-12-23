#include "contact-offset.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    const ContactBox bounds{{-.5, 0, -.5}, {.5, 1, .5}, true};
    ContactBox solid{{.2, -1, -1}, {1, 2, 1}, true};
    ContactBox inactive{{-5, -1, -5}, {5, 2, 5}, false};
    ContactList empty{}, solids{&solid, 1}, off{&inactive, 1};
    ShiftXZ memory{};
    ContactResult result{};
    check(resolveOffset(bounds, {-2, 0, 0}, empty, nullptr, memory, result), "empty resolve");
    check(near(result.shift.x, 0) && near(result.shift.z, 0) && result.unresolved == 0, "empty no shift");
    check(resolveOffset(bounds, {-2, 0, 0}, off, nullptr, memory, result) && near(result.shift.x, 0),
          "inactive ignored");
    check(resolveOffset(bounds, {-2, 0, 0}, solids, nullptr, memory, result), "solid resolve");
    check(near(result.shift.x, -.31501) && near(result.shift.z, 0) && result.unresolved == 0,
          "outside X with margin");
    ContactBox tie{{-.2, -1, -.2}, {.2, 2, .2}, true};
    ContactList tied{&tie, 1};
    check(resolveOffset(bounds, {0, 0, 0}, tied, nullptr, memory, result), "tie resolve");
    check(std::abs(result.shift.x) > 0 && near(result.shift.z, 0), "equal distances choose X");
    ContactList peers{&solid, 1};
    memory = {0, 0};
    check(resolveOffset(bounds, {-2, 0, 0}, empty, &peers, memory, result), "peer resolve");
    check(near(memory.x, result.shift.x) && near(memory.z, result.shift.z), "peer shift persisted");
    const ShiftXZ stored = memory;
    check(resolveOffset(bounds, {-2, 0, 0}, empty, nullptr, memory, result), "null peer mode");
    check(near(memory.x, stored.x) && near(memory.z, stored.z), "null peers preserve peer offset");
    ShiftXZ out{71, 72};
    check(clearOffset(bounds, empty, empty, out) && near(out.x, 0) && near(out.z, 0), "clear no overlap");
    ContactBox bad = solid;
    bad.min[0] = std::numeric_limits<double>::quiet_NaN();
    ContactList broken{&bad, 1};
    out = {71, 72};
    check(!clearOffset(bounds, empty, broken, out) && out.x == 71 && out.z == 72,
          "invalid clear transactional");
    const auto oldMemory = memory;
    const auto oldResult = result;
    check(!resolveOffset(bounds, {-2, 0, 0}, broken, &peers, memory, result), "invalid solid rejected");
    check(memory.x == oldMemory.x && memory.z == oldMemory.z && result.shift.x == oldResult.shift.x &&
              result.shift.z == oldResult.shift.z && result.unresolved == oldResult.unresolved,
          "invalid resolve transactional");
    ContactList invalidList{nullptr, 1};
    check(!resolveOffset(bounds, {-2, 0, 0}, invalidList, nullptr, memory, result), "invalid list rejected");
    // An overlapping peer fills a pen. All free candidates are behind a solid barrier.
    const ContactBox pen[] = {{{-2, -1, -2}, {-1, 2, 2}},
                              {{1, -1, -2}, {2, 2, 2}},
                              {{-2, -1, -2}, {2, 2, -1}},
                              {{-2, -1, 1}, {2, 2, 2}}};
    const ContactBox large{{-1, 0, -1}, {1, 1, 1}};
    ShiftXZ escape{7, 9};
    check(!clearOffset(bounds, {&large, 1}, {pen, 4}, escape) && escape.x == 7 && escape.z == 9,
          "cannot tunnel through pen");
    check(clearOffset(bounds, {&large, 1}, {}, escape) && near(escape.x, 0) && near(escape.z, -1.515),
          "first shortest open candidate");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
