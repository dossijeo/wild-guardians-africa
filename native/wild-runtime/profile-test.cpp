#include "campaign-loader.h"
#include <fstream>
#include <json.hpp>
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
    check(p.read().worldMode == 1 && p.read().fullscreen);
    Preferences settings{true, false, true, false, .47f, .2f, 1.15f, .7f, 2.4f, 5, 4, 0, 3, 2};
    settings.fieldRate = 0;
    settings.fieldHold = true;
    p.write(settings);
    check(Profile{p.root}.read() == settings);
    check(settings.worldMode == 1 && p.read().worldMode == 1);
    {
        const auto path = p.root / "settings.json";
        std::ofstream(path) << R"({"version":1,"english":true,"musicOn":false,"reduced":true,"fireflies":false,
          "music":0.47,"sfx":0.2,"sun":1.15,"glow":0.7,"firePower":2.4,"biome":5,"culture":4,"quality":0,
          "resolution":3,"menuQuality":2,"fieldRate":0,"fieldHold":true})";
        check(Profile{p.root}.read() == settings);
        check(Profile{p.root}.read().worldMode == 1);
        std::ofstream(path) << R"({"version":1,"english":true,"musicOn":false,"reduced":true,"fireflies":false,
          "music":0.47,"sfx":0.2,"sun":1.15,"glow":0.7,"firePower":2.4,"biome":5,"culture":4,"quality":0,
          "resolution":3,"menuQuality":2,"fieldRate":0,"fieldHold":true,"reducedResolution":true})";
        check(Profile{p.root}.read().worldMode == 1);
    }
    for (int i = 0; i < 4; ++i) {
        settings.worldMode = i;
        settings.fullscreen = (i % 2 == 0);
        settings.outputW = 1280;
        settings.outputH = 720;
        p.write(settings);
        check(Profile{p.root}.read() == settings);
    }
    settings.worldMode = 1;
    check(!(p.read() == settings));
    p.write(settings);
    check(Profile{p.root}.read() == settings);
    settings.worldMode = 0;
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
    // Nothing becomes visible before the animation and user interaction finish.
    Profile staging{temp / "pending"};
    {
        auto prepared = staging.prepareStart(1, 2);
        check(staging.list(damaged).empty() && !damaged);
    }
    check(fs::is_empty(staging.root / "slots"));
    {
        auto prepared = staging.prepareImport(file);
        check(prepared->preview().id == id && prepared->staged());
        rejects([&] { prepared->publish(); });
        auto trial = prepared->take();
        check(trial.id == id && trial.snapshot == p.load(id).snapshot);
        check(staging.list(damaged).empty() && !damaged);
        rejects([&] { prepared->take(); });
    }
    check(fs::is_empty(staging.root / "slots"));
    {
        Profile accepted{temp / "accepted"};
        auto prepared = accepted.prepareImport(file);
        auto trial = prepared->take();
        prepared->publish();
        check(!prepared->staged() && accepted.load(id).snapshot == trial.snapshot);
        rejects([&] { prepared->publish(); });
        check(!accepted.prepareImport(file)->staged());
    }
    {
        auto prepared = staging.prepareImport(file);
        auto conflict = staging.root / "slots" / file.filename();
        std::ofstream(conflict) << "other";
        rejects([&] { prepared->finish(); });
        check(fs::file_size(conflict) == 5);
        fs::remove(conflict);
    }
    check(fs::is_empty(staging.root / "slots"));
    {
        CampaignLoader loader;
        using Source = CampaignLoader::Source;
        auto wait = [&] {
            auto end = std::chrono::steady_clock::now() + std::chrono::seconds(5);
            do {
                if (auto result = loader.poll())
                    return result;
                std::this_thread::sleep_for(std::chrono::milliseconds(1));
            } while (std::chrono::steady_clock::now() < end);
            throw std::runtime_error("campaign I/O timeout");
        };
        loader.request(staging, Source::New, 0, 0, "");
        loader.cancel();
        check(!loader.poll());
        loader.request(staging, Source::Slot, 0, 0, id);
        auto missing = false;
        try {
            wait();
        } catch (const std::exception &error) {
            check(std::string(error.what()) != "campaign I/O timeout");
            missing = true;
        }
        check(missing);
        loader.request(staging, Source::Import, 0, 0, "", file);
        auto saved = wait()->finish();
        check(saved.id == id && saved.snapshot == p.load(id).snapshot);
        loader.request(staging, Source::Slot, 0, 0, id);
        check(wait()->finish().snapshot == saved.snapshot);
    }
    check(staging.list(damaged).size() == 1 && !damaged);
    check(std::distance(fs::directory_iterator(staging.root / "slots"), fs::directory_iterator{}) == 1);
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
    // Optional sidecars must not affect list, load, or the immutable snapshot.
    const auto png = p.previewPath(id);
    rejects([&] { p.previewPath("../settings"); });
    std::ofstream(png, std::ios::binary) << "damaged preview";
    check(p.load(id).snapshot == edit);
    check(p.list(damaged).size() == 30 && !damaged);
    p.erase(id);
    check(!fs::exists(png));
    rejects([&] { p.load(id); });
    rejects([&] { p.erase("../settings"); });
    check(p.list(damaged).size() == 29 && !damaged);
    std::ofstream(file) << "invalid";
    check(p.list(damaged).size() == 29 && damaged);
    rejects([&] { copy.importCopy(file); });
    check(copy.load(id).snapshot == imported.snapshot);
    Profile photos{temp / "photos"};
    auto snapshot = imported.snapshot;
    snapshot.insert(snapshot.rfind('}'), R"(,"workerNativeAuthorityCheckpoint":{})");
    int callbacks = 0;
    photos.onCopy = [&](const fs::path &published) {
        if (published == photos.previewPath(id) && photos.load(id).snapshot == snapshot) ++callbacks;
        throw std::runtime_error("image writer unavailable");
    };
    check(photos.saveCopy(snapshot).snapshot == snapshot);
    rejects([&] { photos.saveCopy(snapshot); });
    check(callbacks == 1 && photos.load(id).snapshot == snapshot);
    photos.activeSlot = id;
    auto progress = nlohmann::json::parse(snapshot);
    progress["slotId"] = "different-export";
    progress["day"] = 3;
    check(photos.saveProgress(progress.dump()).id == id);
    check(photos.load(id).day == 3 && photos.list(damaged).size() == 1);
    progress["day"] = 4;
    photos.saveProgress(progress.dump());
    check(photos.load(id).day == 4 && photos.list(damaged).size() == 1);
    progress["seed"] = "wrong-campaign";
    rejects([&] { photos.saveProgress(progress.dump()); });
    check(photos.load(id).day == 4);
    // Whitespace keeps the JSON valid. A different profile avoids a
    // duplicate slot rejection masking an oversized write.
    Profile limited{temp / "oversized"};
    limited.onCopy = [&](const fs::path &) { ++callbacks; };
    snapshot.resize(64u * 1024u * 1024u + 1u, ' ');
    rejects([&] { limited.saveCopy(snapshot); });
    check(callbacks == 1 && limited.list(damaged).empty() && !damaged);
    std::puts("profile=ok");
}
