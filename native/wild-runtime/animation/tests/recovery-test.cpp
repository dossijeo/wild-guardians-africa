#include "../recovery.h"
#include <array>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <exception>
#include <limits>
#include <string>
#include <vector>

int main() {
    using namespace wild::animation;
    using wild::motion::Transform;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-5; };
    const std::string manifest =
        R"({"schema":"wg-recovery/1","byteLength":64,"clips":[{"species":"lion","name":"GetUp","duration":1,"times":{"offset":0,"length":2},"tracks":[{"name":"Hips.position","type":"vector","values":{"offset":8,"length":6}},{"name":"Hips.quaternion","type":"quaternion","values":{"offset":32,"length":8}}]}]})";
    const float values[] = {0, 1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0};
    std::vector<std::uint8_t> bytes(sizeof(values));
    for (std::size_t i = 0; i < 16; i++) {
        std::uint32_t bits;
        std::memcpy(&bits, &values[i], 4);
        for (int k = 0; k < 4; k++)
            bytes[i * 4 + k] = std::uint8_t(bits >> (8 * k));
    }
    auto rejected = [&](const std::string &m, const std::vector<std::uint8_t> &b,
                        const std::vector<std::string> &names) {
        try {
            (void)readRecovery(m, b.data(), b.size(), "lion", names);
        } catch (const std::exception &) {
            return true;
        }
        return false;
    };
    check(rejected("{}", bytes, {"Hips"}), "invalid manifest");
    auto shortBytes = bytes;
    shortBytes.pop_back();
    check(rejected(manifest, shortBytes, {"Hips"}), "truncated bank");
    check(rejected(manifest, bytes, {"Spine"}), "missing hip name");
    auto bad = manifest;
    const auto where = bad.find("\"offset\":8");
    bad.replace(where, 10, "\"offset\":9");
    check(rejected(bad, bytes, {"Hips"}), "misaligned offset");
    auto duplicate = manifest;
    const auto channel = duplicate.find("Hips.quaternion");
    duplicate.replace(channel, 15, "Unknown.invalid");
    check(rejected(duplicate, bytes, {"Hips"}), "invalid channel");
    auto zeros = bytes;
    std::fill(zeros.begin() + 32, zeros.end(), 0);
    check(rejected(manifest, zeros, {"Hips"}), "zero quaternions");
    auto reversed = bytes;
    std::fill(reversed.begin() + 4, reversed.begin() + 8, 0);
    check(rejected(manifest, reversed, {"Hips"}), "repeated time");
    check(rejected(manifest, bytes, {"Hips", "Hips"}), "duplicate bones");
    const auto clip = readRecovery(manifest, bytes.data(), bytes.size(), "lion", {"Hips"});
    check(clip.bones == 1 && clip.hip == 0 && near(clip.endHip[0], 2) && near(clip.duration, 1),
          "decoded recovery");
    Transform standing[1], fallen[1], out[1];
    standing[0].v[0] = 10;
    fallen[0].v[0] = -2;
    check(sampleRecovery(clip, 0, standing, fallen, out, 1) && near(out[0].v[0], -2), "initial fallen pose");
    check(sampleRecovery(clip, .65, standing, fallen, out, 1) && near(out[0].v[0], 8),
          "entry uses hip offset");
    check(sampleRecovery(clip, 3.75, standing, fallen, out, 1) && near(out[0].v[0], 10) &&
              near(std::abs(out[0].v[4]), 1),
          "authored final hip and rotation");
    check(sampleRecovery(clip, 4.05, standing, fallen, out, 1) && near(out[0].v[0], 10) &&
              near(std::abs(out[0].v[6]), 1),
          "exit reaches standing");
    check(sampleRecovery(clip, 8, standing, fallen, out, 1) && near(out[0].v[0], 10),
          "after end stays standing");
    check(!sampleRecovery(clip, -1, standing, fallen, out, 1), "negative age rejected");
    check(!sampleRecovery(clip, std::numeric_limits<double>::quiet_NaN(), standing, fallen, out, 1),
          "nonfinite age rejected");
    check(!sampleRecovery(clip, 0, standing, fallen, out, 0), "short count rejected");
    check(!sampleRecovery(clip, 0, nullptr, fallen, out, 1), "missing standing rejected");
    check(!sampleRecovery(clip, 1, standing, fallen, standing, 1) && standing->v[0] == 10,
          "aliased standing");
    check(!sampleRecovery(clip, 1, standing, fallen, fallen, 1) && fallen->v[0] == -2, "aliased fallen");
    check(sampleRecovery(clip, 2.2, standing, fallen, out, 1) && near(out->v[0], 9) &&
              near(std::abs(out->v[4]), std::sqrt(.5)),
          "shared timeline interpolation");
    auto brace = [&](double age) {
        return sampleRecovery(clip, age, standing, fallen, out, 1, RecoveryEntry::brace);
    };
    check(brace(0) && near(out->v[0], -2), "brace starts at the physical pose");
    check(brace(.95) && near(out->v[0], 9.2), "brace bypasses the supine key");
    double prior = -2;
    for (int tick = 0; tick <= 243; ++tick) {
        check(brace(tick / 60.) && out->v[0] >= prior - 1e-6 && out->v[0] - prior < .31,
              "continuous forward recovery");
        prior = out->v[0];
    }
    check(near(prior, 10) && near(std::abs(out->v[6]), 1), "brace returns to standing");
    check(brace(.475) && near(out->v[0], 3.6), "direct seek preserves half entry");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
