#include "../session-clock.h"
#include <emscripten/emscripten.h>

// Session scheduling is independent of the canvas, requestAnimationFrame and GPU resources.
extern "C" {
EMSCRIPTEN_KEEPALIVE SessionClock *wildClockOpen() { return new SessionClock(); }
EMSCRIPTEN_KEEPALIVE void wildClockClose(SessionClock *clock) { delete clock; }
EMSCRIPTEN_KEEPALIVE void wildClockFrame(SessionClock *clock, double dt, int pause, int speed) {
    clock->frame(dt);
    clock->setPaused(pause != 0);
    clock->setSpeed(speed);
}
EMSCRIPTEN_KEEPALIVE double wildClockTake(SessionClock *clock) { return clock->take().seconds; }
EMSCRIPTEN_KEEPALIVE void wildClockConfirm(SessionClock *clock, double seconds) {
    clock->completeAdvance(seconds);
}
EMSCRIPTEN_KEEPALIVE void wildClockResume(SessionClock *clock) { clock->resumeBoundary(); }
EMSCRIPTEN_KEEPALIVE void wildClockDiscard(SessionClock *clock) { clock->discardUnspentTime(); }
}
