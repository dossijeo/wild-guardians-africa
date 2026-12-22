#pragma once
#include "response-effects.h"
#include "field-audio-dispatch.h"
#include <cstdint>
#include <stdexcept>
#include <string>

// One presentation thread; audio is best effort. Never acknowledges ResponseEffects.
class AudioEffectsConsumer {
  public:
    enum class Status { applied, duplicate, wrongSession, outOfOrder, invalid, closed };
    struct Result {
        Status status;
        size_t failures = 0;
    };
    explicit AudioEffectsConsumer(std::uint64_t session) : session_(session) {
        if (!session)
            throw std::invalid_argument("audio session");
    }
    // Sink: cue(const string&), field(kind,worker,task,target,float), close().
    // The batch and each field event are borrowed, including large unrelated saves.
    // Sink operations must be quick and nonblocking. Failure is best effort: no replay.
    template <class Sink>
    Result apply(const ResponseEffects::Batch &b, double listenerX, double listenerZ, Sink &sink) {
        if (b.session != session_)
            return {Status::wrongSession};
        if (!b.sequence)
            return {Status::invalid};
        if (b.sequence == last_)
            return {Status::duplicate};
        if (b.sequence < last_)
            return {Status::outOfOrder};
        if (closed_)
            return {Status::closed};
        if (!b.events.is_array())
            return {Status::invalid};
        bool terminal = false;
        try {
            // Validate all audio before producing side effects, but never inspect/copy a save value.
            for (const auto &e : b.events) {
                if (!e.is_object() || !e.contains("type") || !e.at("type").is_string())
                    return {Status::invalid};
                const auto &type = e.at("type").get_ref<const std::string &>();
                if (type == "sessionClosed") {
                    if (terminal || !e.contains("value") || !e.at("value").is_string())
                        return {Status::invalid};
                    terminal = true;
                } else if (type == "cue") {
                    if (terminal || !e.contains("value") || !e.at("value").is_string())
                        return {Status::invalid};
                } else if (type == "waterAudio" || type == "sowAudio" || type == "harvestAudio") {
                    if (terminal || !e.contains("value") || !e.at("value").is_object())
                        return {Status::invalid};
                    for (const auto *key : {"kind", "workerId", "taskId", "targetId"})
                        if (!e.at("value").at(key).is_string())
                            return {Status::invalid};
                }
            }
        } catch (const nlohmann::json::exception &) {
            return {Status::invalid};
        }
        // Mark the sequence before best-effort side effects: retries by another consumer cannot replay audio.
        last_ = b.sequence;
        if (terminal)
            closed_ = true;
        size_t failures = 0;
        for (const auto &e : b.events) {
            const auto &type = e.at("type").get_ref<const std::string &>();
            try {
                if (type == "cue")
                    sink.cue(e.at("value").get_ref<const std::string &>());
                else if (type == "waterAudio" || type == "sowAudio" || type == "harvestAudio") {
                    dispatchFieldAudioItem(
                        e.at("value"), listenerX, listenerZ,
                        [&](const auto &kind, const auto &worker, const auto &task, const auto &target,
                            float factor) { sink.field(kind, worker, task, target, factor); });
                } else if (type == "sessionClosed")
                    sink.close();
            } catch (...) {
                ++failures;
            }
        }
        return {Status::applied, failures};
    }
    bool closed() const noexcept { return closed_; }

  private:
    std::uint64_t session_, last_ = 0;
    bool closed_ = false;
};
