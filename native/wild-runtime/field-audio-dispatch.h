#pragma once
#include "field-sounds.h"
#include <json.hpp>
#include <cmath>
#include <string>
// Accept only a published list. The callback decides ownership and playback.
// Single-event overload allows borrowing the value in an effects batch.
template <class F>
void dispatchFieldAudioItem(const nlohmann::json &e, double listenerX, double listenerZ, F emit) {
    const auto &kind = e.at("kind").get_ref<const std::string &>();
    const bool stop = kind == "can-stop" || kind == "plant-stop" || kind == "contact-stop";
    if (!stop && kind != "can-start" && kind != "soil" && kind != "plant-start" && kind != "farm_sow" &&
        kind != "farm_seeds_drop" && kind != "contact-start" && kind != "farm_harvest_pick" &&
        kind != "farm_plant_pull" && kind != "eco_item_pickup")
        return;
    float factor = 1.f;
    if (!stop) {
        if (!e.contains("x") || !e.contains("z") || !e.at("x").is_number() || !e.at("z").is_number())
            return;
        const double x = e.at("x").get<double>(), z = e.at("z").get<double>();
        if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(listenerX) || !std::isfinite(listenerZ))
            return;
        factor = wild::field::attenuation(x, z, listenerX, listenerZ);
    }
    emit(kind, e.at("workerId").get_ref<const std::string &>(), e.at("taskId").get_ref<const std::string &>(),
         e.at("targetId").get_ref<const std::string &>(), factor);
}
template <class F>
void dispatchFieldAudio(const nlohmann::json &events, double listenerX, double listenerZ, F emit) {
    if (!events.is_array())
        return;
    for (const auto &event : events)
        dispatchFieldAudioItem(event, listenerX, listenerZ, emit);
}
