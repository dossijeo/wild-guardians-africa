#include "micro-fixture.h"
#include <iostream>
#include <stdexcept>
using namespace wild::campaign::micro;
static void check(bool valid) {if(!valid) throw std::runtime_error("field audio contract");}
int main() {
    int total=0;
    for (const auto &def:catalogue) {
        ++total;
        Director d;
        auto game=fixture::scenario(def);
        checkCheckpoint(game);
        auto contact=fixture::view(game,false,true), finish=fixture::view(game,true);
        auto other=contact;
        other["contact"]="wrong-ticket";
        d.observe(game,other);
        check(fixture::response(d).at("cues").empty());
        d.observe(game,contact);
        const auto first=fixture::response(d).at("cues");
        check(first==Json::array({touchSound(def.id)}));
        d.observe(game,contact);
        check(fixture::response(d).at("cues").empty());
        d.observe(game,finish);
        d.advance(game,0);
        const auto reply=fixture::response(d);
        const auto &last=reply.at("cues");
        const int paid=def.effect==Effect::coin?1:0;
        check(last==Json::array({finishSound(def.id,paid)}) && appearSound(def.id));
        check(reply.at("microReceipt").at("delta")==paid && reply.at("microReceipt").at("result")=="success");
        check(fixture::response(d).size()==1);
        d.observe(game,finish);
        d.advance(game,0);
        const auto again=fixture::response(d);
        check(!again.contains("microReceipt") && again.at("cues").empty());
        std::cout << Json::array({def.id,first,last}).dump() << '\n';
    }
    check(total==40);
    for (int income:{0,99,100}) {
        Director d;
        auto game=fixture::scenario(catalogue[0],income);
        std::optional<Json> pending;
        queueObservation(pending,fixture::view(game,false,true));
        queueObservation(pending,fixture::view(game,true));
        d.observe(game,*pending);
        d.advance(game,0);
        const auto reply=fixture::response(d);
        check(reply.at("cues")==Json::array({"farm_seeds_drop","eco_gain"}));
        check(reply.at("microReceipt").at("delta")==1);
        checkCheckpoint(game);
        Director loaded;
        loaded.observe(game,*pending);
        loaded.advance(game,0);
        const auto saved=fixture::response(loaded);
        check(!saved.contains("microReceipt") && saved.at("cues").empty());
    }
}
