#pragma once
#include "upload-plan.h"
#include <cstring>
#include <memory>
#include <string>
#include <utility>

// Borrowed source data and destination handles must stay valid until no more
// slices can be emitted; destinations also outlive all submitted fences.
struct UploadSource {
    UploadItem item;
    const uint8_t *bytes;
    uint64_t size;
    void *target;
};
struct UploadDriver {
    virtual ~UploadDriver() = default;
    virtual void *createTransfer(uint32_t) = 0;
    virtual uint8_t *map(void *) = 0;
    virtual void unmap(void *) = 0;
    // Must defer actual storage reclamation while submitted commands use it.
    virtual void releaseTransfer(void *) = 0;
    virtual void *acquire() = 0;
    virtual void *beginCopy(void *) = 0;
    virtual void upload(void *pass, void *transfer, void *target, const UploadSlice &,
                        const UploadItem &) = 0;
    virtual void endCopy(void *) = 0;
    virtual void cancelCommand(void *) = 0;
    virtual void *submit(void *) = 0; // command consumed even when submission fails
    virtual bool signaled(void *) = 0;
    virtual void releaseFence(void *) = 0;
    virtual std::string error() const = 0;
};
class UploadStager {
  public:
    enum class State { Idle, Uploading, Draining, Ready, Cancelled, Failed, Uncertain };

  private:
    struct Flight {
        void *transfer;
        void *fence;
    };
    UploadDriver &driver;
    std::vector<UploadSource> sources;
    std::unique_ptr<UploadPlan> plan;
    std::vector<Flight> flights;
    size_t maxFlights;
    bool submittedAll = false, cancelRequested = false, failed = false, uncertain = false;
    std::string failure;
    void fail(const char *phase) {
        failed = true;
        failure = std::string(phase) + ": " + driver.error();
    }

  public:
    explicit UploadStager(UploadDriver &d, size_t maxInFlight = 2) : driver(d), maxFlights(maxInFlight) {
        if (!maxFlights || maxFlights > 8)
            throw std::invalid_argument("invalid in-flight limit");
        flights.reserve(maxFlights);
    }
    UploadStager(const UploadStager &) = delete;
    UploadStager &operator=(const UploadStager &) = delete;
    // SDL release defers transfer reclamation. Device and driver must outlive us.
    // The scene owner remains responsible for target lifetime and publication.
    ~UploadStager() {
        for (auto &f : flights) {
            driver.releaseFence(f.fence);
            driver.releaseTransfer(f.transfer);
        }
    }
    void start(std::vector<UploadSource> input) {
        if (plan || !flights.empty())
            throw std::logic_error("stager already started");
        std::vector<UploadItem> entries;
        entries.reserve(input.size());
        for (const auto &s : input) {
            if (!s.bytes || !s.target || s.size != s.item.bytes)
                throw std::invalid_argument("invalid upload source");
            entries.push_back(s.item);
        }
        if (entries.empty())
            throw std::invalid_argument("empty upload");
        auto next = std::make_unique<UploadPlan>(std::move(entries));
        sources = std::move(input);
        plan = std::move(next);
    }
    void cancel() {
        cancelRequested = true;
        if (plan)
            plan->cancel();
    }
    void poll() {
        for (size_t i = 0; i < flights.size();) {
            if (!driver.signaled(flights[i].fence)) {
                ++i;
                continue;
            }
            driver.releaseFence(flights[i].fence);
            driver.releaseTransfer(flights[i].transfer);
            flights.erase(flights.begin() + i);
        }
    }
    State state() const {
        if (uncertain)
            return State::Uncertain;
        if (failed)
            return State::Failed;
        if (cancelRequested)
            return flights.empty() ? State::Cancelled : State::Draining;
        if (!plan)
            return State::Idle;
        if (submittedAll)
            return flights.empty() ? State::Ready : State::Draining;
        return State::Uploading;
    }
    bool retired() const { return flights.empty() && !uncertain; }
    const std::string &error() const { return failure; }
    // At most one new batch per call. Returns false only on a hard failure.
    bool pump(uint32_t budget, size_t maxSlices = 64) {
        poll();
        if (failed || uncertain)
            return false;
        if (cancelRequested || !plan || submittedAll || flights.size() >= maxFlights)
            return true;
        auto batch = plan->next(budget, maxSlices);
        if (batch.needsLargerBudget) {
            fail("upload budget too small");
            return false;
        }
        if (batch.slices.empty()) {
            submittedAll = batch.done;
            return true;
        }
        void *transfer = driver.createTransfer(batch.transferBytes);
        if (!transfer) {
            fail("create transfer");
            return false;
        }
        uint8_t *mapped = driver.map(transfer);
        if (!mapped) {
            fail("map transfer");
            driver.releaseTransfer(transfer);
            return false;
        }
        for (const auto &slice : batch.slices) {
            const auto &s = sources[slice.item];
            if (slice.kind == UploadItem::Kind::Buffer)
                std::memcpy(mapped + slice.transferOffset, s.bytes + slice.sourceOffset, slice.transferBytes);
            else
                for (uint32_t y = 0; y < slice.rows; y++)
                    std::memcpy(mapped + slice.transferOffset + uint64_t(y) * slice.rowPitch,
                                s.bytes + slice.sourceOffset + uint64_t(y) * slice.rowBytes, slice.rowBytes);
        }
        driver.unmap(transfer);
        void *cmd = driver.acquire();
        if (!cmd) {
            fail("acquire command");
            driver.releaseTransfer(transfer);
            return false;
        }
        void *pass = driver.beginCopy(cmd);
        if (!pass) {
            fail("begin copy");
            driver.cancelCommand(cmd);
            driver.releaseTransfer(transfer);
            return false;
        }
        for (const auto &slice : batch.slices)
            driver.upload(pass, transfer, sources[slice.item].target, slice, sources[slice.item].item);
        driver.endCopy(pass);
        void *fence = driver.submit(cmd);
        if (!fence) {
            fail("submit");
            driver.releaseTransfer(transfer);
            uncertain = true;
            return false;
        }
        flights.push_back({transfer, fence});
        submittedAll = batch.done;
        return true;
    }
};
