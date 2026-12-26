# Shared by the native runtime and standalone Emscripten project.
set(_wild_motion_root "${CMAKE_CURRENT_LIST_DIR}")
set(_wild_physics_sources
  physics/impact.cpp physics/ragdoll-links.cpp physics/ragdoll-frame.cpp
  physics/body-binding.cpp physics/body-snapshot.cpp physics/body-launch.cpp physics/body-hinges.cpp
  physics/collider-shape.cpp physics/collider-hull.cpp physics/collider-asset.cpp physics/collider-group.cpp
  physics/fitted-launch.cpp physics/support-point.cpp physics/body-mass.cpp physics/convex-hull.cpp
  physics/rigid-body.cpp physics/free-step.cpp
  physics/anchor-constraints.cpp physics/angular-constraints.cpp physics/articulated-step.cpp
  physics/prepare-contact.cpp physics/solve-contact.cpp
  physics/terrain-plane.cpp physics/terrain-support.cpp physics/fall.cpp
  physics/contact-offset.cpp physics/clear-offset.cpp)
set(_wild_animation_sources
  animation/wild-animation.cpp animation/clip.cpp animation/motion-asset.cpp
  animation/lion-walk.cpp animation/hoof-walk.cpp animation/support.cpp animation/support-lift.cpp
  animation/recovery-bank.cpp animation/recovery-player.cpp
  motion/rise-hip.cpp motion/rise-clearance.cpp
  motion/cloth-binding.cpp motion/cloth-bend.cpp
  motion/rise-envelope.cpp motion/rise-contacts.cpp)
list(TRANSFORM _wild_physics_sources PREPEND "${_wild_motion_root}/")
list(TRANSFORM _wild_animation_sources PREPEND "${_wild_motion_root}/")
add_library(wild-physics STATIC ${_wild_physics_sources})
target_compile_features(wild-physics PUBLIC cxx_std_17)
add_library(wild-animation STATIC ${_wild_animation_sources})
target_include_directories(wild-animation PRIVATE "${WILD_JSON_DIR}")
target_compile_features(wild-animation PUBLIC cxx_std_17)
unset(_wild_physics_sources)
unset(_wild_animation_sources)
unset(_wild_motion_root)
