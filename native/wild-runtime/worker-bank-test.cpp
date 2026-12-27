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
  Preparation prepared;
  prepared.prepare(model, asset, upload);
  require(prepared.poses.rest && prepared.poses.stepReady &&
              !prepared.stridePalette.empty() && !prepared.gripPalette.empty(),
          model + ": walk/carry preparation incomplete");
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
