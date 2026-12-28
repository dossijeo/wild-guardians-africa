#pragma once
#include "profile.h"
#include "background-job.h"

class CampaignLoader : public BackgroundJob<std::unique_ptr<PendingCampaign>> {
    using Draft = std::unique_ptr<PendingCampaign>;

  public:
    enum class Source { New, Village, Slot, Import };
    void request(Profile profile, Source source, int biome, int culture, std::string slot,
                 std::filesystem::path file = {}) {
        start(Task([=]() -> Draft {
            if (source == Source::New || source == Source::Village)
                return profile.prepareStart(biome, culture, source == Source::Village);
            if (source == Source::Import)
                return profile.prepareImport(file);
            return std::make_unique<PendingCampaign>(profile.load(slot));
        }));
    }
};
