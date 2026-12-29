#ifdef NDEBUG
#undef NDEBUG
#endif
#include "world-upload-draft.h"
#include "world-upload-sources.h"
#include <cassert>
#include <iostream>
#include <vector>
struct Fake final : UploadDriver {
    struct Transfer {
        std::vector<uint8_t> data;
        explicit Transfer(size_t n) : data(n) {}
    };
    std::vector<bool *> fences;
    unsigned submissions = 0, releases = 0;
    bool failCreate = false, failSubmit = false;
    void *createTransfer(uint32_t n) override { return failCreate ? nullptr : new Transfer(n); }
    uint8_t *map(void *p) override { return static_cast<Transfer *>(p)->data.data(); }
    void unmap(void *) override {}
    void releaseTransfer(void *p) override {
        ++releases;
        delete static_cast<Transfer *>(p);
    }
    void *acquire() override { return this; }
    void *beginCopy(void *) override { return this; }
    void upload(void *, void *, void *, const UploadSlice &, const UploadItem &) override {}
    void endCopy(void *) override {}
    void cancelCommand(void *) override {}
    void *submit(void *) override {
        ++submissions;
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
    std::string error() const override { return "mock failure"; }
    void signal() {
        for (auto p : fences)
            *p = true;
    }
};
struct End final : WorldUploadFinish {
    bool submitted = false, complete = false;
    unsigned calls = 0, releases = 0;
    Start result = Start::Submitted;
    Start submit() override {
        ++calls;
        submitted = result == Start::Submitted;
        return result;
    }
    bool signaled() override { return complete; }
    void releaseFence() override {
        assert(submitted);
        submitted = false;
        ++releases;
    }
    std::string error() const override { return "final failed"; }
};
using S = WorldUploadDraft::State;
int main() {
    // Mips share one allocation. Even a single tail texel needs 16 bytes.
    {
        int target = 0;
        std::vector<WorldUploadPayload> chain;
        std::vector<uint8_t> data(80);
        auto start = data.data();
        addWorldTexture(chain, std::move(data), 8, 4, &target, true);
        assert(chain.size() == 4);
        size_t offset = 0;
        for (size_t i = 0; i < chain.size(); ++i) {
            auto &mip = chain[i];
            assert(mip.item.mip == i && mip.item.kind == UploadItem::Kind::Blocks);
            assert(mip.keepAlive == chain.front().keepAlive && mip.bytes == start + offset);
            offset += mip.size;
        }
        assert(offset == 80);
        bool rejected = false;
        try {
            addWorldTexture(chain, std::vector<uint8_t>(79), 8, 4, &target, true);
        } catch (const std::invalid_argument &) { rejected = true; }
        assert(rejected && chain.size() == 4);
        UploadPlan plan({UploadItem::blocks(128, 12, 0)});
        for (unsigned j = 0; j < 3; ++j) {
            auto batch = plan.next(512);
            assert(batch.slices.size() == 1 && batch.done == (j == 2));
            const auto &s = batch.slices.front();
            assert(s.firstRow == j && s.rows == 1 && s.rowBytes == 512 && s.sourceOffset == j * 512);
        }
    }
    // Vulkan accepts partial blocks at the texture boundary. A split
    // transfer must still start at a whole block row for every mip.
    for (uint32_t k : {5u, 6u}) {
        int target = 0;
        const wild::texture::Level image{1024, 1024, k};
        std::vector<WorldUploadPayload> chain;
        addWorldTexture(chain, std::vector<uint8_t>(image.chain()), 1024, 1024, &target, true, k);
        assert(chain.size() == image.levels() && chain.back().size == 16);
        auto level = image;
        for (const auto &p : chain) {
            assert(p.size == level.bytes() && p.item.rowBytes() == level.row());
            assert(p.item.rows() == level.rows() && p.item.block == k);
            UploadPlan plan({p.item});
            uint64_t cursor = 0;
            for (;;) {
                auto batch = plan.next(8192);
                for (auto &slice : batch.slices) {
                    assert(slice.sourceOffset == cursor && slice.rowPitch % 256 == 0);
                    cursor += uint64_t(slice.rows) * slice.rowBytes;
                }
                if (batch.done) break;
            }
            assert(cursor == p.size);
            level = level.next();
        }
        chain.clear();
        addWorldTexture(chain, std::vector<uint8_t>(image.bytes()), 1024, 1024, &target, true, k, true);
        assert(chain.size() == 1 && chain.front().size == image.bytes());
    }
    Fake gpu;
    End end;
    auto data = std::make_shared<std::vector<uint8_t>>(4096, 42);
    std::weak_ptr<std::vector<uint8_t>> weak = data;
    WorldUploadPayload source{UploadItem::buffer(data->size()), data->data(), data->size(), &gpu, data};
    {
        WorldUploadDraft draft(gpu, end, {source});
        data.reset();
        source.keepAlive.reset();
        assert(!weak.expired());
        assert(draft.poll(0) == S::Uploading && gpu.submissions == 0);
        assert(draft.poll(1024) == S::Uploading);
        assert(draft.poll(1024) == S::Uploading);
        const auto n = gpu.submissions;
        assert(draft.poll(1024) == S::Uploading && gpu.submissions == n);
        while (draft.state() == S::Uploading) {
            gpu.signal();
            draft.poll(1024);
        }
        assert(draft.state() == S::AwaitFinal && end.calls == 0);
        assert(draft.poll(0) == S::AwaitFinal && end.calls == 0);
        assert(draft.poll(1024) == S::Finalizing && end.calls == 1);
        assert(draft.poll(1024) == S::Finalizing);
        end.complete = true;
        assert(draft.poll(1024) == S::Ready && end.releases == 1 && !weak.expired());
    }
    assert(weak.expired());
    auto next = std::make_shared<std::vector<uint8_t>>(4096, 7);
    WorldUploadPayload p{UploadItem::buffer(next->size()), next->data(), next->size(), &gpu, next};
    {
        End finish;
        WorldUploadDraft draft(gpu, finish, {p});
        assert(draft.poll(1024) == S::Uploading);
        const auto n = gpu.submissions;
        draft.cancel();
        assert(draft.poll(1024) == S::Cancelling && gpu.submissions == n);
        gpu.signal();
        assert(draft.poll(1024) == S::Cancelled && finish.calls == 0);
    }
    {
        End finish;
        WorldUploadDraft draft(gpu, finish, {p});
        while (draft.state() == S::Uploading) {
            gpu.signal();
            draft.poll(4096);
        }
        assert(draft.poll(4096) == S::Finalizing);
        draft.cancel();
        assert(draft.poll(4096) == S::Cancelling);
        finish.complete = true;
        assert(draft.poll(4096) == S::Cancelled && finish.releases == 1);
    }
    {
        End finish;
        WorldUploadDraft draft(gpu, finish, {p});
        assert(draft.poll(1024) == S::Uploading);
        gpu.failCreate = true;
        assert(draft.poll(1024) == S::Cancelling);
        assert(draft.poll(1024) == S::Cancelling);
        gpu.signal();
        assert(draft.poll(1024) == S::Failed && !draft.error().empty());
        gpu.failCreate = false;
    }
    {
        Fake broken;
        End finish;
        broken.failSubmit = true;
        WorldUploadDraft draft(broken, finish, {p});
        assert(draft.poll(1024) == S::Uncertain && finish.calls == 0 && !draft.error().empty());
        draft.cancel();
        assert(draft.poll(1024) == S::Uncertain && finish.calls == 0);
    }
    for (const auto result : {WorldUploadFinish::Start::Failed, WorldUploadFinish::Start::Uncertain}) {
        End finish;
        finish.result = result;
        WorldUploadDraft draft(gpu, finish, {p});
        while (draft.state() == S::Uploading) {
            gpu.signal();
            draft.poll(4096);
        }
        assert(draft.poll(4096) == (result == WorldUploadFinish::Start::Failed ? S::Failed : S::Uncertain));
        assert(!draft.error().empty() && finish.releases == 0);
    }
    std::cout << "world upload lifecycle, ownership, final fence and cancellation OK\n";
}
