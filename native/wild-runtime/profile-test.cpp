#include "profile.h"
#include <fstream>
#include <cstdio>
#include <chrono>
#include <stdexcept>
namespace fs = std::filesystem;
static void check(bool valid) {
    if (!valid)
        throw std::runtime_error("profile assertion failed");
}
template <typename Fn> static void rejects(Fn fn) {
    try {
        fn();
    } catch (const std::exception &) {
        return;
    }
    check(false);
}
int main() {
    const auto temp =
        fs::temp_directory_path() /
        ("wild-profile-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));
    if (!fs::create_directory(temp))
        return 1;
    struct Cleanup {
        fs::path root;
        ~Cleanup() {
            std::error_code ec;
            fs::remove_all(root, ec);
        }
    } cleanup{temp};
    Profile p{temp / u8"partidas de prueba · día uno"}, copy{temp / "copy"};
    check(p.read() == Preferences{});
    Preferences settings{true, false, true, false, .47f, .2f, 1.15f, .7f, 2.4f, 5, 4, 0, 3, 2};
    p.write(settings);
    check(Profile{p.root}.read() == settings);
    p.write(Preferences{});
    check(p.read() == Preferences{});
    std::ofstream(p.root / "settings.json") << "{";
    rejects([&] { p.read(); });
    bool damaged = false;
    check(p.list(damaged).empty() && !damaged);
    for (int biome = 0; biome < 6; biome++)
        for (int culture = 0; culture < 5; culture++) {
            const auto a = p.start(biome, culture);
            const auto b = Profile{p.root}.load(a.id);
            check(b.snapshot == a.snapshot && b.day == 1 && !b.unlocked && b.nights == 0 &&
                  b.biome == biome && b.culture == culture);
        }
    auto rows = p.list(damaged);
    check(rows.size() == 30 && !damaged);
    const auto id = rows.at(0).id;
    const auto file = p.root / "slots" / ("slot-" + id + ".json");
    auto imported = copy.importCopy(file);
    check(copy.importCopy(file).snapshot == imported.snapshot);
    auto edit = imported.snapshot;
    edit.replace(edit.find("\"day\":1"), 7, "\"day\":101");
    edit.replace(edit.find("\"completedNights\":0"), 19, "\"completedNights\":100");
    std::ofstream(file) << edit;
    check(p.load(id).unlocked == 9);
    rejects([&] { copy.importCopy(file); });
    check(copy.load(id).snapshot == imported.snapshot);
    edit.replace(edit.find("\"result\":null"), 13, "\"result\":\"victory\"");
    std::ofstream(file) << edit;
    check(p.load(id).unlocked == 10);
    p.erase(id);
    rejects([&] { p.load(id); });
    rejects([&] { p.erase("../settings"); });
    check(p.list(damaged).size() == 29 && !damaged);
    std::ofstream(file) << "invalid";
    check(p.list(damaged).size() == 29 && damaged);
    rejects([&] { copy.importCopy(file); });
    check(copy.load(id).snapshot == imported.snapshot);
    std::puts("profile=ok");
}
