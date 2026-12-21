#pragma once
#include "upload-stager.h"
#include <memory>
#include <string>
#include <utility>

// keepAlive owns the source memory; vectors can be moved into a shared owner,
// with bytes pointing to its data. Destination remains owned by the renderer.
struct WorldUploadPayload {
    UploadItem item;
    const uint8_t *bytes;
    uint64_t size;
    void *target;
    std::shared_ptr<const void> keepAlive;
};
struct WorldUploadFinish {
    enum class Start { Submitted, Failed, Uncertain };
    virtual ~WorldUploadFinish() = default;
    virtual Start submit() = 0;
    virtual bool signaled() = 0;
    virtual void releaseFence() = 0;
    virtual std::string error() const = 0;
};
class WorldUploadDraft {
  public:
    enum class State { Uploading, AwaitFinal, Finalizing, Ready, Cancelling, Cancelled, Failed, Uncertain };

  private:
    std::vector<WorldUploadPayload> owners;
    UploadStager stage;
    WorldUploadFinish &finish;
    State phase = State::Uploading;
    bool cancelRequested = false, finalSubmitted = false;
    std::string failure;

  public:
    WorldUploadDraft(UploadDriver &driver, WorldUploadFinish &end, std::vector<WorldUploadPayload> payloads)
        : owners(std::move(payloads)), stage(driver, 2), finish(end) {
        std::vector<UploadSource> sources;
        sources.reserve(owners.size());
        for (const auto &p : owners) {
            if (!p.keepAlive)
                throw std::invalid_argument("source owner required");
            sources.push_back({p.item, p.bytes, p.size, p.target});
        }
        stage.start(std::move(sources));
    }
    WorldUploadDraft(const WorldUploadDraft &) = delete;
    WorldUploadDraft &operator=(const WorldUploadDraft &) = delete;
    ~WorldUploadDraft() {
        if (finalSubmitted)
            finish.releaseFence();
    }
    State state() const { return phase; }
    const std::string &error() const { return failure; }
    void cancel() {
        if (phase == State::Ready || phase == State::Cancelled || phase == State::Failed ||
            phase == State::Uncertain)
            return;
        cancelRequested = true;
        stage.cancel();
        phase = State::Cancelling;
    }
    // At most one staging batch or one final command per call. Never waits.
    State poll(uint32_t budget) {
        if (phase == State::Ready || phase == State::Cancelled || phase == State::Failed ||
            phase == State::Uncertain)
            return phase;
        if (cancelRequested) {
            stage.poll();
            if (!stage.retired())
                return phase;
            if (finalSubmitted) {
                if (!finish.signaled())
                    return phase;
                finish.releaseFence();
                finalSubmitted = false;
            }
            return phase = failure.empty() ? State::Cancelled : State::Failed;
        }
        if (phase == State::Uploading) {
            // A zero budget still permits fence retirement, without treating a
            // deliberately skipped upload frame as an error.
            if (!budget) {
                stage.poll();
                if (stage.state() == UploadStager::State::Ready)
                    phase = State::AwaitFinal;
                return phase;
            }
            if (!stage.pump(budget)) {
                failure = stage.error();
                // Previously submitted batches must still retire on cancellation.
                if (stage.state() == UploadStager::State::Uncertain)
                    return phase = State::Uncertain;
                cancelRequested = true;
                phase = State::Cancelling;
                return phase;
            }
            if (stage.state() == UploadStager::State::Ready)
                phase = State::AwaitFinal;
            return phase;
        }
        if (phase == State::AwaitFinal) {
            if (!budget)
                return phase;
            const auto result = finish.submit();
            if (result != WorldUploadFinish::Start::Submitted) {
                failure = finish.error();
                return phase =
                           result == WorldUploadFinish::Start::Uncertain ? State::Uncertain : State::Failed;
            }
            finalSubmitted = true;
            return phase = State::Finalizing;
        }
        if (phase == State::Finalizing && finish.signaled()) {
            finish.releaseFence();
            finalSubmitted = false;
            phase = State::Ready;
        }
        return phase;
    }
};
