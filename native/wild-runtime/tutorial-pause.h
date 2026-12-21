#pragma once
#include <string>
#include <vector>

struct TutorialPauseState {
    bool hiring = false, guide = false, other = false, terminal = false;
    bool blocksAdvance() const { return hiring || guide || other || terminal; }
};
inline TutorialPauseState tutorialPauseState(const std::vector<std::string> &pauses, bool terminal) {
    TutorialPauseState state;
    state.terminal = terminal;
    for (const auto &reason : pauses) {
        if (reason == "hiring")
            state.hiring = true;
        else if (reason == "tutorial-action" || reason == "tutorial-reading" || reason == "intro")
            state.guide = true;
        else
            state.other = true;
    }
    return state;
}
