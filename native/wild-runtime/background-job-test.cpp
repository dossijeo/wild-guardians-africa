#include "background-job.h"
#include <cstdio>

namespace {
using namespace std::chrono_literals;
using Task = std::packaged_task<void()>;

void check(bool valid, const char *why) {
    if (!valid)
        throw std::runtime_error(why);
}

template <class F> void reject(F submit) {
    try {
        submit();
    } catch (const std::logic_error &) {
        return;
    }
    throw std::runtime_error("invalid submission accepted");
}

void discarded(std::shared_future<void> pending) {
    check(pending.wait_for(3s) == std::future_status::ready, "orphaned pending request");
    try {
        pending.get();
    } catch (const std::future_error &e) {
        if (e.code() == std::future_errc::broken_promise)
            return;
        throw;
    }
    throw std::runtime_error("discarded work ran");
}

void uploads(bool close) {
    std::promise<void> entered;
    std::promise<std::shared_future<void>> next;
    std::thread::id id;
    BackgroundJob<void> jobs;
    auto first = jobs.dispatch(Task([&] {
        id = std::this_thread::get_id();
        // Test a live worker before the owner can shut it down. Once stopping,
        // shutdown is idempotent and a second call is allowed to return.
        try {
            reject([&] { jobs.dispatch(Task([] {})); });
            reject([&] { jobs.shutdown(); });
        } catch (...) {
            entered.set_exception(std::current_exception());
            throw;
        }
        entered.set_value();
        auto queued = next.get_future();
        check(queued.wait_for(3s) == std::future_status::ready, "missing second request");
        discarded(queued.get());
    }));
    entered.get_future().get();
    auto second = jobs.dispatch(Task([] {})).share();
    reject([&] { jobs.dispatch(Task([] {})); });
    check(second.wait_for(0s) == std::future_status::timeout, "pending request replaced");
    next.set_value(second);
    if (close)
        jobs.shutdown();
    else
        jobs.cancel();
    first.get();
    if (!close) {
        auto failed = jobs.dispatch(Task([] { throw 7; }));
        bool propagated = false;
        try {
            failed.get();
        } catch (int error) {
            propagated = error == 7;
        }
        check(propagated, "exception lost");
        jobs.dispatch(Task([&] { check(id == std::this_thread::get_id(), "worker changed"); })).get();
        jobs.shutdown();
    }
    reject([&] { jobs.dispatch(Task([] {})); });
}

void replaceReader() {
    using Read = std::packaged_task<int()>;
    std::promise<void> entered, release, completed;
    int count = 0;
    BackgroundJob<int> reader;
    reader.start(Read([&] {
        entered.set_value();
        release.get_future().wait_for(3s);
        return 1;
    }));
    entered.get_future().wait();
    reader.start(Read([&] { return ++count; }));
    reader.start(Read([&] {
        completed.set_value();
        return 3;
    }));
    release.set_value();
    check(completed.get_future().wait_for(3s) == std::future_status::ready, "reader stalled");
    reader.shutdown();
    check(!count && reader.poll() == 3 && !reader.poll(), "latest read lost");
}
} // namespace

int main() {
    try {
        uploads(false);
        uploads(true);
        replaceReader();
    } catch (const std::exception &error) {
        std::fprintf(stderr, "%s\n", error.what());
        return 1;
    }
}
