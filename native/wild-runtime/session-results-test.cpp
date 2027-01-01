#include "session-results.h"
#include <iostream>
#include <stdexcept>
#include <vector>
using Q = ResponseEffects;
using J = Q::Json;
using R = SessionResults;
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
int main() {
    try {
        Q q(1, 8u * 1024u * 1024u);
        check(q.begin(9), "begin");
        int writes = 0, notices = 0;
        bool failNotify = true, throwSave = false, failSave = false;
        const char *savePtr = nullptr;
        std::vector<R::Notice> delivered;
        R c(
            9,
            [&](const std::string &save) {
                ++writes;
                check(save.data() == savePtr, "no copy");
                if (throwSave)
                    throw std::runtime_error("quota uncertain");
                if (failSave)
                    return R::SaveResult::failed;
                return R::SaveResult::written;
            },
            [&](const R::Notice &n) {
                ++notices;
                if (failNotify)
                    return false;
                delivered.push_back(n);
                return true;
            });
        J data = {{"hiring", true},
                  {"pauses", J::array({"hiring"})},
                  {"result", nullptr},
                  {"save", std::string(3u * 1024u * 1024u, 'x')}};
        check(q.submit(9, 1, "cmd:1", "save", data) == Q::Status::accepted, "save submit");
        auto b = q.take();
        check(bool(b), "take");
        for (const auto &e : b->events)
            if (e.at("type") == "save")
                savePtr = e.at("value").get_ref<const std::string &>().data();
        check(savePtr, "save ptr");
        check(!c.apply(*b) && writes == 1 && !c.hiring(), "notify fail retains");
        check(!c.apply(*b) && writes == 1, "save not repeated");
        failNotify = false;
        check(c.apply(*b) && writes == 1 && c.hiring() && c.pauses() == J::array({"hiring"}) &&
                  c.result().is_null(),
              "retry successful");
        check(delivered.back().save == R::SaveResult::written && delivered.back().action == "save",
              "written visible");
        check(c.apply(*b) && writes == 1 && delivered.size() == 1, "duplicate ignored");
        check(q.ack(9, 1), "ack");
        check(q.submit(9, 2, "cmd:2", "save", J{{"note", "unavailable"}}) == Q::Status::accepted,
              "reject submit");
        b = q.take();
        check(c.apply(*b) && writes == 1 && delivered.back().save == R::SaveResult::rejected,
              "reject visible");
        check(q.ack(9, 2), "ack reject");
        J failure = {{"save", "checkpoint"}};
        check(q.submit(9, 3, "cmd:3", "save", failure) == Q::Status::accepted, "failure submit");
        b = q.take();
        for (const auto &e : b->events)
            if (e.at("type") == "save")
                savePtr = e.at("value").get_ref<const std::string &>().data();
        throwSave = true;
        failNotify = true;
        check(!c.apply(*b) && writes == 2, "throw stored");
        failNotify = false;
        check(c.apply(*b) && writes == 2 && delivered.back().save == R::SaveResult::uncertain,
              "uncertain not retried");
        check(q.ack(9, 3), "ack uncertain");
        check(q.submit(9, 4, "cmd:4", "hire",
                       J{{"hiring", false},
                         {"pauses", J::array()},
                         {"result", {{"won", false}}},
                         {"error", "declined"}}) == Q::Status::accepted,
              "state submit");
        b = q.take();
        check(c.apply(*b) && !c.hiring() && c.pauses().empty() && c.result()["won"] == false &&
                  delivered.back().error == "declined",
              "state and error");
        check(q.ack(9, 4), "ack state");
        auto foreign = *b;
        foreign.session = 8;
        foreign.sequence = 5;
        check(!c.apply(foreign), "foreign");
        throwSave = false;
        failSave = true;
        check(q.submit(9, 5, "cmd:5", "save", failure) == Q::Status::accepted, "failed submit");
        b = q.take();
        for (const auto &e : b->events)
            if (e.at("type") == "save")
                savePtr = e.at("value").get_ref<const std::string &>().data();
        check(c.apply(*b) && writes == 3 && delivered.back().save == R::SaveResult::failed, "failed visible");
        check(q.ack(9, 5), "failed ack");
        using Issue = wild::campaign::WallIssue;
        J wall = {{"note","rejected"},{"wallIssue",{int(Issue::funds),730,594}}};
        check(q.submit(9, 6, "cmd:6", "wall", wall) == Q::Status::accepted, "wall rejected");
        b = q.take();
        check(b && c.apply(*b) && delivered.back().action == "wall", "wall notice");
        const auto issue = delivered.back().wallIssue;
        check(issue.reason == Issue::funds && issue.cost == 730 && issue.available == 594,
              "budget survives command queue");
        check(q.ack(9, 6), "wall ack");
        check(q.finish(9, 7, "close", "normal") == Q::Status::accepted, "close submit");
        b = q.take();
        check(c.apply(*b) && c.closed(), "closed");
        check(q.ack(9, 7), "close ack");
        std::cout << "results save identity, retry, rejection, uncertainty and transitions PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
