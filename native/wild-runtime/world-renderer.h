#pragma once
#include <SDL3/SDL.h>
#include <memory>
#include <atomic>
#include <string>
#include <filesystem>
#include "world-frame.h"
#include "guide-flight.h"
#include "geometry/residency.h"

namespace wild::motion { class PaletteBatch; class SampleRows; }

// CPU-only draft. A BackgroundJob owns it until the window accepts or discards it.
struct WorldPreparedAssets;
struct CameraGeometry;
class SlotPhoto;
class GuardianGestureBank;
struct GuardianGestureSample;
#ifdef WILD_GUARDIAN_FACE_BANK
class GuardianFaceUnit;
struct GuardianFaceFrame;
#endif

template <class Draft> class BackgroundJob;

class WorldRenderer {
  public:
    WorldRenderer();
    ~WorldRenderer();
    WorldRenderer(const WorldRenderer &) = delete;
    WorldRenderer &operator=(const WorldRenderer &) = delete;
    // A device can supply distinct, dedicated actor and geometry workers to
    // retain recording thread identity across scenes. Release the renderer
    // before stopping either worker and destroying the device.
    bool init(SDL_GPUDevice *, SDL_GPUTextureFormat, BackgroundJob<void> *uploads = nullptr,
              BackgroundJob<void> *geometryUploads = nullptr);
    // Total world geometry bytes, excluding textures, instances and compute scratch.
    // A lower request is clamped to the non-evictable base.
    void geometryBudget(uint64_t bytes);
    static std::shared_ptr<CameraGeometry> cameraGeometry(const WorldFrame &);
    bool cameraReady();
    bool publishCamera(const WorldFrame &, std::shared_ptr<CameraGeometry>);
    void homeCamera();
    void trimGeometry();
    wild::geometry::StreamStats geometryStats() const;
    bool load(const WorldFrame &);
    static std::shared_ptr<WorldPreparedAssets> readAssets(const WorldFrame &, const std::filesystem::path &,
                                                            const std::shared_ptr<std::atomic_bool> &cancelled);
    static void cameraBounds(const WorldPreparedAssets &, wild::CameraObstacles &);
    bool load(const WorldFrame &, std::shared_ptr<WorldPreparedAssets>);
    enum class LoadStatus { Idle, Creating, Uploading, Finalizing, Ready, Cancelling, Cancelled, Failed, Uncertain };
    // Moves an exclusive draft on the render thread. A successful beginLoad
    // only plans resource creation. Publish the scene once pollLoad returns Ready.
    // After close/cancel keep polling, including in the menu, until retired.
    // pollLoad(0) only retires work. Uncertain requires tearing down the device.
    bool beginLoad(const WorldFrame &, std::shared_ptr<WorldPreparedAssets>);
    LoadStatus pollLoad(uint32_t byteBudget);
    void cancelLoad();
    // Pixel-space viewport for a presentation-only guide. Zero size hides it.
    void tutorialPortrait(float x, float y, float size, float seconds, wild::GuideMenuPose menu = {});
    // Temporary visual placement. Never inserted into the campaign actor list.
    using GuideFlight = wild::GuideFlight;
    void tutorialFlight(const GuideFlight &);
    // Valid until the next scene update. Absent while the model is streaming.
    const GuardianGestureBank *tutorialGestures() const;
    void tutorialGesture(const GuardianGestureSample &);
#ifdef WILD_GUARDIAN_FACE_BANK
    const GuardianFaceUnit *tutorialFaceUnit() const;
    void tutorialFace(const GuardianFaceFrame &);
#endif
    bool update(const std::vector<WorldActor> &, float night, const std::vector<WorldItem> *items = nullptr,
                const wild::motion::SampleRows *rows = nullptr, unsigned raidModels = 0);
    // update() publishes only fully uploaded models. Missing resources never
    // delay the clock, camera or the actors that are already available.
    size_t pendingActors() const;
    bool assetWarning() const;
    void effects(const std::vector<WorldEffect> &);
    bool prepare(SDL_GPUCommandBuffer *, const WorldCamera &, int w, int h, float elapsed,
                 const wild::motion::PaletteBatch* poses = nullptr, int worldMode = 0);
    bool photograph(SlotPhoto &) const;
    void draw(SDL_GPUCommandBuffer *, SDL_GPURenderPass *, int w, int h);
    void close();
    void release();
    std::string error;

  private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
