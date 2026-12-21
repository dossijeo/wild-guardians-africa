#include "tutorial-narrator.h"
#include <SDL3/SDL.h>
#include <iostream>
#include <stdexcept>
static void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
static void untilGesture(TutorialNarrator &n, TutorialPresentation &p, const GuardianGestureBank &bank) {
    for (int i = 0; i < 200; ++i) {
        n.sync(p, true, true, true, 1);
        if (n.gesture(bank, 1, false))
            return;
        SDL_Delay(5);
    }
    throw std::runtime_error("voice load timeout");
}
int main(int argc, char **argv) {
    try {
        check(argc == 3, "arguments");
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            auto bank = GuardianGestureBank::load(argv[2]);
            TutorialVoice voice(argv[1]);
            TutorialPresentation p;
            TutorialNarrator n(voice);
            p.apply(TutorialView{"basic.introduction", "default", "es", "Texto", true});
            check(!n.gesture(bank, 1, false), "before audio");
            untilGesture(n, p, bank);
            SDL_Delay(180);
            n.sync(p, true, true, true, 1);
            auto es = n.gesture(bank, 1, false);
            check(es && es->clip == "Explain" && es->gestureWeight > 0 && es->gestureWeight <= 1,
                  "Spanish timed gesture");
            auto reduced = n.gesture(bank, 1, true);
            check(reduced && reduced->gestureWeight == 0, "reduced motion");
            n.sync(p, true, false, true, 1);
            check(!n.gesture(bank, 1, false), "focus suspension");
            SDL_Delay(80);
            n.sync(p, true, true, true, 1);
            check(n.gesture(bank, 1, false).has_value(), "resume");
            n.sync(p, true, true, true, 0);
            check(!n.gesture(bank, 1, false), "muted");
            n.sync(p, true, true, true, 1);
            check(n.gesture(bank, 1, false).has_value(), "unmute");
            auto req = p.dismiss(false);
            check(req.has_value(), "ticket");
            n.manualAdvance(p);
            check(!n.gesture(bank, 1, false) && p.waiting(), "interrupt ticket intact");
            check(p.resolved(req->ticket), "resolve");
            p.apply(TutorialView{"basic.introduction", "default", "en", "Text", true});
            untilGesture(n, p, bank);
            SDL_Delay(180);
            n.sync(p, true, true, true, 1);
            auto en = n.gesture(bank, 1, false);
            check(en && en->clip == "Explain" && en->gestureWeight > 0, "English timed gesture");
            n.sync(p, false, true, true, 1);
            check(!n.gesture(bank, 1, false), "hidden");
            p.apply(TutorialView{"missing.id", "default", "en", "Text", true});
            for (int i = 0; i < 100; ++i) {
                n.sync(p, true, true, true, 1);
                SDL_Delay(5);
            }
            check(!n.gesture(bank, 1, false), "missing voice");
            n.close();
            check(!n.gesture(bank, 1, false), "closed");
        }
        SDL_Quit();
        std::cout << "narrator gesture observation passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
