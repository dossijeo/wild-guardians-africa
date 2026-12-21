#ifdef _WIN32
#include "tutorial-effects-consumer.h"
#include "tutorial-profile.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <random>
#include <stdexcept>
#include <string>
#include <vector>
namespace fs = std::filesystem;
using Json = nlohmann::json;
using Q = ResponseEffects;
using Consumer = TutorialEffectsConsumer;
static void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
static std::string read(const fs::path &path) {
    std::ifstream in(path, std::ios::binary);
    if (!in)
        throw std::runtime_error("read");
    return {std::istreambuf_iterator<char>(in), {}};
}
struct FreshRoot {
    fs::path path;
    FreshRoot() {
        auto base = fs::temp_directory_path();
        std::random_device random;
        for (int i = 0; i < 32; ++i) {
            auto candidate =
                base / ("tutorial-effects-" + std::to_string(random()) + "-" + std::to_string(random()));
            if (fs::create_directory(candidate)) {
                path = candidate;
                return;
            }
        }
        throw std::runtime_error("cannot create temp profile");
    }
    ~FreshRoot() {
        if (path.empty())
            return;
        std::error_code e;
        fs::remove(path / "slots" / "slot-sentinel.json", e);
        fs::remove(path / "slots", e);
        fs::remove(path / "tutorial-profile.json", e);
        fs::remove(path, e);
    }
};
static Json tutorial(const char *text, const std::vector<std::string> &records) {
    return {{"hiring", false},
            {"tutorial",
             {{"presentation",
               {{"id", "basic.introduction"}, {"variant", nullptr}, {"text", text}, {"reading", true}}},
              {"hiringNarration", nullptr},
              {"profileRecords", records},
              {"value", nullptr}}}};
}
int main() {
    try {
        FreshRoot temp;
        const auto root = temp.path;
        fs::create_directory(root / "slots");
        {
            std::ofstream f(root / "slots" / "slot-sentinel.json", std::ios::binary);
            f << "untouched-slot";
        }
        check(fs::create_directory(root / "tutorial-profile.json"), "failure fixture");
        TutorialProfileStore store(root);
        Q q;
        check(q.begin(1), "session 1");
        TutorialPresentation reading;
        TutorialFlow flow;
        Consumer consumer(1, "es", reading, flow);
        const auto records = std::vector<std::string>{"basic.introduction"};
        const auto request = tutorial("Bienvenida", records);
        check(q.submit(1, 1, "start-1", "start", request) == Q::Status::accepted, "submit");
        auto b = q.take();
        check(bool(b), "take");
        auto persist = [&](std::uint64_t session, std::uint64_t seq, const std::vector<std::string> &r) {
            check(session == 1 && seq == 1, "persist identity");
            store.add(r);
            return true;
        };
        check(consumer.apply(*b, persist) == Consumer::Status::profileFailed, "real profile failure");
        check(q.pending() == 1 && !reading.view(), "no premature ack or reading");
        check(fs::remove(root / "tutorial-profile.json"), "remove own empty failure fixture");
        auto commitThenLose = [&](std::uint64_t, std::uint64_t, const std::vector<std::string> &r) -> bool {
            store.add(r);
            return false;
        };
        check(consumer.apply(*b, commitThenLose) == Consumer::Status::profileFailed, "post-commit failure");
        check(q.pending() == 1 && !reading.view(), "no premature publication");
        check(TutorialProfileStore(root).read() == records, "committed records");
        const auto fileAfterCommit = read(root / "tutorial-profile.json");
        auto commitThenThrow = [&](std::uint64_t, std::uint64_t, const std::vector<std::string> &r) -> bool {
            store.add(r);
            throw std::runtime_error("consumer interrupted");
        };
        check(consumer.apply(*b, commitThenThrow) == Consumer::Status::profileFailed,
              "post-commit exception");
        check(read(root / "tutorial-profile.json") == fileAfterCommit, "repeat write logically identical");
        check(consumer.apply(*b, persist) == Consumer::Status::applied, "retry accepted");
        check(reading.view() && reading.view()->text == "Bienvenida", "ES reading");
        check(reading.beginVoice(true) != 0, "first voice");
        check(q.ack(1, 1), "first ack");
        check(consumer.apply(*b, persist) == Consumer::Status::duplicate, "duplicate response");
        check(TutorialProfileStore(root).read() == records, "idempotent store");
        auto refresh = tutorial("Bienvenida", records);
        check(q.submit(1, 2, "present-2", "tutorialPresent", refresh) == Q::Status::accepted,
              "refresh submit");
        auto next = q.take();
        check(bool(next), "refresh take");
        auto anyPersist = [&](std::uint64_t, std::uint64_t, const std::vector<std::string> &r) {
            store.add(r);
            return true;
        };
        check(consumer.apply(*next, anyPersist) == Consumer::Status::applied, "refresh apply");
        check(reading.beginVoice(true) == 0, "duplicate voice");
        check(q.ack(1, 2), "refresh ack");
        check(q.finish(1, 3, "close-3", "normal") == Q::Status::accepted, "first close");
        auto close = q.take();
        check(bool(close) && consumer.apply(*close, anyPersist) == Consumer::Status::applied, "close apply");
        check(q.ack(1, 3) && consumer.closed(), "close ack");
        check(q.begin(2), "session 2");
        TutorialPresentation english;
        TutorialFlow flow2;
        Consumer other(2, "en", english, flow2);
        const auto en = tutorial("Welcome", {"basic.introduction", "basic.hiring"});
        check(q.submit(2, 1, "start-en", "start", en) == Q::Status::accepted, "EN submit");
        auto second = q.take();
        check(bool(second), "EN take");
        check(consumer.apply(*second, anyPersist) == Consumer::Status::wrongSession, "session isolation");
        check(other.apply(*second, anyPersist) == Consumer::Status::applied, "EN apply");
        check(english.view() && english.view()->language == "en" && english.view()->text == "Welcome",
              "language");
        check(english.beginVoice(true) != 0 && english.beginVoice(true) == 0, "EN voice once");
        check(q.ack(2, 1), "EN ack");
        const auto reopened = TutorialProfileStore(root).read();
        check((reopened == std::vector<std::string>{"basic.hiring", "basic.introduction"}),
              "reopened unique profile");
        check(read(root / "slots" / "slot-sentinel.json") == "untouched-slot", "slots unchanged");
        q.close();
        std::cout << "tutorial profile retry, reopen and session/language isolation passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
#else
#include <iostream>
int main() {
    std::cout << "SKIP: native profile storage is Windows-specific\n";
    return 77;
}
#endif
