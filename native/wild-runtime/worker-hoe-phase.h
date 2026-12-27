#pragma once
namespace wild::acting {
inline float hoePhaseAtFrame(float frame, unsigned &stroke) noexcept {
    constexpr unsigned strikes[] = {6, 20, 34, 47, 61, 75};
    if (frame < 6) frame += 69;
    stroke = 0;
    while (stroke < 4 && frame >= strikes[stroke+1]) ++stroke;
    return (frame-strikes[stroke]) / (strikes[stroke+1]-strikes[stroke]);
}
} // namespace wild::acting
