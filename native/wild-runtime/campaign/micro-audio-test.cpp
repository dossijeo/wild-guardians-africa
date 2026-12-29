#include "microevents.h"
#include <cassert>
#include <iostream>

using namespace wild::campaign::micro;

static Json start(std::string_view type,int income=100) {
    auto game=Json::parse(R"({"day":1,"pauses":[],"plants":[{"alive":true,"id":"p"}],"structures":[],
        "ledger":{"balance":{"n":"5","d":"1"},"entries":{}}})");
    auto &m=state(game);
    m["previousIncome"]=income;
    m["remaining"]=0;
    m["serial"]=1;
    m["ticket"]={{"id","micro:1"},{"type",type},{"targetId","p"},{"remainingMicros",100000}};
    m["wait"][type]=second;
    m["penalty"][type]=1;
    return game;
}
static Json response(Director &d) {
    Json result={{"cues",Json::array()}};
    d.publish(result);
    return result;
}
int main() {
    const auto visible=Json::parse(R"({"visible":["p"],"speed":1,"moving":false,"blocked":false})");
    auto contact=visible,finish=visible;
    contact["contact"]="micro:1";
    finish["completed"]="micro:1";
    int hits=0,ends=0,total=0;
    for (const auto &def:catalogue) {
        ++total;
        Director d;
        auto game=start(def.id);
        if (def.wood) game["structures"]=Json::parse(R"([{"id":"p","kind":"wall","material":"empalizada","status":"intact","hp":90}])");
        checkCheckpoint(game);
        const auto before=game;
        d.observe(game,visible);
        assert(response(d).at("cues").empty());
        auto other=contact;
        other["contact"]="micro:2";
        d.observe(game,other);
        assert(response(d).at("cues").empty());
        d.observe(game,contact);
        const auto first=response(d).at("cues");
        hits+=int(first.size());
        d.observe(game,contact);
        assert(response(d).at("cues").empty() && game==before);
        d.observe(game,finish);
        const auto reply=response(d);
        const auto &last=reply.at("cues");
        ends+=int(last.size());
        const int paid=def.effect==Effect::coin?1:0;
        assert(reply.at("microReceipt").at("delta")==paid);
        assert(game.at("ledger").at("entries").size()==size_t(paid));
        assert(response(d).size()==1);
        d.observe(game,finish);
        const auto again=response(d);
        assert(!again.contains("microReceipt") && again.at("cues").empty());
        std::cout << Json::array({def.id,first,last}).dump() << '\n';
    }
    assert(total==40 && hits==6 && ends==6);
    auto muted=start("seeds");
    muted["wildMicro"]["economy"]=false;
    Director cosmetic;
    cosmetic.observe(muted,finish);
    const auto silent=response(cosmetic);
    assert(silent.at("microReceipt").at("delta")==0 && silent.at("cues").empty());
    assert(muted.at("ledger").at("entries").empty());
    auto both=finish;
    both["contact"]="micro:1";
    for (int i=0;i<6;++i) {
        Director d;
        auto game=start("seeds");
        auto input=both;
        if (i==0) input["visible"]=Json::array();
        if (i==1) input["blocked"]=true;
        if (i==2) game["pauses"]=Json::array({"manual"});
        if (i==3) game["plants"][0]["alive"]=false;
        if (i==4) {
            d.observe(game,visible);
            d.advance(game,100000);
        }
        if (i==5) {
            d.observe(game,visible);
            assert(d.command(game,{{"action","microSettle"},{"ticket","micro:1"},{"outcome","cancelled"}}));
        }
        d.observe(game,input);
        const auto reply=response(d);
        assert(!reply.contains("microReceipt") && reply.at("cues").empty() && game.at("ledger").at("entries").empty());
    }
    for (int income:{99,100}) {
        Director d;
        auto game=start("seeds",income);
        std::optional<Json> pending;
        queueObservation(pending,contact);
        queueObservation(pending,finish);
        d.observe(game,*pending);
        const auto reply=response(d);
        assert(reply.at("cues").front()=="farm_seeds_drop");
        assert(reply.at("cues").size()==(income==100?2u:1u));
        assert(reply.at("microReceipt").at("delta")==int(income==100));
        checkCheckpoint(game);
        Director loaded;
        loaded.observe(game,both);
        const auto saved=response(loaded);
        assert(!saved.contains("microReceipt") && saved.at("cues").empty());
    }
}
