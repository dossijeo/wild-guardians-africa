#pragma once
#include <SDL3/SDL.h>

// One optional controller for the same confirm action as Enter and Space.
class FieldGamepad {
    SDL_Gamepad *pad=nullptr;
    bool enabled=false;
public:
    FieldGamepad() : enabled(SDL_InitSubSystem(SDL_INIT_GAMEPAD)) {}
    FieldGamepad(const FieldGamepad &)=delete;
    ~FieldGamepad() {
        if (pad) SDL_CloseGamepad(pad);
        if (enabled) SDL_QuitSubSystem(SDL_INIT_GAMEPAD);
    }
    void device(SDL_Event &e) {
        if (!enabled) return;
        if (e.type==SDL_EVENT_GAMEPAD_ADDED && !pad) pad=SDL_OpenGamepad(e.gdevice.which);
        if (e.type==SDL_EVENT_GAMEPAD_REMOVED && pad && SDL_GetGamepadID(pad)==e.gdevice.which) {
            SDL_CloseGamepad(pad);
            pad=nullptr;
            e.type=SDL_EVENT_GAMEPAD_BUTTON_UP;
            e.gbutton.button=SDL_GAMEPAD_BUTTON_SOUTH;
        }
    }
};
