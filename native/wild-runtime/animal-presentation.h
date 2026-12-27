#pragma once
#include "beast-links.h"
#include "animal-publication.h"

namespace wild::render {
struct AnimalFrame {
    const motion::SampleRows *rows;
    const motion::PaletteBatch *source;
    const motion::PaletteBatch *display;
    bool complete;
};

// Only the unmodified source can feed impact playback. The display may borrow
// an alternate, short-lived palette until the next sample on this surface.
template<class Bank, class Surface>
AnimalFrame sampleAnimals(motion::AnimalDraw &draw, acting::BeastLinks &links, Bank &bank,
                          const Surface &surface, const std::vector<WorldActor> &actors,
                          const std::vector<motion::LiveHit> &hits, double elapsed, bool blend,
                          const motion::ActorPalette *physical = nullptr, size_t count = 0) {
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    const auto priorExits = draw.exits.draws;
#endif
    const bool complete = draw.prepare(bank, surface, actors, hits, elapsed, physical, count);
#if defined(WILD_RAID_VIEW_TEST) || defined(WILD_CAMPAIGN_FRAMES)
    // An exit from physical control owns its entire frame, even without a hit.
    blend = blend && priorExits == draw.exits.draws;
#endif
    const auto *source = draw.batch();
    const auto *display = links.present(bank, surface, actors, source, hits, physical, count, elapsed, blend);
    return {draw.rows(), source, display, complete};
}
} // namespace wild::render
