#pragma once
#include "layout.h"
#include <SDL3/SDL.h>

namespace wild::resource {
inline const char *basePath() {
    return snapshot() ? Mount::root : SDL_GetBasePath();
}
} // namespace wild::resource
