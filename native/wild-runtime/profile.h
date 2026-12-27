#pragma once
#include <filesystem>
#include <functional>
#include <memory>
#include <utility>
#include <string>
#include <vector>

struct Campaign {
    std::string id, seed;
    int day = 0, biome = 0, culture = 0, money = 0, nights = 0, unlocked = 0;
    int buildings = 0, workers = 0, plants = 0;
    double time = 0;
    long long updated = 0;
    std::string snapshot;
};

struct Preferences {
    bool english = false, musicOn = true, reduced = false, fireflies = true;
    float music = .55f, sfx = 1, sun = 1, glow = 1, firePower = 1.15f;
    int biome = 0, culture = 0, quality = 2, resolution = 0, menuQuality = 1;
    template <class Menu> void apply(Menu &m) const {
        m.english = english;
        m.musicOn = musicOn;
        m.reduced = reduced;
        m.fireflies = fireflies;
        m.music = music;
        m.sfx = sfx;
        m.sun = sun;
        m.glow = glow;
        m.firePower = firePower;
        m.biome = biome;
        m.culture = culture;
        m.quality = quality;
        m.resolution = resolution;
        m.menuQuality = menuQuality;
    }
    template <class Menu> static Preferences from(const Menu &m) {
        return {m.english, m.musicOn,   m.reduced, m.fireflies, m.music,   m.sfx,        m.sun,
                m.glow,    m.firePower, m.biome,   m.culture,   m.quality, m.resolution, m.menuQuality};
    }
    bool operator==(const Preferences &p) const;
};

// A prepared save stays private until the loading screen completes. Dropping
// the handle, including on asynchronous cancellation, discards the temporary file.
class PendingCampaign {
    friend struct Profile;
    Campaign state;
    std::filesystem::path temporary, destination;
    void stage(const std::filesystem::path &file);

  public:
    explicit PendingCampaign(Campaign value) : state(std::move(value)) {}
    PendingCampaign(const PendingCampaign &) = delete;
    PendingCampaign &operator=(const PendingCampaign &) = delete;
    ~PendingCampaign();
    const Campaign &preview() const { return state; }
    Campaign finish();
};

// Operations either publish a complete file or throw. Loads never rewrite a save.
struct Profile {
    std::filesystem::path root;
    // Optional presentation hook, notified only after a new copy is durable.
    std::function<void(const std::filesystem::path &)> onCopy{};
    std::filesystem::path previewPath(const std::string &id) const;
    Preferences read() const;
    void write(const Preferences &) const;
    std::vector<Campaign> list(bool &damaged) const;
    std::unique_ptr<PendingCampaign> prepareStart(int biome, int culture, bool village = false) const;
    std::unique_ptr<PendingCampaign> prepareImport(const std::filesystem::path &) const;
    Campaign start(int biome, int culture) const;
    Campaign load(const std::string &id) const;
    Campaign importCopy(const std::filesystem::path &) const;
    Campaign saveCopy(const std::string &snapshot) const;
    void erase(const std::string &id) const;
};
