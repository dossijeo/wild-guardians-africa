#include "upload-stager-sdl.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

static void require(bool ok, const char *what) {
    if (!ok)
        throw std::runtime_error(std::string(what) + ": " + SDL_GetError());
}

// Observer delegates every GPU operation to SDL. The optional gate delays only
// observation of a fence; it never claims that hardware is still executing.
struct TrackingDriver final : UploadDriver {
    SDLUploadDriver real;
    std::unordered_set<void *> live, submitted, retirable;
    std::unordered_map<void *, void *> owners;
    void *current = nullptr;
    bool holdCompletion = false, violation = false;
    unsigned batches = 0, retired = 0;
    explicit TrackingDriver(SDL_GPUDevice *d) : real(d) {}
    void *createTransfer(uint32_t n) override {
        auto p = real.createTransfer(n);
        if (p) {
            if (!live.insert(p).second)
                violation = true;
            current = p;
        }
        return p;
    }
    uint8_t *map(void *p) override { return real.map(p); }
    void unmap(void *p) override { real.unmap(p); }
    void releaseTransfer(void *p) override {
        if (submitted.count(p) && !retirable.count(p))
            violation = true;
        submitted.erase(p);
        retirable.erase(p);
        if (!live.erase(p))
            violation = true;
        real.releaseTransfer(p);
        ++retired;
    }
    void *acquire() override { return real.acquire(); }
    void *beginCopy(void *p) override { return real.beginCopy(p); }
    void upload(void *p, void *t, void *dst, const UploadSlice &s, const UploadItem &i) override {
        real.upload(p, t, dst, s, i);
    }
    void endCopy(void *p) override { real.endCopy(p); }
    void cancelCommand(void *p) override { real.cancelCommand(p); }
    void *submit(void *p) override {
        auto f = real.submit(p);
        if (f) {
            owners[f] = current;
            submitted.insert(current);
            ++batches;
        }
        current = nullptr;
        return f;
    }
    bool signaled(void *f) override {
        if (holdCompletion)
            return false;
        bool done = real.signaled(f);
        if (done) {
            auto it = owners.find(f);
            if (it == owners.end())
                violation = true;
            else
                retirable.insert(it->second);
        }
        return done;
    }
    void releaseFence(void *f) override {
        if (!owners.erase(f))
            violation = true;
        real.releaseFence(f);
    }
    std::string error() const override { return real.error(); }
};

