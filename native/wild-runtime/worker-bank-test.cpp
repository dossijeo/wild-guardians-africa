#include "actor-prepare.h"
#include "actor-sample.h"
#include <algorithm>
#include <cmath>
#include <filesystem>
#include <iostream>
#include <set>
#include <stdexcept>
#include <string>
#include <vector>
namespace fs = std::filesystem;
using namespace wild::actors;
static void require(bool ok, const std::string &message) {
  if (!ok)
    throw std::runtime_error(message);
}
static void profile(const fs::path &directory, const std::string &model) {
  ActorPackage asset;
  ActorUpload upload;
  std::string error;
  require(readActorPackage(directory / (model + ".wga"), asset, upload, error),
          model + ": " + error);
  const std::set<std::string> expected = {
      "Walk_Skip",   "Run",   "Harvest", "Idle",         "Water", "Plant",
      "Carry_Crate", "Alert", "Fall",    "Worker_GetUp", "Dig"};
  std::set<std::string> actual;
  for (const auto &clip : asset.clips)
    actual.insert(clip.name);
  require(asset.clips.size() == 11 && actual == expected,
          model + ": clip inventory");
  auto *dig = actorClip(asset, model, "Dig");
  require(dig && dig->name == "Dig" && dig->attachments.size() == 4,
          model + ": real Dig required");
  require(asset.meshes.size() >= 4, model + ": missing hoe meshes");
  std::set<std::string> tools;
  for (size_t i = asset.meshes.size() - 4; i < asset.meshes.size(); ++i) {
    const auto &m = asset.meshes[i];
    require(!m.rigged && !m.attachment.empty() && m.vertices && m.indices &&
                std::find(dig->attachments.begin(), dig->attachments.end(),
                          m.attachment) != dig->attachments.end(),
            model + ": missing Dig accessory");
    tools.insert(m.attachment);
  }
  require(tools.size() == 4, model + ": duplicate Dig accessory");
  for (const auto &clip : asset.clips)
    if (clip.name != "Dig")
      for (const auto &id : tools)
        require(std::find(clip.attachments.begin(), clip.attachments.end(),
                          id) == clip.attachments.end(),
                model + ": Dig accessory bound to another clip");
  // Reject the whole Plant adjustment, without dropping unrelated corrections.
  const auto plantSlot = actorClip(asset, model, "Plant") - asset.clips.data();
  const auto alertSlot = actorClip(asset, model, "Alert") - asset.clips.data();
  auto rejected = [&](const uint8_t *input) {
    ActorUpload trial;
    trial.matrices = upload.matrices;
    trial.matrices.slices[plantSlot].data = input;
    std::vector<float> scratch;
    wild::acting::grip::freeHands(model, asset, trial, scratch);
    require(trial.matrices.slices[plantSlot].data == input &&
            trial.matrices.slices[alertSlot].data != upload.matrices.slices[alertSlot].data,
            model + ": partial Plant adjustment or discarded Alert");
  };
  auto &bones = asset.clips[plantSlot].bones;
  auto raw = upload.matrices.slices[plantSlot];
  for (int id : {9, 10, 14, 15}) {
    auto saved = bones[id];
    bones[id] = "unknown";
    rejected(raw.data);
    bones[id] = saved;
  }
  std::vector<uint8_t> broken(raw.data, raw.data + raw.length);
  for (int arm : {9, 14}) {
    auto *last = broken.data() + broken.size() - (28 - arm) * 64;
    std::memset(last, 0, 128);
    rejected(broken.data());
    std::memcpy(last, raw.data + (last - broken.data()), 128);
  }
  Preparation prepared;
  prepared.prepare(model, asset, upload);
  require(prepared.poses.rest && prepared.poses.stepReady &&
              !prepared.stridePalette.empty() && !prepared.gripPalette.empty(),
          model + ": walk/carry preparation incomplete");
  // Check the uploaded poses. The head should lead down to the crop even
  // during a blink, with no reset at the sowing-to-water boundary.
  auto facing = [&](const char *name, unsigned frame) {
    auto *c = actorClip(asset, model, name);
    require(c && frame < c->frames, model + ": field sample");
    const auto &slice = upload.matrices.slices[c - asset.clips.data()];
    const auto bones = c->bones.size() + c->attachments.size();
    wild::acting::grip::V direction;
    std::memcpy(&direction, slice.data + (frame * bones + 5) * 64 + 32, 12);
    return direction;
  };
  for (const char *clip : {"Water", "Harvest", "Plant", "Dig"}) {
    const auto v = facing(clip, 48);
    require(v.y < -.39f && v.y > -.72f && v.z > .60f, model + ": field sightline " + clip);
  }
  const auto seam = facing("Water", 0) - facing("Plant", 114);
  require(wild::acting::grip::dot(seam, seam) < .00001f, model + ": lost plant focus");
  WorldActor actor;
  actor.id = "worker-1";
  actor.model = model;
  actor.clip = "Dig";
  actor.time = 0;
  actor.faceTraits = 42;
  actor.blink = .4f;
  actor.gazeX = .2f;
  actor.gazeY = -.1f;
  actor.smile = .3f;
  actor.mouth = .2f;
  Sample sample{};
  require(wild::actors::sample(asset, actor, sample, &prepared.poses),
          model + ": Dig sample");
  require(sample.clip == dig && sample.lowerA == dig->baseFloat4 &&
              sample.lowerB ==
                  dig->baseFloat4 +
                      (dig->bones.size() + dig->attachments.size()) * 4,
          model + ": Dig sample offsets");
  for (int strike : {6, 20, 34, 47, 61}) {
    auto task = actor;
    task.time = float(strike) / 30.f;
    task.load.field = true;
    Sample repair{}, preview{};
    require(wild::actors::sample(asset, task, repair, &prepared.poses) &&
                repair.stanceLift == 0.f,
            model + ": repair blade above ground");
    task.load.field = false;
    require(wild::actors::sample(asset, task, preview, &prepared.poses) &&
                preview.stanceLift == 0.f && repair.lowerA == preview.lowerA &&
                repair.lowerB == preview.lowerB && repair.fraction == preview.fraction,
            model + ": changed Dig height during hiring or changed contact timing");
  }
  size_t expressionMeshes = 0;
  for (size_t i = 0; i < asset.meshes.size(); ++i) {
    const auto &mesh = asset.meshes[i];
    Pose pose{};
    Material material{};
    if (!uniforms(asset, actor, sample, mesh, pose, material, prepared.lashSkin,
                  prepared.lashLids)) {
      require(!mesh.rigged, model + ": rigged mesh hidden");
      continue;
    }
    if (tools.count(mesh.attachment)) {
      const auto at = std::find(dig->attachments.begin(),
                                dig->attachments.end(), mesh.attachment);
      require(pose.offsets[2] == 1 &&
                  pose.offsets[3] ==
                      dig->bones.size() + size_t(at - dig->attachments.begin()),
              model + ": Dig attachment offset");
    }
    if (mesh.rigged && pose.faceTraits == actor.faceTraits) {
      ++expressionMeshes;
      require(std::isfinite(pose.invFaceHeight) && pose.invFaceHeight > 0,
              model + ": invalid facial scale");
      if (!mesh.blinkOffset)
        require(std::abs(pose.gaze[0] - .12f) < 1e-5f &&
                    std::abs(pose.smile - .3f) < 1e-5f,
                model + ": expression lost");
    }
  }
  require(expressionMeshes > 0, model + ": no expression-capable mesh");
  for (const auto &clip : asset.clips) {
    actor.clip = clip.name;
    actor.time = 0;
    actor.recoveryExit = 0;
    actor.step = {};
    actor.load = {};
    require(wild::actors::sample(asset, actor, sample, &prepared.poses),
            model + ": cannot sample " + clip.name);
    for (size_t i = asset.meshes.size() - 4; i < asset.meshes.size(); ++i) {
      Pose p{};
      Material m{};
      const bool visible = uniforms(asset, actor, sample, asset.meshes[i], p, m,
                                    prepared.lashSkin, prepared.lashLids);
      require(visible == (clip.name == "Dig"),
              model + ": wrong hoe visibility on " + clip.name);
    }
  }
  actor.clip = "walk";
  actor.time = .2f;
  actor.step.from = WorldActor::Step::rest;
  actor.step.phase = 0;
  actor.step.target = .3f;
  actor.step.age = .001f;
  require(wild::actors::sample(asset, actor, sample, &prepared.poses),
          model + ": walk transition");
  const auto &idle =
      asset.clips[prepared.poses
                      .stepIndex[unsigned(WorldActor::Step::rest) - 1]];
  require(sample.lowerA == prepared.poses.offset(idle, 0, 0),
          model + ": transition did not use idle");
  actor.recoveryExit = 1;
  require(wild::actors::sample(asset, actor, sample, &prepared.poses) &&
              sample.lowerA == prepared.poses.rest &&
              sample.upperA == prepared.poses.rest,
          model + ": recovery layer changed");
  actor.clip = "carry";
  actor.recoveryExit = 0;
  actor.step = {};
  actor.load.planted = 1;
  actor.load.rise = .5f;
  require(wild::actors::sample(asset, actor, sample, &prepared.poses),
          model + ": carry sample");
  require(sample.lowerA >= prepared.poses.rise &&
              sample.lowerB <=
                  prepared.poses.rise + wild::acting::CratePoses::riseSteps *
                                            wild::acting::CratePoses::loaded,
          model + ": carry rise offsets");
  // The hand's alternate joints are selected only for an actual watering
  // pose or the late field-Plant reach. Do not select them for all meshes.
  require(prepared.poses.canReady, model + ": watering preparation missing");
  require(prepared.poses.hoeReady && prepared.poses.seed.start, model + ": hoe setup missing");
  const auto *water = actorClip(asset, model, "Water");
  const auto *plant = actorClip(asset, model, "Plant");
  require(water && plant && plant->times.size() > 101 &&
              water->attachments.size() == 6,
          model + ": watering clip layout");
  auto selectedHand = [&](const Sample &s, bool active) {
    size_t selected = 0;
    for (const auto &mesh : asset.meshes)
      if (mesh.rigged) {
        Pose p{};
        Material m{};
        require(uniforms(asset, actor, s, mesh, p, m, prepared.lashSkin,
                         prepared.lashLids),
                model + ": rigged watering mesh hidden");
        require(p.offsets[2] == 0 || p.offsets[2] == 10,
                model + ": invalid rigged index selection");
        selected += p.offsets[2] == 10;
      }
    require(selected == (active ? 1u : 0u),
            model + ": watering hand selection");
  };
  auto accessoryCount = [&](const Sample &s) {
    size_t count = 0;
    for (const auto &mesh : asset.meshes) {
      if (mesh.rigged ||
          std::find(water->attachments.begin(), water->attachments.end(),
                    mesh.attachment) == water->attachments.end())
        continue;
      Pose p{};
      Material m{};
      if (uniforms(asset, actor, s, mesh, p, m, prepared.lashSkin,
                   prepared.lashLids)) {
        const auto at = std::find(water->attachments.begin(),
                                  water->attachments.end(), mesh.attachment);
        require(p.offsets[2] == 1 &&
                    p.offsets[3] == water->bones.size() +
                                        size_t(at - water->attachments.begin()),
                model + ": watering accessory offset");
        ++count;
      }
    }
    return count;
  };
  actor.step = {};
  actor.load = {};
  actor.recoveryExit = 0;
  actor.clip = "plant";
  actor.load.field = true;
  actor.x = actor.z = actor.yaw = 0;
  actor.y = .025f;
  const std::vector<WorldItem> sprouts{{"crop:maiz:1",0,.012f,.94f}};
  for (float time : {.0f,.30f,.59f,.60f,.80f,.99f,1.f}) {
    auto row = actor;
    row.time = time;
    prepared.poses.project(row, sprouts);
    const bool blade = time < .60f;
    require(row.load.furrow == (time < 1.f) && (row.clip == "Dig") == blade &&
            wild::actors::sample(asset,row,sample,&prepared.poses) &&
            sample.shift == (time < 1.f ? 5u : 0u),model+": planting handoff");
    size_t pieces=0, hands=0;
    for(const auto &m:asset.meshes) {
      Pose pose{}; Material material{};
      if(!uniforms(asset,row,sample,m,pose,material,prepared.lashSkin,prepared.lashLids)) continue;
      if(!m.rigged) ++pieces;
      if(pose.lookJoints[3]==31u) {
        ++hands;
        require(m.rigged && pose.offsets[2]==sample.shift, model+": wrong hand indices");
      } else require(pose.lookJoints[3]==1023u,model+": ordinary skeleton lost precision");
    }
    require(hands==1 && pieces==(blade?4u:0u),model+": wrong planting tool visibility");
  }
  actor.load = {};
  actor.clip = "Water";
  actor.time = 0;
  require(wild::actors::sample(asset, actor, sample, &prepared.poses) &&
              sample.clip == water && sample.shift == 10 &&
              sample.lowerA == water->baseFloat4 &&
              sample.lowerB ==
                  water->baseFloat4 +
                      (water->bones.size() + water->attachments.size()) * 4,
          model + ": watering pose/offset");
  selectedHand(sample, true);
  require(accessoryCount(sample) > 0, model + ": watering accessory absent");
  actor.clip = "Plant";
  actor.time = float((plant->times[100] + plant->times[101]) * .5);
  require(wild::actors::sample(asset, actor, sample, &prepared.poses) &&
              sample.shift == 0 &&
              sample.lowerA == prepared.poses.offset(*plant, 0, 100),
          model + ": ordinary planting changed");
  selectedHand(sample, false);
  require(accessoryCount(sample) == 0,
          model + ": watering accessory during ordinary Plant");
  actor.load.field = true;
  require(wild::actors::sample(asset, actor, sample, &prepared.poses) &&
              sample.shift == 10 &&
              sample.lowerA == prepared.poses.canOffset(100) &&
              sample.lowerB == prepared.poses.canOffset(101),
          model + ": field watering reach offsets");
  selectedHand(sample, true);
  require(accessoryCount(sample) == 0,
          model + ": watering accessory prematurely visible during Plant");
  actor.time = float(plant->duration);
  require(wild::actors::sample(asset, actor, sample, &prepared.poses) &&
              sample.shift == 10 && sample.lowerB == prepared.poses.canOffset(114) &&
              sample.fraction > .9999f,
          model + ": field planting wrapped before watering");
  actor.time = float((plant->times[94] + plant->times[95]) * .5);
  require(wild::actors::sample(asset, actor, sample, &prepared.poses) &&
              sample.shift == 0 &&
              sample.lowerA == prepared.poses.offset(*plant, 0, 94),
          model + ": early Plant reach started too soon");
  selectedHand(sample, false);
  actor.clip = "idle";
  actor.time = 0;
  actor.load = {};
  require(wild::actors::sample(asset, actor, sample, &prepared.poses) &&
              sample.shift == 0,
          model + ": watering grip survived idle");
  selectedHand(sample, false);
  require(accessoryCount(sample) == 0,
          model + ": watering accessory visible in idle");
  std::cout << model
            << ": 11 clips, Dig accessories, poses and expressions OK\n";
}
int main(int argc, char **argv) {
  try {
    require(argc == 2, "usage: worker-bank-test <WGA-directory>");
    for (const char *id :
         {"olderMale", "olderFemale", "youngMale", "youngFemale"})
      profile(fs::u8path(argv[1]), id);
    return 0;
  } catch (const std::exception &e) {
    std::cerr << e.what() << '\n';
    return 1;
  }
}
