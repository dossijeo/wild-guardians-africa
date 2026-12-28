#define SDL_MAIN_HANDLED
#include "selection.h"
#include "stream.h"
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <array>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <limits>
#include <stdexcept>
#include <string>

using namespace wild::geometry;
namespace {
void check(bool good, const char *what) {
    if (!good) throw std::runtime_error(std::string(what) + ": " + SDL_GetError());
}

void verifyStreaming(SDL_GPUDevice *gpu) {
    struct Asset { PageSource source; uint32_t base = 1; };
    std::array<Asset, 2> assets;
    for (auto &asset : assets) {
        auto &source = asset.source;
        source.vertices = 4;
        source.generated = {0,1,2,2,3,0,0,1,2};
        auto &d = source.directory;
        d.pages = {{{1,1},{6,3},true}, {{0,1},{0,6},false}};
        d.records = {{{},{},{},0,.1f,0,6}, {{},{},{},.1f,std::numeric_limits<float>::max(),6,3}};
        d.refinement = {UINT32_MAX,1};
        d.validate(9,2);
    }
    const auto &sizes = assets[0].source.directory.prefixes;
    const auto fixed = 2*sizes[1].bytes, budget = fixed + sizes[2].bytes;
    BackgroundJob<void> lane;
    Stream stream;
    auto open = [&](BackgroundJob<void> *worker = nullptr) {
        stream.open(gpu, assets, std::array<Asset, 0>{}, fixed, worker);
    };
    auto focus = [&](size_t i) {
        const auto start = SDL_GetTicks();
        do {
            stream.want(i, 100.f);
            stream.want(1-i, 20.f);
            stream.update(budget);
            const auto &s = stream.statistics();
            check(s.detailBytes + s.reservedBytes <= budget-fixed, "page reservation");
            if (!s.pending) return;
            SDL_Delay(1);
        } while (SDL_GetTicks()-start < 5000);
        check(false, "stream deadline");
    };
    open();
    for (size_t i : {0,1,0}) {
        focus(i);
        check(stream.indices(i) && stream.records(i) && stream.pages(i) == 2, "resident detail");
        check(!stream.indices(1-i) && stream.pages(1-i) == 1, "eviction");
    }
    stream.trim();
    stream.want(1,100.f);
    stream.update(budget);
    check(!stream.statistics().detailBytes && !stream.statistics().pending, "pressure cooldown");
    open();
    stream.want(1,100.f);
    stream.update(budget);
    stream.clear(); // cancel or retire a request during scene change
    auto threadId = [&] {
        std::thread::id id;
        lane.dispatch(std::packaged_task<void()>([&] { id = std::this_thread::get_id(); })).get();
        return id;
    };
    const auto recordingThread = threadId();
    for (size_t i : {0,1,0,1,0}) {
        open(&lane);
        focus(i);
        check(stream.pages(i) == 2 && !stream.statistics().errors, "device worker reload");
        check(threadId() == recordingThread, "worker available between transfers");
        stream.want(1-i, 100.f);
        stream.update(budget);
        check(stream.statistics().pending, "scene change with pending transfer");
        stream.clear();
        check(!stream.statistics().pending && !stream.statistics().reservedBytes,
              "closed scene retains no transfer");
    }
    // Discard a queued request before the device worker can record it.
    open(&lane);
    std::promise<void> entered, resume;
    auto blocked = lane.dispatch(std::packaged_task<void()>([&] {
        entered.set_value();
        resume.get_future().wait();
    }));
    entered.get_future().wait();
    stream.want(0,100.f);
    stream.update(budget);
    lane.cancel();
    resume.set_value();
    blocked.get();
    focus(0);
    check(stream.statistics().errors == 1 && stream.pages(0) == 1 && !stream.statistics().reservedBytes,
          "discarded worker request keeps root");
    stream.clear();
    lane.shutdown();
    open(&lane);
    focus(0);
    check(stream.statistics().errors == 1 && stream.pages(0) == 1 && !stream.statistics().reservedBytes,
          "stopped worker rejects new request");
    assets[0].source.generated.resize(3);
    open();
    focus(0);
    check(stream.statistics().errors == 1 && stream.pages(0) == 1, "damaged detail keeps root");
}

// Readback and synchronization are confined to this validation executable.
void verify(SDL_GPUDevice *gpu, SDL_GPUShaderFormat format, const char *path) {
    std::ifstream file(path, std::ios::binary);
    std::vector<Uint8> code((std::istreambuf_iterator<char>(file)), {});
    Selection selector;
    check(!code.empty(), "missing selector artifact");
    if (format == SDL_GPU_SHADERFORMAT_MSL) code.push_back(0);
    check(selector.init(gpu, format, code.data(), code.size(), "selectCS"), "pipeline");
    constexpr float terminal = std::numeric_limits<float>::max();
    const Sphere bounds{0,0,.5f,.05f};
    const Meshlet clusters[] = {
        {bounds, {}, bounds, 0, .1f, 0, 6}, {bounds, bounds, bounds, .1f, terminal, 6, 3},
        {{5,0,.5f,.05f}, {}, bounds, 0, terminal, 9, 3}};
    using Instance = std::array<float, 8>;
    Instance instances[260]{};
    for (unsigned i = 0; i < 260; ++i)
        instances[i] = {i%3 == 0 ? 2.f : 0.f, 0, 0, 1, 0, 0, 1, 0};
    auto input = [&](Uint32 bytes) {
        SDL_GPUBufferCreateInfo info{};
        info.usage = SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ;
        info.size = bytes;
        return SDL_CreateGPUBuffer(gpu, &info);
    };
    SDL_GPUBuffer *geometry = input(sizeof(clusters)), *objects = input(sizeof(instances));
    SDL_GPUTransferBufferCreateInfo ti{};
    ti.usage = SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD;
    ti.size = sizeof(clusters) + sizeof(instances);
    auto *upload = SDL_CreateGPUTransferBuffer(gpu, &ti);
    ti.usage = SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD;
    auto *download = SDL_CreateGPUTransferBuffer(gpu, &ti);
    check(upload && download && geometry && objects, "buffers");
    auto *source = static_cast<Uint8 *>(SDL_MapGPUTransferBuffer(gpu, upload, false));
    check(source, "map upload");
    std::memcpy(source, clusters, sizeof(clusters));
    std::memcpy(source+sizeof(clusters), instances, sizeof(instances));
    SDL_UnmapGPUTransferBuffer(gpu, upload);
    auto *cmd = SDL_AcquireGPUCommandBuffer(gpu);
    check(cmd, "upload command");
    auto *copy = SDL_BeginGPUCopyPass(cmd);
    check(copy, "upload pass");
    SDL_GPUTransferBufferLocation src{upload,0};
    SDL_GPUBufferRegion dst{geometry,0,sizeof(clusters)};
    SDL_UploadToGPUBuffer(copy,&src,&dst,false);
    src.offset = sizeof(clusters);
    dst = {objects,0,sizeof(instances)};
    SDL_UploadToGPUBuffer(copy,&src,&dst,false);
    SDL_EndGPUCopyPass(copy);
    check(SDL_SubmitGPUCommandBuffer(cmd), "upload submit");

    const float identity[] = {1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1};
    for (bool nearView : {true,false,true}) {
        auto view = View::perspective(identity,0,0,nearView ? 0.f : -50.f,100,1);
        check(view.intersects({0,0,0,0}) && view.intersects({1.25f,0,.5f,.25f}) &&
              view.intersects({0,0,-.25f,.25f}), "retain tangent bounds");
        check(!view.intersects({0,0,-.26f,.25f}) && !view.intersects({0,0,1.26f,.25f}) &&
              !view.intersects({-1.26f,0,0,.25f}) && !view.intersects({0,1.26f,0,.25f}),
              "reject outside clip volume");
        std::vector<Batch> batches{{{0,3},{}}, {{0,2},{1,2}}, {{0,2},{1,259}}};
        cmd = SDL_AcquireGPUCommandBuffer(gpu);
        check(cmd, "selection command");
        check(!selector.record(cmd,view,geometry,objects,batches,16), "scratch cap");
        SDL_ClearError();
        check(selector.record(cmd,view,geometry,objects,batches,4096), "selection");
        copy = SDL_BeginGPUCopyPass(cmd);
        check(copy, "download pass");
        using Draw = SDL_GPUIndexedIndirectDrawCommand;
        Draw draws[9]{};
        Uint32 ids[522]{};
        SDL_GPUBufferRegion from{selector.indirectBuffer(),0,sizeof(draws)};
        SDL_GPUTransferBufferLocation to{download,0};
        SDL_DownloadFromGPUBuffer(copy,&from,&to);
        from = {selector.instanceIndices(),0,sizeof(ids)};
        to.offset = sizeof(draws);
        SDL_DownloadFromGPUBuffer(copy,&from,&to);
        SDL_EndGPUCopyPass(copy);
        check(SDL_SubmitGPUCommandBuffer(cmd) && SDL_WaitForGPUIdle(gpu), "readback");
        auto *result = static_cast<Uint8 *>(SDL_MapGPUTransferBuffer(gpu,download,false));
        check(result, "map download");
        std::memcpy(draws,result,sizeof(draws));
        std::memcpy(ids,result+sizeof(draws),sizeof(ids));
        SDL_UnmapGPUTransferBuffer(gpu,download);
        unsigned active = nearView ? 0 : 1;
        check(draws[active].num_instances == 1 && draws[1-active].num_instances == 0 &&
              draws[2].num_instances == 0, "projected error or frustum");
        check(draws[3+active].num_instances == 2 && draws[4-active].num_instances == 0 &&
              ids[active*2] == 1 && ids[active*2+1] == 2, "small batch");
        for (unsigned t = 0; t < 2; ++t) {
            auto &draw = draws[5+2*active+t];
            check(draw.first_instance == 4+active*259+t*256 && draw.first_index == active*6 &&
                  draw.num_indices == (nearView ? 6u : 3u) && draw.vertex_offset == 0 &&
                  draws[5+2*(1-active)+t].num_instances == 0, "draw layout");
            unsigned count = 0;
            for (unsigned i = 1+t*256; i < (t ? 260u : 257u); ++i)
                if (i%3) check(ids[draw.first_instance+count++] == i, "stable instance order");
            check(count == draw.num_instances, "tile tail");
        }
    }
    SDL_ReleaseGPUTransferBuffer(gpu,upload);
    SDL_ReleaseGPUTransferBuffer(gpu,download);
    SDL_ReleaseGPUBuffer(gpu,geometry);
    SDL_ReleaseGPUBuffer(gpu,objects);
}
} // namespace

int main(int argc, char **argv) {
    if (argc != 3) return 2;
    SDL_SetMainReady();
    SDL_GPUDevice *gpu = nullptr;
    int status = 1;
    try {
        check(SDL_Init(SDL_INIT_VIDEO), "SDL");
        const std::string driver = argv[1];
        auto format = driver == "vulkan" ? SDL_GPU_SHADERFORMAT_SPIRV :
                      driver == "metal" ? SDL_GPU_SHADERFORMAT_MSL : SDL_GPU_SHADERFORMAT_DXBC;
        gpu = SDL_CreateGPUDevice(format,false,argv[1]);
        check(gpu, "device");
        verify(gpu, format, argv[2]);
        verifyStreaming(gpu);
        std::printf("PASS %s geometry selection, culling, compact indices, indirect arguments, streaming\n",argv[1]);
        status = 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr,"%s\n",e.what());
    }
    if (gpu) SDL_DestroyGPUDevice(gpu);
    SDL_Quit();
    return status;
}
