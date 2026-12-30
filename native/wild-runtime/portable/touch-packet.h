#pragma once
#include <SDL3/SDL_events.h>
namespace wild::engine {
// SDL's Android backend emits a separate FINGER_MOTION per moving contact.
// A poll boundary can fall between them. Only hold the first move of an
// explicitly marked two-pointer packet. Never wait for a stationary finger.
class TouchPacket {
    SDL_Event first{};
    bool packet = false, delayed = false;
    template<class Emit> void drain(Emit emit) {
        if (first.type) emit(first);
        first.type = 0;
        packet = delayed = false;
    }
  public:
    template<class Emit>
    bool handle(const SDL_Event &event, Uint32 marker, Emit emit) {
        if (marker && event.type == marker) {
            drain(emit);
            packet = event.user.code == 1;
            return true;
        }
        if (!packet) return false;
        if (event.type == SDL_EVENT_FINGER_MOTION && !first.type) {
            first = event;
            return true;
        }
        // Deliver the pair in order. Never let a release, focus change or
        // unrelated event overtake a pending position.
        drain(emit);
        return false;
    }
    template<class Emit> void endPoll(Emit emit) {
        // If a marker was dropped in a full queue, recover on the next poll.
        if (delayed) drain(emit);
        else delayed = first.type != 0;
    }
};
}
