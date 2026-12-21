# The rules run locally in a separate process with standard input/output.
# NODE_EXECUTABLE is a build tool. The distribution contains a matching
# executable and its complete third-party notices, independent of PATH.
set(WILD_NODE_RUNTIME "${NODE_EXECUTABLE}" CACHE FILEPATH "Windows x64 Node runtime for the offline simulation")
set(WILD_NODE_LICENSE "${WILD_JSON_DIR}/node-license.txt" CACHE FILEPATH "LICENSE for WILD_NODE_RUNTIME")
set(host "${WILD_RUNTIME_DIR}/engine")
set(liveFiles campaign.cjs spatial-savanna.wasm content/destruction.json content/worker-center-templates.json
    content/guardian/recovery/recovery.bin content/guardian/recovery/recovery.json
    content/guardian/ragdoll-fallback/falls.bin content/guardian/ragdoll-fallback/falls.json)
foreach(species warthog lion buffalo rhino hyena)
  list(APPEND liveFiles "content/character-preview/${species}/preview.glb")
endforeach()
list(TRANSFORM liveFiles PREPEND "${host}/")
add_custom_command(OUTPUT ${liveFiles}
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-live.cjs" "${WILD_ASSET_ROOT}" "${host}"
  DEPENDS convert-live.cjs live-engine.mjs actors-clips.cjs defense.mjs
  DEPFILE "${host}/campaign.cjs.d" VERBATIM)
set(notices "${WILD_RUNTIME_DIR}/licenses")
set(threeLicense "${WILD_ASSET_ROOT}/node_modules/three/LICENSE")
set(rapierLicense "${WILD_ASSET_ROOT}/node_modules/@dimforge/rapier3d-compat/LICENSE")
add_custom_command(OUTPUT "${host}/node.exe" "${notices}/node.txt" "${notices}/three.txt" "${notices}/rapier.txt"
  COMMAND ${CMAKE_COMMAND} -E make_directory "${host}" "${notices}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WILD_NODE_RUNTIME}" "${host}/node.exe"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WILD_NODE_LICENSE}" "${notices}/node.txt"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${threeLicense}" "${notices}/three.txt"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${rapierLicense}" "${notices}/rapier.txt"
  DEPENDS "${WILD_NODE_RUNTIME}" "${WILD_NODE_LICENSE}" "${threeLicense}" "${rapierLicense}" VERBATIM)
add_custom_target(wild-live DEPENDS ${liveFiles} "${host}/node.exe" "${notices}/node.txt" "${notices}/three.txt" "${notices}/rapier.txt")
add_dependencies(wild-native wild-live)
target_sources(wild-native PRIVATE defense-sound.cpp)
wild_scene_resources(defense convert-defense
    game_attack_alert.wav game_attack_over.wav spirit_power_activate.wav beast_take_damage.wav
    build_place.wav build_wood.wav build_stone.wav build_adobe.wav build_repair.wav
    wall_hit_thorns.wav wall_hit_wood.wav wall_hit_stone.wav wall_hit_adobe.wav
    wall_hit_reinforced_adobe.wav wall_collapse_full.wav)
wild_scene_resources(world/actors convert-actors olderMale.wga olderFemale.wga youngMale.wga youngFemale.wga
   warthog.wga lion.wga buffalo.wga rhino.wga hyena.wga guardian.wga)
if(BUILD_TESTING)
  add_dependencies(wild-world-render-test convert-actors)
  add_executable(wild-live-test live-test.cpp)
  target_include_directories(wild-live-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-live-test PRIVATE wild-profile SDL3::SDL3-shared)
  set_target_properties(wild-live-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-live-test wild-sdl wild-live)
  if(MSVC)
    target_compile_options(wild-live-test PRIVATE /utf-8)
  endif()
  if(MINGW)
    target_link_options(wild-live-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-live-test COMMAND wild-live-test)
  set_tests_properties(wild-live-test PROPERTIES TIMEOUT 90)
  add_test(NAME wild-defense-test COMMAND "${host}/node.exe"
    "${CMAKE_CURRENT_SOURCE_DIR}/defense-test.cjs" "${host}"
    "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d5-center-moving-approach.json.gz")
  set_tests_properties(wild-defense-test PROPERTIES TIMEOUT 75)
endif()
