#pragma once
#include "actor-assets.h"
#include "guardian-arms.h"
#include "guardian-cast.h"
#include "worker-boots.h"
#include "worker-nape.h"
#include "worker-lashes.h"
#include "worker-ears.h"
#include "older-rest.h"
#include "worker-load.h"
#include "worker-stride.h"
#include "worker-roll.h"
#include "worker-seed.h"
#include "worker-focus.h"
#include "older-lids.h"

namespace wild::actors {
// Scratch owns the corrected slices until the upload has consumed them.
struct Preparation {
    std::vector<float> restPalette, waterPalette, lidDeltas, idlePalette, gripPalette, stridePalette, freeHandPalette;
    // The source borrows the adjusted vertices and matrices until upload completes.
    wild::acting::watering::Binding fingers;
    std::vector<float> toolPalette, hoePalette, harvestPalette;
    wild::acting::WorkerPoses poses;
    wild::acting::LashChart lashes;
    std::vector<uint8_t> earUV, bootWeights, guardianBody;
    std::vector<float> spellPalette, hoeReachPalette;
    std::vector<bool> color, normal;
    int lashSkin = -1, lashLids = -1;
    void prepare(const std::string &model, ActorPackage &data, ActorUpload &source) {
        // Missing albedo/normal has a defined identity texture, not an arbitrary
        // mesh material. Texture copies retain their sRGB/linear interpretation.
        static constexpr uint8_t whitePixel[] = {255, 255, 255, 255};
        static constexpr uint8_t flatPixel[] = {128, 128, 255, 255};

        if (model == "guardian") {
            wild::acting::prepareGuardianBody(data, source, guardianBody);
            wild::acting::casting::prepare(data, source, spellPalette);
        }
        if (model == "youngFemale" && wild::acting::prepareBoots(data, source, bootWeights))
            wild::acting::prepareNape(data, source, bootWeights);

        if (model == "olderMale" || model == "olderFemale") {
            const bool woman = model == "olderFemale";
            wild::acting::olderRest(data, source, restPalette, false, woman);
            wild::acting::olderRest(data, source, waterPalette, true, woman);
            if (!woman)
                wild::acting::olderLids(data, source, lidDeltas);
        }

        if (model == "olderMale" || model == "olderFemale" || model == "youngMale" || model == "youngFemale")
            wild::acting::closeWorkerIdle(data, source, idlePalette);

        if (wild::acting::waterElbow(model, data, source, toolPalette, fingers)) {
            poses.handMesh = fingers.index;
            poses.hoeReady = wild::acting::repair::prepare(model, data, source, fingers, hoePalette);
        }
        wild::acting::stride::prepare(model, data, source, stridePalette);
        wild::acting::grip::freeHands(model, data, source, freeHandPalette);
        wild::acting::field::prepare(data, source, model, toolPalette, hoePalette, freeHandPalette, harvestPalette);
        if (wild::acting::grip::prepare(model, data, source, gripPalette) &&
            poses.build(model, data, source, stridePalette) &&
            wild::acting::stride::transfer(data, stridePalette, gripPalette, data.crateFoot[2]))
            wild::acting::stride::rollingStep(model, data, stridePalette, gripPalette);
        if (poses.hoeReady && poses.seed.prepare(model, data, source, poses, stridePalette, hoePalette) &&
            poses.prepareReach(model, data, source, hoePalette, hoeReachPalette) &&
            wild::acting::stride::hemClearance(model, data, hoeReachPalette))
            poses.prepareFarewell(model,data,source,hoeReachPalette);
        if (model!="guardian") {
            data.waterRows.resize(data.clips.size());
            for (size_t i=0;i<data.clips.size() && i<source.matrices.slices.size();++i) {
                const auto &c=data.clips[i];
                if (c.name!="Walk_Skip" && c.name!="Run" && c.name!="Idle" && c.name!="Alert" &&
                    c.name!="Carry_Crate" && c.name!="Walking" && c.name!="Running") continue;
                const auto count=16*(c.bones.size()+c.attachments.size())*c.frames;
                const auto &slice=source.matrices.slices[i];
                if (count && slice.length>=count*sizeof(float)) {
                    data.waterRows[i].resize(count);
                    std::memcpy(data.waterRows[i].data(),slice.data,count*sizeof(float));
                }
            }
        }
        // The WGA uses scalar roughness and no metal map on these two surfaces.
        // Reuse that linear slot, with unit roughness restored in the pixel shader.

        if (model == "youngFemale" && lashes.build(data, source)) {
            const int index = int(source.images.size());
            lashSkin = lashes.face;
            lashLids = lashes.lid;
            data.materials[lashes.face].metallicRoughness = index;
            data.materials[lashes.lid].metallicRoughness = index;
            source.images.push_back({Uint32(lashes.width), Uint32(lashes.height), lashes.pixels.data()});
        }

        if (model == "youngMale")
            wild::acting::separateEarUV(data, source, earUV);
        const int white = int(source.images.size());
        source.images.push_back({1, 1, whitePixel});
        const int flat = int(source.images.size());
        source.images.push_back({1, 1, flatPixel});
        color.resize(source.images.size());
        normal.resize(source.images.size());
        for (auto &m : data.materials) {
            if (m.albedo < 0)
                m.albedo = white;
            if (m.normal < 0) {
                m.normal = flat;
                m.normalScale = 0;
            }
            if (m.metallicRoughness < 0)
                m.metallicRoughness = white;
            color[size_t(m.albedo)] = true;
            normal[size_t(m.normal)] = true;
            normal[size_t(m.metallicRoughness)] = true;
        }
    }
};
} // namespace wild::actors
