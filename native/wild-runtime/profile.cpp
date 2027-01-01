#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "profile.h"
#ifdef WILD_CPP_HOST
#include "campaign/native-slot.h"
#include "campaign/initial-site.h"
#endif
#include "campaign-templates.h"
#include "world-sites.h"
#include "platform/slot-files.h"
#include <climits>
#include <json.hpp>
#include <chrono>
#include <fstream>
#include <charconv>
#include <algorithm>
#include <cmath>
#include <utility>

using Json = nlohmann::json;
namespace fs = std::filesystem;
namespace {
constexpr size_t maxCampaignBytes = 64u * 1024u * 1024u;
void require(bool ok) {
    if (!ok)
        throw std::runtime_error("Invalid campaign or preferences");
}
fs::path slot(const fs::path &root, const std::string &id) {
    require(!root.empty() && id.size() >= 1 && id.size() <= 100 &&
            id.find_first_not_of("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_") ==
                std::string::npos);
    return root / "slots" / ("slot-" + id + ".json");
}
fs::path stageFile(const fs::path &dest, const std::string &data) {
    fs::create_directories(dest.parent_path());
    const auto temp = dest.parent_path() / (wild::platform::slotId() + ".tmp");
    try {
        std::ofstream out(temp, std::ios::binary);
        out.exceptions(std::ios::failbit | std::ios::badbit);
        out.write(data.data(), data.size());
        out.close();
        return temp;
    } catch (...) {
        std::error_code ignored;
        fs::remove(temp, ignored);
        throw;
    }
}
std::string bytes(const fs::path &src, size_t maxBytes) {
    require(fs::is_regular_file(src));
    std::ifstream in(src, std::ios::binary | std::ios::ate);
    auto size = in.tellg();
    require(size > 0 && static_cast<size_t>(size) <= maxBytes);
    std::string s(size_t(size), '\0');
    in.seekg(0);
    require(bool(in.read(s.data(), size)));
    return s;
}
Json parse(const std::string &s) {
    return Json::parse(s, [](int depth, Json::parse_event_t, Json &) {
        require(depth < 128);
        return true;
    });
}
int number(const Json &j, int lo, int hi) {
    require(j.is_number_integer() && j >= lo && j <= hi);
    return j.get<int>();
}
float scalar(const Json &j, float lo, float hi) {
    require(j.is_number() && j >= lo && j <= hi);
    return j.get<float>();
}
long long decimal(const Json &j) {
    const auto &s = j.get_ref<const std::string &>();
    long long result = 0;
    auto parsed = std::from_chars(s.data(), s.data() + s.size(), result);
    require(parsed.ec == std::errc{} && parsed.ptr == s.data() + s.size());
    return result;
}
const Json &templates() {
    static const Json all = Json::parse(campaignTemplates);
    return all;
}
Campaign decode(std::string data) {
    const Json j = parse(data);
#ifdef WILD_CPP_HOST
    require(wild::campaign::nativeSlot(j));
#endif
    Campaign c;
    require(j.at("saveVersion") == 1 &&
            j.at("terrainVersion") == templates().at(0).at(0).at("terrainVersion"));
    c.id = j.at("slotId").get<std::string>();
    c.seed = j.at("seed").get<std::string>();
    require(!c.seed.empty() && c.seed.size() <= 128);
    c.day = number(j.at("day"), 1, INT_MAX);
    c.nights = number(j.at("completedNights"), 0, c.day);
    require(j.at("time").is_number() && j.at("time") >= 0 && j.at("elapsed").is_number() &&
            j.at("elapsed") >= 0);
    c.time = j.at("time").get<double>();
    c.unlocked = c.nights >= 100 && (j.at("result") == "victory" || j.at("postgame") == true)
                     ? 10
                     : std::min(9, c.nights / 10);
    const auto &balance = j.at("ledger").at("balance");
    const auto d = decimal(balance.at("d")), n = decimal(balance.at("n"));
    require(d > 0 && n % d == 0 && n / d >= INT_MIN && n / d <= INT_MAX);
    c.money = int(n / d);
    for (const char *key : {"structures", "plants", "workers", "villages", "pauses"})
        require(j.at(key).is_array());
#ifdef WILD_CPP_HOST
    // Native snapshots contain committed state, independent of the event stream.
    require(!j.contains("events") || j.at("events").is_array());
#else
    require(j.at("events").is_array());
#endif
    require(!j.at("villages").empty() && j.at("tutorial").is_object());
    c.buildings = int(j.at("structures").size());
    c.workers = int(j.at("workers").size());
    c.plants = int(j.at("plants").size());
    while (c.biome < 6 && templates()[c.biome][0]["biome"] != j.at("biome"))
        ++c.biome;
    require(c.biome < 6);
    while (c.culture < 5 && templates()[0][c.culture]["culture"] != j.at("culture"))
        ++c.culture;
    require(c.culture < 5);
    c.snapshot = std::move(data);
    return c;
}
Json encode(const Preferences &p) {
    return {{"version", 1},
            {"english", p.english},
            {"musicOn", p.musicOn},
            {"reduced", p.reduced},
            {"fireflies", p.fireflies},
            {"music", p.music},
            {"sfx", p.sfx},
            {"sun", p.sun},
            {"glow", p.glow},
            {"firePower", p.firePower},
            {"biome", p.biome},
            {"culture", p.culture},
            {"quality", p.quality},
            {"resolution", p.resolution},
            {"menuQuality", p.menuQuality}, {"fieldRate", p.fieldRate}, {"fieldHold", p.fieldHold},
            {"worldMode", p.worldMode}, {"outputW", p.outputW}, {"outputH", p.outputH},
            {"fullscreen", p.fullscreen}};
}
} // namespace
bool Preferences::operator==(const Preferences &p) const {
    return english == p.english && musicOn == p.musicOn && reduced == p.reduced && fireflies == p.fireflies &&
           music == p.music && sfx == p.sfx && sun == p.sun && glow == p.glow && firePower == p.firePower &&
           biome == p.biome && culture == p.culture && quality == p.quality && resolution == p.resolution &&
           menuQuality == p.menuQuality && fieldRate == p.fieldRate && fieldHold == p.fieldHold &&
           worldMode == p.worldMode && outputW == p.outputW && outputH == p.outputH &&
           fullscreen == p.fullscreen;
}
Preferences Profile::read() const {
    require(!root.empty());
    const auto file = root / "settings.json";
    if (!fs::exists(file)) {
        Preferences defaults;
        return defaults;
    }
    const auto j = parse(bytes(file, 16384));
    require(j.at("version") == 1);
    return {j.at("english").get<bool>(),           j.at("musicOn").get<bool>(),
            j.at("reduced").get<bool>(),           j.at("fireflies").get<bool>(),
            scalar(j.at("music"), 0, 1),           scalar(j.at("sfx"), 0, 1),
            scalar(j.at("sun"), .5f, 1.5f),        scalar(j.at("glow"), .5f, 1.5f),
            scalar(j.at("firePower"), .15f, 2.5f), number(j.at("biome"), 0, 5),
            number(j.at("culture"), 0, 4),         number(j.at("quality"), 0, 3),
            number(j.at("resolution"), 0, 3),      number(j.at("menuQuality"), 0, 2),
            j.contains("fieldRate") ? number(j.at("fieldRate"), 0, 3) : 2, j.value("fieldHold",false),
            j.contains("worldMode") ? number(j.at("worldMode"), 0, 3) : int(j.value("reducedResolution", true)),
            j.contains("outputW") ? number(j.at("outputW"), 0, 16384) : 0,
            j.contains("outputH") ? number(j.at("outputH"), 0, 16384) : 0,
            j.value("fullscreen", true)};
}
void Profile::write(const Preferences &p) const {
    require(!root.empty());
    const auto dest = root / "settings.json", tmp = stageFile(dest, encode(p).dump());
    try {
        wild::platform::publishSlot(tmp, dest, true);
    } catch (...) {
        std::error_code ec;
        fs::remove(tmp, ec);
        throw;
    }
}
PendingCampaign::~PendingCampaign() {
    if (!temporary.empty()) {
        std::error_code ec;
        fs::remove(temporary, ec);
    }
}
void PendingCampaign::stage(const fs::path &file) {
    destination = file;
    temporary = stageFile(destination, state.snapshot);
}
Campaign PendingCampaign::take() {
    require(!state.id.empty());
    return std::exchange(state, Campaign{});
}
void PendingCampaign::publish() {
    require(staged() && state.id.empty());
    wild::platform::publishSlot(temporary, destination, false);
    temporary.clear();
}
Campaign PendingCampaign::finish() {
    auto result = take();
    if (staged()) publish();
    return result;
}
Campaign Profile::previewSite(int biome, int culture) {
    require(biome >= 0 && biome < 6 && culture >= 0 && culture < 5);
    return decode(worldSites[biome][culture]);
}
Campaign Profile::start(int biome, int culture) const {
    return prepareStart(biome, culture)->finish();
}
std::unique_ptr<PendingCampaign> Profile::prepareStart(int biome, int culture, bool village,
                                                         const SiteResolver &resolve) const {
    // A native random start resolves its seed before staging. External campaign
    // hosts may still resolve the empty template in their own bootstrap.
    require(biome >= 0 && biome < 6 && culture >= 0 && culture < 5);
    auto state = village ? Json::parse(worldSites[biome][culture]) : templates().at(biome).at(culture);
    auto stamp = std::chrono::duration_cast<std::chrono::milliseconds>(
                     std::chrono::system_clock::now().time_since_epoch())
                     .count();
    state["slotId"] = wild::platform::slotId();
    state["savedAt"] = stamp;
    if (!village) {
        state["seed"] = std::to_string(stamp);
        state["rng"] = uint32_t(stamp) ? uint32_t(stamp) : 918271u;
    }
    auto text = state.dump();
    if (!village && resolve) text = resolve(text, worldSites[biome][culture]);
#ifdef WILD_CPP_HOST
    else if (!village)
        text = wild::campaign::resolveSite(text, worldSites[biome][culture]);
#endif
    auto pending = std::make_unique<PendingCampaign>(decode(std::move(text)));
    pending->stage(slot(root, pending->preview().id));
    return pending;
}
fs::path Profile::previewPath(const std::string &id) const {
    return slot(root, id).replace_extension(".png");
}
Campaign Profile::saveProgress(const std::string &snapshot) const {
    if (activeSlot.empty()) return saveCopy(snapshot);
    require(snapshot.size() <= maxCampaignBytes);
    auto state = parse(snapshot);
#ifdef WILD_CPP_HOST
    require(state.value("wildSession", 0) == 1);
#else
    require(state.at("workerNativeAuthorityCheckpoint").is_object());
#endif
    // A worker checkpoint has a fresh export UUID. The destination comes
    // only from the slot opened by the player, never from that payload.
    state["slotId"] = activeSlot;
    auto saved = decode(state.dump());
    const auto prior = load(activeSlot);
    require(saved.snapshot.size() <= maxCampaignBytes && prior.seed == saved.seed &&
            prior.biome == saved.biome && prior.culture == saved.culture);
    const auto dest = slot(root, activeSlot), tmp = stageFile(dest, saved.snapshot);
    try {
        wild::platform::publishSlot(tmp, dest, true);
    } catch (...) {
        std::error_code ec;
        fs::remove(tmp, ec);
        throw;
    }
    if (onCopy) {
        try { onCopy(previewPath(activeSlot)); } catch (...) {}
    }
    return saved;
}
Campaign Profile::saveCopy(const std::string &snapshot) const {
    // The session has already assigned the slot identity and committed
    // the snapshot. A profile stores those bytes without reinterpreting it.
    // Never publish a slot that load() cannot read back.
    require(snapshot.size() <= maxCampaignBytes);
    const auto state = parse(snapshot);
#ifdef WILD_CPP_HOST
    require(state.value("wildSession", 0) == 1);
#else
    require(state.at("workerNativeAuthorityCheckpoint").is_object());
#endif
    PendingCampaign pending(decode(snapshot));
    const auto dest=slot(root,pending.preview().id);
    require(!fs::exists(dest));
    pending.stage(dest);
    auto copy = pending.finish();
    if (onCopy) {
        try {
            onCopy(previewPath(copy.id));
        } catch (...) {
            // The immutable save has already been published.
        }
    }
    return copy;
}
Campaign Profile::load(const std::string &id) const {
    const auto file = slot(root, id);
    auto c = decode(bytes(file, maxCampaignBytes));
    require(id == c.id);
    c.updated = fs::last_write_time(file).time_since_epoch().count();
    return c;
}
Campaign Profile::importCopy(const fs::path &path) const {
    return prepareImport(path)->finish();
}
std::unique_ptr<PendingCampaign> Profile::prepareImport(const fs::path &path) const {
    auto c = decode(bytes(path, maxCampaignBytes));
    const auto dest = slot(root, c.id);
    if (fs::exists(dest)) {
        auto existing = load(c.id);
        require(existing.snapshot == c.snapshot);
        return std::make_unique<PendingCampaign>(std::move(existing));
    }
    auto pending = std::make_unique<PendingCampaign>(std::move(c));
    pending->stage(dest);
    return pending;
}
void Profile::erase(const std::string &id) const {
    const auto file = slot(root, id);
    require(load(id).id == id && fs::remove(file));
    std::error_code ignored;
    fs::remove(previewPath(id), ignored);
}
std::vector<Campaign> Profile::list(bool &damaged) const {
    require(!root.empty());
    damaged = false;
    std::vector<Campaign> result;
    if (!fs::exists(root / "slots"))
        return result;
    for (const auto &item : fs::directory_iterator(root / "slots")) {
        const auto path = item.path();
        if (path.extension() != ".json" || path.stem().u8string().rfind("slot-", 0) != 0)
            continue;
        try {
            auto c = load(path.stem().u8string().substr(5));
            std::string().swap(c.snapshot);
            result.push_back(std::move(c));
        } catch (const std::exception &) {
            damaged = true;
        }
    }
    std::sort(result.begin(), result.end(),
              [](auto &a, auto &b) { return a.updated == b.updated ? a.id < b.id : a.updated > b.updated; });
    return result;
}
