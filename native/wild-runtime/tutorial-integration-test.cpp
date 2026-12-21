#ifdef NDEBUG
#undef NDEBUG
#endif
#include "tutorial-test-temp.h"
#include "tutorial-profile.h"
#include "tutorial-flow.h"
#include "tutorial-pause.h"
#include <cassert>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
namespace fs = std::filesystem;
static std::string read(const fs::path &p) {
    std::ifstream in(p, std::ios::binary);
    return {std::istreambuf_iterator<char>(in), {}};
}
int main() {
    TutorialTemp temp;
    const auto &root = temp.path;
    fs::create_directories(root / "slots");
    {
        std::ofstream slot(root / "slots" / "slot-example.json");
        slot << "untouched";
    }
    TutorialProfileStore store(root);
    assert(store.read().empty());
    store.add({"basic.introduction", "basic.center"});
    store.add({"basic.center", "basic.plant"});
    const auto seen = store.read();
    assert((seen == std::vector<std::string>{"basic.center", "basic.introduction", "basic.plant"}));
    assert(read(root / "slots" / "slot-example.json") == "untouched");
    const auto original = read(root / "tutorial-profile.json");
    bool invalid = false;
    try {
        store.add({"../bad"});
    } catch (const std::runtime_error &) {
        invalid = true;
    }
    assert(invalid && read(root / "tutorial-profile.json") == original);
    for (const auto &item : fs::directory_iterator(root))
        assert(item.path().extension() != ".tmp");
    {
        std::ofstream broken(root / "tutorial-profile.json", std::ios::trunc);
        broken << "{";
    }
    invalid = false;
    try {
        store.add({"basic.complete"});
    } catch (const std::exception &) {
        invalid = true;
    }
    assert(invalid && read(root / "tutorial-profile.json") == "{");
    TutorialPresentation reading;
    TutorialFlow flow;
    TutorialView first{"basic.introduction", "", "es", "Texto", true};
    flow.apply(reading, first);
    auto ticket = reading.dismiss(false);
    assert(ticket && reading.waiting());
    assert(!flow.request(reading, *ticket, false, [](const auto &) { assert(false); }));
    assert(!reading.waiting() && reading.view()->text == "Texto");
    ticket = reading.dismiss(false);
    assert(ticket);
    int sends = 0;
    assert(flow.request(reading, *ticket, true, [&](const auto &d) {
        ++sends;
        assert(d.id == "basic.introduction" && !d.automatic);
    }));
    assert(sends == 1 && reading.waiting() && reading.view()->text == "Texto");
    flow.apply(reading, first);
    assert(flow.resolve(reading));
    assert(reading.view()->text == "Texto" && !reading.waiting());
    ticket = reading.dismiss(false);
    assert(ticket);
    bool threw = false;
    try {
        flow.request(reading, *ticket, true, [](const auto &) { throw std::runtime_error("pipe"); });
    } catch (const std::runtime_error &) {
        threw = true;
    }
    assert(threw && !reading.waiting() && reading.view()->text == "Texto");
    using N = TutorialFlow::Next;
    auto choice = flow.next(true, true);
    assert(choice == N::Command);
    flow.sent(choice);
    choice = flow.next(true, true);
    assert(choice == N::Present);
    flow.sent(choice);
    choice = flow.next(true, true);
    assert(choice == N::Advance);
    flow.sent(choice);
    choice = flow.next(true, true);
    assert(choice == N::Update);
    flow.sent(choice);
    choice = flow.next(false, true);
    assert(choice == N::Advance);
    flow.sent(choice);
    TutorialView second{"basic.center", "", "en", "Centre", true};
    flow.apply(reading, second);
    assert(reading.view()->id == "basic.center" && reading.view()->language == "en");
    ticket = reading.dismiss(true);
    assert(ticket && flow.request(reading, *ticket, true, [](const auto &d) { assert(d.automatic); }));
    TutorialView third{"basic.hiring", "", "en", "Hire", true};
    flow.apply(reading, third);
    assert(reading.waiting() && !reading.dismiss(false));
    assert(flow.resolve(reading));
    assert(reading.view()->id == "basic.hiring" && !reading.waiting());
    int commands = 0, advances = 0, presents = 0, updates = 0;
    for (int i = 0; i < 80; i++) {
        if (i % 8 == 0) {
            auto v = third;
            v.id = "basic." + std::to_string(i);
            flow.apply(reading, v);
        }
        auto selected = flow.next(true, true);
        commands += selected == N::Command;
        advances += selected == N::Advance;
        presents += selected == N::Present;
        updates += selected == N::Update;
        flow.sent(selected);
    }
    assert(commands > 0 && advances > 0 && presents > 0 && updates > 0);
    flow.apply(reading, std::nullopt);
    assert(!reading.view());
    auto pause = tutorialPauseState({"hiring"}, false);
    assert(pause.hiring && !pause.guide && !pause.terminal && pause.blocksAdvance());
    pause = tutorialPauseState({"tutorial-action"}, false);
    assert(pause.guide && !pause.hiring && !pause.terminal && pause.blocksAdvance());
    pause = tutorialPauseState({"hiring", "tutorial-action", "menu"}, false);
    assert(pause.guide && pause.hiring && pause.other && pause.blocksAdvance());
    pause = tutorialPauseState({}, true);
    assert(pause.terminal && pause.blocksAdvance());
    pause = tutorialPauseState({}, false);
    assert(!pause.blocksAdvance());
    std::cout << "PASS perfil atómico, slots intactos, ticket ocupado/error/rechazo, proyección y equidad\n";
}