struct Resources {
    SDL_GPUDevice *device = nullptr;
    SDL_GPUBuffer *buffer = nullptr;
    SDL_GPUTexture *texture = nullptr;
    SDL_GPUTransferBuffer *readback = nullptr;
    SDL_GPUFence *fence = nullptr;
    ~Resources() {
        if (device) {
            if (fence)
                SDL_ReleaseGPUFence(device, fence);
            if (readback)
                SDL_ReleaseGPUTransferBuffer(device, readback);
            if (texture)
                SDL_ReleaseGPUTexture(device, texture);
            if (buffer)
                SDL_ReleaseGPUBuffer(device, buffer);
            SDL_DestroyGPUDevice(device);
        }
        SDL_Quit();
    }
};
static void waitFence(SDL_GPUDevice *device, SDL_GPUFence *fence) {
    const Uint64 until = SDL_GetTicks() + 10000;
    while (!SDL_QueryGPUFence(device, fence)) {
        require(SDL_GetTicks() < until, "readback fence timeout");
        SDL_Delay(1);
    }
}
int main() {
    Resources r;
    try {
        require(SDL_Init(SDL_INIT_VIDEO), "SDL_Init");
        r.device = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_DXBC, false, "direct3d12");
        require(r.device, "D3D12 device");
        const char *backend = SDL_GetGPUDeviceDriver(r.device);
        require(backend && std::string(backend) == "direct3d12", "D3D12 backend");
        constexpr Uint32 bufferSize = 8192, w = 65, h = 19, pitch = 512, readSize = bufferSize + pitch * h;
        SDL_GPUBufferCreateInfo b{};
        b.usage = SDL_GPU_BUFFERUSAGE_VERTEX;
        b.size = bufferSize;
        r.buffer = SDL_CreateGPUBuffer(r.device, &b);
        require(r.buffer, "buffer");
        SDL_GPUTextureCreateInfo t{};
        t.type = SDL_GPU_TEXTURETYPE_2D;
        t.format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
        t.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER;
        t.width = w;
        t.height = h;
        t.layer_count_or_depth = 1;
        t.num_levels = 1;
        t.sample_count = SDL_GPU_SAMPLECOUNT_1;
        r.texture = SDL_CreateGPUTexture(r.device, &t);
        require(r.texture, "texture");
        std::vector<uint8_t> bytes(bufferSize), pixels(w * h * 4);
        for (size_t i = 0; i < bytes.size(); i++)
            bytes[i] = uint8_t((i * 37 + 11) % 251);
        for (size_t i = 0; i < pixels.size(); i++)
            pixels[i] = uint8_t((i * 73 + 19) % 253);
        TrackingDriver driver(r.device);
        {
            UploadStager stage(driver, 2);
            stage.start({{UploadItem::buffer(bytes.size()), bytes.data(), bytes.size(), r.buffer},
                         {UploadItem::rgba(w, h), pixels.data(), pixels.size(), r.texture}});
            const Uint64 until = SDL_GetTicks() + 10000;
            while (stage.state() != UploadStager::State::Ready) {
                if (!stage.pump(1024))
                    throw std::runtime_error(stage.error());
                require(SDL_GetTicks() < until, "upload timeout");
                SDL_Delay(1);
            }
            require(stage.retired() && !driver.violation && driver.live.empty() && driver.batches > 2,
                    "upload fences and multiple batches");
        }
        SDL_GPUTransferBufferCreateInfo rb{};
        rb.usage = SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD;
        rb.size = readSize;
        r.readback = SDL_CreateGPUTransferBuffer(r.device, &rb);
        require(r.readback, "readback allocation");
        SDL_GPUCommandBuffer *cmd = SDL_AcquireGPUCommandBuffer(r.device);
        require(cmd, "readback command");
        SDL_GPUCopyPass *pass = SDL_BeginGPUCopyPass(cmd);
        if (!pass) {
            SDL_CancelGPUCommandBuffer(cmd);
            throw std::runtime_error("readback copy pass");
        }
        SDL_GPUBufferRegion source{r.buffer, 0, bufferSize};
        SDL_GPUTransferBufferLocation dest{r.readback, 0};
        SDL_DownloadFromGPUBuffer(pass, &source, &dest);
        SDL_GPUTextureRegion texture{};
        texture.texture = r.texture;
        texture.w = w;
        texture.h = h;
        texture.d = 1;
        SDL_GPUTextureTransferInfo image{};
        image.transfer_buffer = r.readback;
        image.offset = bufferSize;
        image.pixels_per_row = pitch / 4;
        image.rows_per_layer = h;
        SDL_DownloadFromGPUTexture(pass, &texture, &image);
        SDL_EndGPUCopyPass(pass);
        r.fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cmd);
        require(r.fence, "readback submission");
        waitFence(r.device, r.fence);
        const auto *actual =
            static_cast<const uint8_t *>(SDL_MapGPUTransferBuffer(r.device, r.readback, false));
        require(actual, "readback map");
        bool equal = std::memcmp(actual, bytes.data(), bytes.size()) == 0;
        for (Uint32 y = 0; y < h; y++)
            equal =
                equal && std::memcmp(actual + bufferSize + y * pitch, pixels.data() + y * w * 4, w * 4) == 0;
        SDL_UnmapGPUTransferBuffer(r.device, r.readback);
        require(equal, "readback bytes");
        SDL_ReleaseGPUFence(r.device, r.fence);
        r.fence = nullptr;
        // Hold observation of the first real fence, cancel and verify no reuse or
        // release until observation resumes. The GPU itself may already be finished.
        {
            UploadStager stage(driver, 2);
            stage.start({{UploadItem::buffer(bytes.size()), bytes.data(), bytes.size(), r.buffer}});
            require(stage.pump(1024), "cancellation first batch");
            const auto sent = driver.batches, released = driver.retired;
            driver.holdCompletion = true;
            stage.cancel();
            stage.poll();
            require(stage.state() == UploadStager::State::Draining && driver.retired == released &&
                        driver.batches == sent,
                    "cancel retains in-flight allocations");
            require(stage.pump(1024) && driver.batches == sent, "cancel blocks new uploads");
            driver.holdCompletion = false;
            const Uint64 until = SDL_GetTicks() + 10000;
            while (stage.state() != UploadStager::State::Cancelled) {
                stage.poll();
                require(SDL_GetTicks() < until, "cancel retirement timeout");
                SDL_Delay(1);
            }
            require(stage.retired() && !driver.violation && driver.live.empty(), "cancel fence retirement");
        }
        std::printf("PASS backend=direct3d12 batches=%u retired=%u buffer=%u texture=%ux%u cancellation=OK\n",
                    driver.batches, driver.retired, bufferSize, w, h);
        return 0;
    } catch (const std::exception &error) {
        std::fprintf(stderr, "FAIL %s\n", error.what());
        return 1;
    }
}
