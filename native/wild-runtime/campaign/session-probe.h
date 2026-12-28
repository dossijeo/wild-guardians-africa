#pragma once
#include "native-session.h"
#include "../campaign-physics/local-transport.h"
#include "../session-thread.h"

namespace wild::campaign::test {
// Drive the same two mailboxes as LiveWorld. The player controls time, so
// the tests can inspect a transaction before unpausing its first movement.
class SessionProbe {
    using Pipe = LocalTransport<NativeSession>;
    using Thread = SessionThread<Pipe>;
    using Json = nlohmann::json;
    VisualPublication visual;
    ResponseEffects effects;
    std::uint64_t id = 0, lastFrame = 0;
    Thread thread;

    static auto open() {
        auto pipe = std::make_unique<Pipe>();
        pipe->openAt("engine");
        return pipe;
    }
    void drain() {
        while (auto batch = effects.take(1)) {
            for (const auto &event : batch->events) {
                if (event.at("type") == "error") throw std::runtime_error(event.dump());
                observations.push_back(event);
            }
            if (!effects.ack(1,batch->sequence)) throw std::runtime_error("Effect acknowledgement rejected");
        }
    }
    template<class Predicate> void wait(Predicate ready) {
        const auto limit = std::chrono::steady_clock::now() + std::chrono::seconds(15);
        for (;;) {
            drain();
            const auto status = thread.status();
            if (status.phase == Thread::Phase::Error) throw std::runtime_error(status.error);
            if (ready(status.phase)) return;
            if (std::chrono::steady_clock::now() > limit) throw std::runtime_error("Native thread timeout");
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
    }
    Json receive() {
        VisualPublication::View view;
        wait([&](Thread::Phase phase) {
            view = visual.read(1);
            return phase == Thread::Phase::Running && view && view->latest && view->latest->sequence == id+1;
        });
        drain();
        if (lastFrame && (!view->previous || view->previous->sequence != lastFrame))
            throw std::runtime_error("Presentation dropped preceding frame");
        lastFrame = view->latest->sequence;
        return Json::parse(view->latest->payload);
    }
  public:
    Json observations = Json::array(), initial;
    explicit SessionProbe(Json start,int speed=1)
        : thread(open,visual,effects,1,speed,true,std::nullopt,std::move(start)), initial(receive()) {}
    Json send(const Json &command) {
        observations.clear();
        if (!thread.command(++id,command)) throw std::runtime_error("Campaign command refused by owner");
        return receive();
    }
    Json guide(const std::string &tool) {
        observations.clear();
        if (!thread.command(++id,{{"action","tutorialGuide"},{"toolKind",tool}}))
            throw std::runtime_error("Guide request refused");
        Json reply;
        wait([&](Thread::Phase) {
            for (const auto &event : observations) if (event.at("type")=="guide") {
                reply=event.at("value");
                return true;
            }
            return false;
        });
        if (reply.at("toolKind")!=tool || visual.read(1)->latest->sequence!=lastFrame)
            throw std::runtime_error("Guide query published a game frame");
        return reply.at("target");
    }
    // Last operation before drain. Use SessionOwner's real clock, without
    // sending a fabricated advance through the player's command queue.
    Json playUntil(double elapsed) {
        observations.clear();
        if (!thread.pause(false)) throw std::runtime_error("Native unpause refused");
        Json frame;
        wait([&](Thread::Phase) {
            auto view=visual.read(1);
            if (!view || !view->latest || view->latest->sequence<=lastFrame) return false;
            lastFrame=view->latest->sequence;
            frame=Json::parse(view->latest->payload);
            return frame.at("elapsed")>=elapsed;
        });
        if (!thread.pause(true)) throw std::runtime_error("Native pause refused");
        return frame;
    }
    void close() {
        thread.requestDrainStop();
        wait([&](Thread::Phase){ return thread.joinIfFinished(); });
        drain();
        if (thread.status().phase != Thread::Phase::Closed)
            throw std::runtime_error("Native campaign did not close cleanly");
    }
};

inline void verifyHire(const nlohmann::json &native,const nlohmann::json &reply) {
    for (const char *field : {"day","time","money","hiring","workers","extra","wages","placed","energy"})
        if (native.at(field) != reply.at(field)) throw std::runtime_error(std::string("Thread view: ") + field);
    const auto &actors = native.at("actors");
    if (actors.size() != reply.at("actors").size()) throw std::runtime_error("Worker exposure changed");
    for (size_t i = 0; i < actors.size(); ++i)
        for (auto k : {0,1,3,4,5,8,9})
            if (actors.at(i).at(k) != reply.at("actors").at(i).at(k))
                throw std::runtime_error("Worker identity or position changed");
}
} // namespace wild::campaign::test
