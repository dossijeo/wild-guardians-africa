#pragma once
#include "micro-benefits.h"

namespace wild::campaign::micro {
inline bool interrupted(const Json &game) {
    return workforce::present(game,"raid") || workforce::present(game,"result");
}
inline bool paused(const Json &game) {
    return !game.at("pauses").empty();
}
inline std::string compact(std::uint64_t number) {
    char digits[13];
    auto *end=digits+sizeof digits, *p=end;
    do { *--p="0123456789abcdefghijklmnopqrstuvwxyz"[number%36]; number/=36; } while (number);
    return {p,end};
}
// The save operation allocates a new slotId each time. Bind the campaign
// namespace once, and retain it across all further saves of this farm.
inline std::string ticketId(const Json &m,std::string_view type,std::string_view target,int issuedDay=0) {
    std::uint64_t hash=14695981039346656037ull;
    const auto mix=[&](std::string_view s) {
        for (unsigned char c:s) hash=(hash^c)*1099511628211ull;
        hash=(hash^255)*1099511628211ull;
    };
    mix(m.at("scope").get_ref<const std::string &>());
    mix(issuedDay ? std::to_string(issuedDay) : m.at("day").dump());mix(type);mix(target);
    return "micro:"+compact(m.at("serial").get<std::uint64_t>())+":"+compact(hash);
}
inline std::string scopeOf(const Json &game) {
    return (game.contains("seed")?game.at("seed").dump():"-")+":"+
           (game.contains("slotId")?game.at("slotId").dump():"-");
}
inline int familyBit(Family family) { return 1<<int(family); }
inline void issue(Json &game,Json &m,const Definition &d,const Json &target) {
    if (!m.contains("scope")) m["scope"]=scopeOf(game);
    const auto key=std::string(d.id);
    const bool intro=!m.at("seen").get<bool>();
    const int bit=familyBit(d.family);
    const auto duration=(d.duration+((m.at("shown").get<int>()&bit)?0:3))*second;
    m["serial"]=m.at("serial").get<Tick>()+1;
    m["shown"]=m.at("shown").get<int>()|bit;
    m["seen"]=true;
    auto &recent=m.at("recent");
    if (recent.size()==3) recent.erase(recent.begin());
    recent.push_back(key);
    auto &wait=m.at("wait");
    wait[key]=d.wait*second;
    if (d.category==Category::emergency) {
        wait["emergency"]=360*second;
        m["emergencyGap"]=2;
    } else if (m.at("emergencyGap")>0) m["emergencyGap"]=m.at("emergencyGap").get<int>()-1;
    const auto &id=target.at("id").get_ref<const std::string &>();
    if (d.effect==Effect::water) m["waterIndex"]=firstDue(target);
    m["remaining"]=0;
    m["ticket"]={{"id",ticketId(m,key,id)},{"type",key},{"targetId",id},
        {"effect",code(d.effect)},{"amount",amount(d.effect)},{"intro",intro},
        {"durationMicros",duration},{"remainingMicros",duration},{"status","active"}};
}

inline void checkCheckpoint(Json &game) {
    auto require=[](bool pass) {
        if (!pass) throw std::invalid_argument("Invalid microevent checkpoint");
    };
    auto bounded=[&](const Json &v,Tick hi,Tick lo=0) {
        require(v.is_number_integer() && v>=lo && v<=hi);
    };
    const bool active=game.contains("wildMicro");
    for (const auto &p:game.at("plants")) if (p.contains("microLoss")) {
        require(active && eligible(p,false));
        bounded(p.at("microLoss"),localCap(p),1);
    }
    if (!active) return;
    auto &m=game.at("wildMicro");
    const bool legacy=m.at("version")==1;
    require((legacy || m.at("version")==2) && m.at("day")==game.at("day") &&
            m.at("economy").is_boolean() && m.at("losses").is_boolean() &&
            (m.at("losses")==false || (legacy && m.at("economy")==true)));
    bounded(m.at("rng"),UINT32_MAX,1);
    bounded(m.at("serial"),simtime::limit);
    bounded(m.at("income"),800);
    bounded(m.at("previousIncome"),800);
    bounded(m.at("rewards"),cap(m,true));
    bounded(m.at("reserved"),cap(m,false));
    bounded(m.at("settled"),cap(m,false));
    bounded(m.at("ignored"),1000);
    bounded(m.at("remaining"),90*second);
    bounded(m.at("idle"),18*second);
    bounded(m.at("tenths"),9);
    require(m.at("wait").is_object());
    for (auto &[key,v]:m.at("wait").items()) {
        auto *d=find(key);
        require(d || key=="emergency");
        bounded(v,(d?d->wait:360)*second,1);
    }
    if (legacy) {
        initialize(m);
        if (m.contains("ticket")) {
            auto &t=m.at("ticket");
            const auto *d=find(t.at("type").get_ref<const std::string &>());
            require(d && t.at("id")=="micro:"+m.at("serial").dump());
            bounded(t.at("remainingMicros"),d->duration*second,1);
            // Old decorative events never promised a farm mutation.
            if (d->effect!=Effect::coin || d->id!="seeds" || !m.at("economy").get<bool>() ||
                m.at("previousIncome")<100 || !available(m,Effect::coin)) cancel(m);
            else {
                m["legacyTicket"]=true;
                t.update(Json{{"durationMicros",d->duration*second},{"intro",false},{"status","active"},
                              {"effect","M"},{"amount",1}});
            }
        }
    }
    bounded(m.at("awakening"),2);
    bounded(m.at("growth"),2);
    bounded(m.at("watering"),1);
    bounded(m.at("learned"),1023);
    bounded(m.at("shown"),1023);
    bounded(m.at("emergencyGap"),2);
    require(used(m)<=6 && m.at("seen").is_boolean() && m.at("recent").is_array() &&
        m.at("recent").size()<=3 && m.at("failures").is_object() && m.at("failures").size()<=10);
    for (const auto &type:m.at("recent")) require(find(type.get_ref<const std::string &>())!=nullptr);
    for (auto &[key,value]:m.at("failures").items()) {
        require(key.size()==1 && key[0]>='0' && key[0]<='9');
        bounded(value,2);
    }
    if (m.contains("scope")) require(m.at("scope").is_string() && m.at("scope").get_ref<const std::string &>().size()<=1024);
    if (!m.contains("ticket")) {
        require(!m.contains("waterIndex") && !m.contains("legacyTicket"));
        return;
    }
    auto &t=m.at("ticket");
    const auto *d=find(t.at("type").get_ref<const std::string &>());
    require(d && m.at("serial")>0 && m.at("remaining")==0 && m.at("wait").contains(d->id) &&
            t.at("effect")==code(d->effect) && t.at("amount")==amount(d->effect) &&
            t.at("intro").is_boolean() && t.at("status")=="active" && t.at("targetId").is_string());
    const auto &id=t.at("id").get_ref<const std::string &>();
    if (m.contains("legacyTicket")) require(m.at("legacyTicket")==true && d->id=="seeds" && id=="micro:"+m.at("serial").dump());
    else {
        if (t.contains("issuedDay")) bounded(t.at("issuedDay"),m.at("day").get<int>(),1);
        require(id==ticketId(m,d->id,t.at("targetId").get_ref<const std::string &>(),t.value("issuedDay",0)));
    }
    require(!game.at("ledger").at("entries").contains(id));
    require(t.at("durationMicros")==d->duration*second || t.at("durationMicros")== (d->duration+3)*second);
    bounded(t.at("remainingMicros"),t.at("durationMicros").get<Tick>(),1);
    if (d->effect==Effect::water) bounded(m.at("waterIndex"),1024);
    else require(!m.contains("waterIndex"));
    // The pending ticket remains hidden until a fresh visual observation.
    t["intro"]=false;
    // A combat or hidden target can outlive a save. Only settlement checks the benefit.
}
} // namespace wild::campaign::micro
