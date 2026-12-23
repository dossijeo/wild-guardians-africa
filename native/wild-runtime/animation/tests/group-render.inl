bool checkGroupRender(Resources &r, const WorldFrame &frame, const std::filesystem::path &packs,
                      const WorldCamera &close, const std::filesystem::path &dir) {
    try {
        if (!dir.empty() && (!std::filesystem::is_directory(dir) || !std::filesystem::is_empty(dir)))
            return fail("group capture directory must exist and be empty", dir.u8string());
        WorldCamera camera = close;
        camera.distance = 14.f;
        camera.yaw = 0.f;
        camera.pitch = .5f;
        camera.y -= .5f;
        std::vector<uint8_t> bare, repeat;
        std::array<std::vector<uint8_t>, 5> images;
        std::array<std::vector<uint8_t>, 3> omitted;
        if (!r.renderer.update({}, frame.night) || !capture(r, camera, bare, 0.f))
            return fail("group bare capture", r.renderer.error);
        // Reverse actor order relative to GroupSource insertion order.
        std::vector<WorldActor> actors(3);
        const char *models[] = {"hyena", "lion", "warthog"};
        for (std::size_t i = 0; i < actors.size(); ++i) {
            actors[i].id = std::string("group-") + models[i];
            actors[i].model = models[i];
            actors[i].motionId = 73 - i;
            actors[i].yaw = 0;
            actors[i].scale = 1;
        }
        const char *labels[] = {"start", "fall", "reimpact", "moving", "end"};
        std::size_t index = 0;
        std::uint64_t previous = 0;
        wild::animation::streamGroup(
            packs, frame, close.x, close.z, [&](const char *label, const wild::motion::PaletteFrame &row) {
                if (index >= images.size() || !label || std::strcmp(label, labels[index]) != 0 ||
                    !row.batch || row.batch->size() != 3 || row.sequence <= previous)
                    throw std::runtime_error("Invalid group stream frame");
                if (!wild::motion::projectPalette(row, previous, actors.data(), actors.size()))
                    throw std::runtime_error("Group projection failed");
                previous = row.sequence;
                if (!r.renderer.update(actors, frame.night) || r.renderer.assetWarning() ||
                    r.renderer.pendingActors() || !capture(r, camera, images[index], 0.f, row.batch))
                    throw std::runtime_error("Group capture failed or model not resident");
                if (index == 1) {
                    for (std::size_t skip = 0; skip < actors.size(); ++skip) {
                        std::vector<WorldActor> subset;
                        subset.reserve(2);
                        for (std::size_t i = 0; i < actors.size(); ++i)
                            if (i != skip)
                                subset.push_back(actors[i]);
                        if (!r.renderer.update(subset, frame.night) || r.renderer.pendingActors() ||
                            !capture(r, camera, omitted[actors.size() - 1 - skip], 0.f, row.batch))
                            throw std::runtime_error("Group omission capture failed");
                    }
                }
                if (index == 3 && (!r.renderer.update(actors, frame.night) || r.renderer.pendingActors() ||
                                   !capture(r, camera, repeat, 0.f, row.batch)))
                    throw std::runtime_error("Group repeat capture failed");
                ++index;
            });
        if (index != images.size())
            return fail("incomplete group stream");
        wild::animation::checkGroupImages(bare, images, omitted, repeat);
        if (!dir.empty())
            for (std::size_t i = 0; i < images.size(); ++i)
                if (!saveParityPng(dir, std::string("group-") + labels[i] + ".png", images[i]))
                    return false;
        return true;
    } catch (const std::exception &error) {
        return fail("group render", error.what());
    }
}
