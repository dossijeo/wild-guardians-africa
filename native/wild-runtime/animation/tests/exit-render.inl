// Use the last recovery frame as the baseline, without resetting the renderer.
void captureExit(Resources &r, const WorldFrame &frame, const WorldCamera &camera, WorldActor actor,
                 const wild::animation::MotionAsset &asset, const wild::animation::SupportAsset &support,
                 const wild::motion::PoseView &pose, wild::animation::Surface surface, void *context,
                 const std::vector<uint8_t> &bare, const std::vector<uint8_t> &recovered,
                 const fs::path &folder) {
    std::array<std::vector<uint8_t>, 4> images;
    std::vector<uint8_t> repeat;
    const std::array<const char *, 4> labels{"enter", "half", "end", "ordinary"};
    std::size_t next = 0;
    std::uint64_t last = 0;
    wild::animation::streamExit(
        asset, support, pose, surface, context,
        [&](const char *label, const wild::motion::PaletteFrame &row) {
            if (next >= labels.size() || std::strcmp(label, labels[next]) || row.sequence != last + 1 ||
                !wild::motion::projectPalette(row, last, &actor, 1) || !actor.bones.empty())
                throw std::runtime_error("Invalid exit projection");
            last = row.sequence;
            auto draw = [&](std::vector<uint8_t> &image) {
                if (!r.renderer.update({actor}, frame.night) || r.renderer.assetWarning() ||
                    !capture(r, camera, image, 0.f, row.batch))
                    throw std::runtime_error("Exit capture failed for " + asset.species);
            };
            draw(images[next]);
            if (next == 1)
                draw(repeat);
            ++next;
        });
    if (next != images.size())
        throw std::runtime_error("Incomplete exit stream");
    wild::animation::checkExitImages(asset.species, bare, recovered, images, repeat);
    for (std::size_t i = 0; i < images.size(); ++i)
        if (!saveParityPng(folder, asset.species + "-exit-" + labels[i] + ".png", images[i]))
            throw std::runtime_error("Exit PNG failed");
}
