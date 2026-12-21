#ifdef NDEBUG
#undef NDEBUG
#endif
#include "upload-stager.h"
#include <cassert>
#include <iostream>
#include <vector>
struct Fake final : UploadDriver {
    struct Transfer {
        std::vector<uint8_t> bytes;
        explicit Transfer(size_t n) : bytes(n, 0xcc) {}
    };
    std::vector<bool *> fences;
    unsigned created = 0, released = 0, submitted = 0, canceled = 0;
    bool failSubmit = false;
    void *createTransfer(uint32_t n) override {
        ++created;
        return new Transfer(n);
    }
    uint8_t *map(void *p) override { return static_cast<Transfer *>(p)->bytes.data(); }
    void unmap(void *) override {}
    void releaseTransfer(void *p) override {
        ++released;
        delete static_cast<Transfer *>(p);
    }
    void *acquire() override { return this; }
    void *beginCopy(void *) override { return this; }
    void upload(void *, void *t, void *target, const UploadSlice &s, const UploadItem &) override {
        auto &src = static_cast<Transfer *>(t)->bytes;
        auto &dst = *static_cast<std::vector<uint8_t> *>(target);
        if (s.kind == UploadItem::Kind::Buffer)
            std::memcpy(dst.data() + s.destinationOffset, src.data() + s.transferOffset, s.transferBytes);
        else
            for (uint32_t y = 0; y < s.rows; y++)
                std::memcpy(dst.data() + s.sourceOffset + uint64_t(y) * s.rowBytes,
                            src.data() + s.transferOffset + uint64_t(y) * s.rowPitch, s.rowBytes);
    }
    void endCopy(void *) override {}
    void cancelCommand(void *) override { ++canceled; }
    void *submit(void *) override {
        ++submitted;
        if (failSubmit)
            return nullptr;
        auto p = new bool(false);
        fences.push_back(p);
        return p;
    }
    bool signaled(void *p) override { return *static_cast<bool *>(p); }
    void releaseFence(void *p) override {
        auto it = std::find(fences.begin(), fences.end(), p);
        assert(it != fences.end());
        fences.erase(it);
        delete static_cast<bool *>(p);
    }
    std::string error() const override { return "fake error"; }
    void signal() {
        for (auto p : fences)
            *p = true;
    }
};
int main() {
    Fake gpu;
    std::vector<uint8_t> source(65 * 13 * 4), image(source.size()), raw(2400), buffer(raw.size());
    for (size_t i = 0; i < source.size(); i++)
        source[i] = uint8_t(i * 17);
    for (size_t i = 0; i < raw.size(); i++)
        raw[i] = uint8_t(i * 23);
    {
        UploadStager stage(gpu, 2);
        stage.start({{UploadItem::rgba(65, 13), source.data(), source.size(), &image},
                     {UploadItem::buffer(raw.size()), raw.data(), raw.size(), &buffer}});
        assert(stage.pump(1024));
        assert(stage.pump(1024));
        assert(gpu.submitted == 2 && gpu.released == 0);
        assert(stage.pump(1024) && gpu.submitted == 2); // full ring does not allocate or block
        while (stage.state() != UploadStager::State::Ready) {
            gpu.signal();
            assert(stage.pump(1024));
        }
        assert(image == source && buffer == raw && stage.retired() && gpu.released == gpu.created);
    }
    {
        UploadStager stage(gpu);
        stage.start({{UploadItem::rgba(65, 13), source.data(), source.size(), &image}});
        assert(stage.pump(1024));
        const auto before = gpu.released;
        stage.cancel();
        assert(stage.state() == UploadStager::State::Draining);
        assert(stage.pump(1024) && gpu.released == before);
        gpu.signal();
        stage.poll();
        assert(stage.state() == UploadStager::State::Cancelled && stage.retired() &&
               gpu.released == before + 1);
    }
    {
        Fake broken;
        broken.failSubmit = true;
        UploadStager stage(broken);
        stage.start({{UploadItem::rgba(65, 13), source.data(), source.size(), &image}});
        assert(!stage.pump(1024) && stage.state() == UploadStager::State::Uncertain && !stage.retired());
        assert(stage.error().find("submit") != std::string::npos && broken.created == broken.released);
    }
    {
        Fake discarded;
        {
            UploadStager stage(discarded);
            stage.start({{UploadItem::rgba(65, 13), source.data(), source.size(), &image}});
            assert(stage.pump(1024));
        }
        assert(discarded.created == discarded.released && discarded.fences.empty());
    }
    std::cout << "batch parity, in-flight cap, cancellation, retirement and failed submit OK\n";
}
