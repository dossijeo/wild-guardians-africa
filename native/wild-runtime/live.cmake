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
set(liveRelativeFiles ${liveFiles})
list(TRANSFORM liveFiles PREPEND "${host}/")
set(WILD_LIVE_SOURCE_ROOT "" CACHE PATH "Optional complete, coherent source snapshot for the distributed live engine")
set(liveSourceArgs)
set(liveExtraDeps)
file(CONFIGURE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/live-source-selection.txt" CONTENT "${WILD_LIVE_SOURCE_ROOT}\n" @ONLY)
list(APPEND liveExtraDeps "${CMAKE_CURRENT_BINARY_DIR}/live-source-selection.txt")
if(WILD_LIVE_SOURCE_ROOT)
  list(APPEND liveSourceArgs --source-root "${WILD_LIVE_SOURCE_ROOT}")
  list(APPEND liveExtraDeps "${WILD_LIVE_SOURCE_ROOT}/package-lock.json")
  list(APPEND liveFiles "${host}/campaign.provenance.json")
endif()
set(liveSourceDeps convert-live.cjs live-node.mjs live-engine.mjs music-facts.mjs actors-clips.cjs reference-poses.mjs defense.mjs defense-cues.mjs farm-cues.mjs advance-receipt.mjs water-audio-projection.mjs sow-audio-projection.mjs harvest-audio-projection.mjs)
add_custom_command(OUTPUT ${liveFiles}
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-live.cjs" "${WILD_ASSET_ROOT}" "${host}" ${liveSourceArgs}
  DEPENDS ${liveSourceDeps} ${liveExtraDeps}
  DEPFILE "${host}/campaign.cjs.d" VERBATIM)
set(WILD_LIVE_VALIDATION_SOURCE_ROOT "" CACHE PATH "Optional complete game source root for a separate, non-distributed receipt validation host")
if(WILD_LIVE_VALIDATION_SOURCE_ROOT)
  set(validationHost "${CMAKE_CURRENT_BINARY_DIR}/validation-engine")
  set(validationFiles ${liveRelativeFiles})
  list(TRANSFORM validationFiles PREPEND "${validationHost}/")
  list(APPEND validationFiles "${validationHost}/campaign.provenance.json")
  add_custom_command(OUTPUT ${validationFiles}
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-live.cjs" "${WILD_ASSET_ROOT}" "${validationHost}"
            --source-root "${WILD_LIVE_VALIDATION_SOURCE_ROOT}"
    DEPENDS ${liveSourceDeps} "${WILD_LIVE_VALIDATION_SOURCE_ROOT}/package-lock.json"
    DEPFILE "${validationHost}/campaign.cjs.d" VERBATIM)
  add_custom_command(OUTPUT "${validationHost}/node.exe"
    COMMAND ${CMAKE_COMMAND} -E make_directory "${validationHost}"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WILD_NODE_RUNTIME}" "${validationHost}/node.exe"
    DEPENDS "${WILD_NODE_RUNTIME}" VERBATIM)
  add_custom_target(wild-live-validation DEPENDS ${validationFiles} "${validationHost}/node.exe")
endif()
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
if(WILD_LIVE_SOURCE_ROOT)
  add_custom_target(wild-live-receipt-check
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/check-live-receipt.cjs"
      "${host}" "${WILD_LIVE_SOURCE_ROOT}"
      "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-palisade-before-second-night.json.gz"
    DEPENDS wild-live "${CMAKE_CURRENT_SOURCE_DIR}/check-live-receipt.cjs"
      "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-palisade-before-second-night.json.gz"
    VERBATIM)
endif()

option(WILD_SESSION_THREAD_CLOCK "Enable optional session thread clock in the normal executable" OFF)
if(WILD_SESSION_THREAD_CLOCK)
  if(NOT WILD_LIVE_SOURCE_ROOT OR NOT TARGET wild-live-receipt-check)
    message(FATAL_ERROR "WILD_SESSION_THREAD_CLOCK requires WILD_LIVE_SOURCE_ROOT and wild-live-receipt-check")
  endif()
  target_compile_definitions(wild-native PRIVATE WILD_SESSION_THREAD_CLOCK=1)
  add_dependencies(wild-native wild-live-receipt-check)
endif()

add_dependencies(wild-native wild-live)
if(TARGET wild-world-render-test)
  add_dependencies(wild-world-render-test wild-live)
endif()
target_sources(wild-native PRIVATE defense-sound.cpp water-sound.cpp)
wild_scene_resources(defense convert-defense
    game_attack_alert.opus game_attack_over.opus spirit_power_activate.opus beast_take_damage.opus
    build_place.opus build_wood.opus build_stone.opus build_adobe.opus build_repair.opus
    wall_hit_thorns.opus wall_hit_wood.opus wall_hit_stone.opus wall_hit_adobe.opus
    wall_hit_reinforced_adobe.opus wall_collapse_full.opus npc_hit.opus npc_fall.opus beast_hit_character.opus game_farmer_hurt.opus
    ui_buy.opus farm_crop_to_crate.opus eco_crop_sold.opus farm_crate_move.opus farm_watering_can.opus farm_water_soil.opus farm_sow.opus farm_seeds_drop.opus
    farm_harvest_pick.opus farm_plant_pull.opus eco_item_pickup.opus
    eco_gain.opus spirit_touch.opus farm_sack_handle.opus wall_debris_small.opus)
add_custom_target(wild-bcdec-license
  COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}/licenses"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${CMAKE_CURRENT_SOURCE_DIR}/third_party/bcdec/LICENSE.txt"
          "${WILD_RUNTIME_DIR}/licenses/bcdec.txt" VERBATIM)
wild_scene_resources(world/actors convert-actors olderMale.wga olderFemale.wga youngMale.wga youngFemale.wga
   warthog.wga lion.wga buffalo.wga rhino.wga hyena.wga guardian.wga)
add_dependencies(convert-actors wild-bcdec-license)
if(BUILD_TESTING)
  add_executable(wild-mipmap-test mipmap-test.cpp)
  target_compile_features(wild-mipmap-test PRIVATE cxx_std_17)
  target_link_libraries(wild-mipmap-test PRIVATE SDL3::SDL3-shared)
  set_target_properties(wild-mipmap-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-mipmap-test wild-sdl)
  if(MINGW)
    target_link_options(wild-mipmap-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-mipmap-test COMMAND wild-mipmap-test)
  add_test(NAME wild-block-texture-test COMMAND "${NODE_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/block-texture-test.cjs")
  if(WILD_SESSION_THREAD_CLOCK)
    add_executable(wild-production-clock-test EXCLUDE_FROM_ALL session-production-clock-test.cpp defense-sound.cpp water-sound.cpp)
    target_include_directories(wild-production-clock-test PRIVATE "${WILD_JSON_DIR}")
    target_compile_definitions(wild-production-clock-test PRIVATE WILD_SESSION_THREAD_CLOCK=1)
    target_link_libraries(wild-production-clock-test PRIVATE wild-profile wild-terrain SDL3::SDL3-shared Threads::Threads wild-opusfile)
    set_target_properties(wild-production-clock-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    if(MSVC)
      target_compile_options(wild-production-clock-test PRIVATE /utf-8)
    elseif(MINGW)
      target_link_options(wild-production-clock-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
    add_custom_target(wild-production-clock-check
      COMMAND ${CMAKE_COMMAND} -E env --unset=WG_NATIVE_THREAD_PAUSED --unset=WG_NATIVE_THREAD_CLOCK --unset=WG_NATIVE_TUTORIAL --unset=WG_SESSION_THREAD_CLOCK SDL_AUDIO_DRIVER=dummy
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-production-clock-test>"
        "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d1-two-paid-workers-before-home.json.gz" --default
      COMMAND ${CMAKE_COMMAND} -E env --unset=WG_NATIVE_THREAD_PAUSED --unset=WG_NATIVE_THREAD_CLOCK --unset=WG_NATIVE_TUTORIAL WG_SESSION_THREAD_CLOCK=1 SDL_AUDIO_DRIVER=dummy
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-production-clock-test>"
        "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d1-two-paid-workers-before-home.json.gz" --timed
      DEPENDS wild-production-clock-test wild-live-receipt-check wild-sdl VERBATIM)
    add_executable(wild-raid-cadence-test EXCLUDE_FROM_ALL raid-cadence-test.cpp defense-sound.cpp water-sound.cpp)
    target_include_directories(wild-raid-cadence-test PRIVATE "${WILD_JSON_DIR}")
    target_compile_definitions(wild-raid-cadence-test PRIVATE WILD_SESSION_THREAD_CLOCK=1)
    target_link_libraries(wild-raid-cadence-test PRIVATE wild-profile wild-terrain SDL3::SDL3-shared Threads::Threads wild-opusfile)
    set_target_properties(wild-raid-cadence-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    if(MSVC)
      target_compile_options(wild-raid-cadence-test PRIVATE /utf-8)
    elseif(MINGW)
      target_link_options(wild-raid-cadence-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
    add_custom_target(wild-raid-cadence-check
      COMMAND ${CMAKE_COMMAND} -E env --unset=WG_NATIVE_THREAD_PAUSED --unset=WG_NATIVE_THREAD_CLOCK --unset=WG_NATIVE_TUTORIAL WG_SESSION_THREAD_CLOCK=1 SDL_AUDIO_DRIVER=dummy
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-raid-cadence-test>"
        "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-palisade-before-second-night.json.gz"
      DEPENDS wild-raid-cadence-test wild-live-receipt-check wild-sdl VERBATIM)
  endif()
  add_dependencies(wild-world-render-test convert-actors)
  foreach(name IN ITEMS advance-receipt farm-cues defense-cues village-contacts)
    add_test(NAME wild-${name}-test COMMAND "${host}/node.exe" --test "${CMAKE_CURRENT_SOURCE_DIR}/${name}.test.mjs")
  endforeach()
  foreach(name IN ITEMS farm-sound defense-sound defense-priority water-sound attenuation)
    if(name STREQUAL "water-sound" OR name STREQUAL "attenuation")
      add_executable(wild-${name}-test ${name}-test.cpp water-sound.cpp)
    else()
      add_executable(wild-${name}-test ${name}-test.cpp defense-sound.cpp)
    endif()
    target_compile_features(wild-${name}-test PRIVATE cxx_std_17)
    target_link_libraries(wild-${name}-test PRIVATE SDL3::SDL3-shared Threads::Threads wild-opusfile)
    set_target_properties(wild-${name}-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    add_dependencies(wild-${name}-test wild-sdl wild-library convert-defense)
    if(MINGW)
      target_link_options(wild-${name}-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
    add_test(NAME wild-${name}-test COMMAND wild-${name}-test)
    set_tests_properties(wild-${name}-test PROPERTIES ENVIRONMENT "SDL_AUDIO_DRIVER=dummy" TIMEOUT 20)
  endforeach()
  # These controls exercise the selected application host. Keep their runtime
  # separate from bin/engine, which belongs to the explicit comparison build.
  set(embedded_controls)
  if(WILD_V8_ROOT)
    set(embedded_controls wild-live-test wild-live-control-test)
  endif()
  foreach(name IN ITEMS live async-live-pipe live-control live-thread-control visual-view)
    add_executable(wild-${name}-test ${name}-test.cpp)
    target_include_directories(wild-${name}-test PRIVATE "${WILD_JSON_DIR}")
    target_link_libraries(wild-${name}-test PRIVATE wild-profile SDL3::SDL3-shared Threads::Threads)
    set_target_properties(wild-${name}-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    if(NOT wild-${name}-test IN_LIST embedded_controls)
      add_dependencies(wild-${name}-test wild-sdl wild-live)
    endif()
    if(MSVC)
      target_compile_options(wild-${name}-test PRIVATE /utf-8)
    endif()
    if(MINGW)
      target_link_options(wild-${name}-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
    add_test(NAME wild-${name}-test COMMAND wild-${name}-test)
    set_tests_properties(wild-${name}-test PROPERTIES TIMEOUT 90)
  endforeach()
  add_executable(wild-tutorial-resume-test tutorial-resume-test.cpp defense-sound.cpp water-sound.cpp)
  target_include_directories(wild-tutorial-resume-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-tutorial-resume-test PRIVATE wild-profile wild-terrain SDL3::SDL3-shared Threads::Threads wild-opusfile)
  set_target_properties(wild-tutorial-resume-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-tutorial-resume-test wild-sdl wild-live convert-defense)
  if(MSVC)
    target_compile_options(wild-tutorial-resume-test PRIVATE /utf-8 /bigobj)
  elseif(MINGW)
    target_link_options(wild-tutorial-resume-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-tutorial-resume-test COMMAND wild-tutorial-resume-test)
  set_tests_properties(wild-tutorial-resume-test PROPERTIES ENVIRONMENT "SDL_AUDIO_DRIVER=dummy" TIMEOUT 150)
  # Clock experiments stay outside the redistributable runtime directory.
  set(clockDir "${CMAKE_CURRENT_BINARY_DIR}/clock-test")
  foreach(name IN ITEMS live-thread-clock live-thread-tutorial-clock live-thread-tutorial-skip live-thread-menu-save live-thread-tutorial-two-sessions hiring-clock live-thread-raid-lesson presentation-independence slow-effects presentation-pause compact-hiring-real live-thread-tutorial-focus raid-presentation-checkpoint live-thread-hiring-voice live-thread-two-raids-reminder live-thread-night-shield-voice)
    add_executable(wild-${name}-test EXCLUDE_FROM_ALL ${name}-test.cpp defense-sound.cpp water-sound.cpp)
    target_include_directories(wild-${name}-test PRIVATE "${WILD_JSON_DIR}")
    target_compile_definitions(wild-${name}-test PRIVATE WILD_VALIDATE_THREAD_CLOCK=1)
    target_link_libraries(wild-${name}-test PRIVATE wild-profile wild-terrain SDL3::SDL3-shared Threads::Threads wild-opusfile)
    set_target_properties(wild-${name}-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${clockDir}/$<CONFIG>")
    if(MSVC)
      target_compile_options(wild-${name}-test PRIVATE /utf-8)
    elseif(MINGW)
      target_link_options(wild-${name}-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
  endforeach()
  if(WILD_LIVE_VALIDATION_SOURCE_ROOT)
    add_custom_target(wild-live-clock-resources
      COMMAND ${CMAKE_COMMAND} -E copy_directory "${validationHost}" "${clockDir}/$<CONFIG>/engine"
      COMMAND ${CMAKE_COMMAND} -E copy_if_different "$<TARGET_FILE:SDL3::SDL3-shared>" "${clockDir}/$<CONFIG>"
      DEPENDS wild-live-validation SDL3::SDL3-shared VERBATIM)
    add_custom_target(wild-live-menu-save-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "$<TARGET_FILE:wild-live-thread-menu-save-test>"
      DEPENDS wild-live-clock-resources wild-live-thread-menu-save-test VERBATIM)
    add_custom_target(wild-live-presentation-pause-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-presentation-pause-test>" "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d1-two-paid-workers-before-home.json.gz"
      DEPENDS wild-live-clock-resources wild-presentation-pause-test VERBATIM)
    add_custom_target(wild-live-hiring-effects-validation
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-compact-hiring-real-test>" "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-before-growth.json.gz"
      DEPENDS wild-live-clock-resources wild-compact-hiring-real-test VERBATIM)
    add_custom_target(wild-live-raid-checkpoint-validation
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-raid-presentation-checkpoint-test>" "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-palisade-before-second-night.json.gz"
      DEPENDS wild-live-clock-resources wild-raid-presentation-checkpoint-test VERBATIM)
    target_link_libraries(wild-live-thread-night-shield-voice-test PRIVATE wild-narration)
    add_custom_target(wild-live-night-shield-voice-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-live-thread-night-shield-voice-test>"
        "${WILD_ASSET_ROOT}/tests/fixtures/desierto712-d1-guardian-crop-acquired-strike.json.gz" "${WILD_RUNTIME_DIR}/tutorial"
      DEPENDS wild-live-clock-resources wild-live-thread-night-shield-voice-test wild-tutorial-assets VERBATIM)
    target_link_libraries(wild-live-thread-hiring-voice-test PRIVATE wild-narration)
    add_custom_target(wild-live-hiring-voice-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "$<TARGET_FILE:wild-live-thread-hiring-voice-test>" "${WILD_RUNTIME_DIR}/tutorial"
      DEPENDS wild-live-clock-resources wild-live-thread-hiring-voice-test wild-tutorial-assets VERBATIM)
    add_custom_target(wild-live-two-raids-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-tutorial-fixtures.cjs"
        "$<TARGET_FILE:wild-live-thread-two-raids-reminder-test>"
        "${WILD_ASSET_ROOT}/tests/fixtures/desierto712-d1-guardian-crop-acquired-strike.json.gz"
        "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d5-center-acquired-strike.json.gz"
        "${WILD_ASSET_ROOT}/tests/fixtures/sabana-d51-worker-contact.json.gz"
      DEPENDS wild-live-clock-resources wild-live-thread-two-raids-reminder-test VERBATIM)
    add_custom_target(wild-live-focus-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "$<TARGET_FILE:wild-live-thread-tutorial-focus-test>"
      DEPENDS wild-live-clock-resources wild-live-thread-tutorial-focus-test VERBATIM)
    add_custom_target(wild-live-learning-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-tutorial-fixtures.cjs"
        "$<TARGET_FILE:wild-live-thread-tutorial-two-sessions-test>"
        "${WILD_ASSET_ROOT}/tests/fixtures/desierto712-enclosure-before-home.json.gz"
        "${WILD_ASSET_ROOT}/tests/fixtures/desierto712-enclosure-day2.json.gz"
        "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-shift-delivery.json.gz"
      DEPENDS wild-live-clock-resources wild-live-thread-tutorial-two-sessions-test VERBATIM)
    add_custom_target(wild-live-clock-validation
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=0
        "$<TARGET_FILE:wild-live-thread-clock-test>"
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "$<TARGET_FILE:wild-live-thread-tutorial-clock-test>"
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "$<TARGET_FILE:wild-live-thread-tutorial-skip-test>"
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=0
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-hiring-clock-test>" "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-before-growth.json.gz"
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-live-thread-raid-lesson-test>" "${WILD_ASSET_ROOT}/tests/fixtures/desierto712-d1-guardian-shield-acquired-strike.json.gz"
      COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy WG_NATIVE_THREAD_PAUSED=1 WG_NATIVE_THREAD_CLOCK=1 WG_NATIVE_TUTORIAL=1
        "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-live-thread-raid-lesson-test>" "${WILD_ASSET_ROOT}/tests/fixtures/sabana-d51-worker-contact.json.gz" --shield
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-presentation-independence-test>" "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d1-two-paid-workers-before-home.json.gz"
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/live-water-test.cjs"
        "$<TARGET_FILE:wild-slow-effects-test>" "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d1-two-paid-workers-before-home.json.gz"
      DEPENDS wild-live-clock-resources wild-slow-effects-test wild-presentation-independence-test wild-live-thread-clock-test wild-live-thread-tutorial-clock-test
              wild-hiring-clock-test wild-live-thread-raid-lesson-test
              wild-live-thread-tutorial-skip-test VERBATIM)
  endif()
  target_sources(wild-visual-view-test PRIVATE defense-sound.cpp water-sound.cpp)
  target_link_libraries(wild-visual-view-test PRIVATE wild-opusfile)
  target_link_libraries(wild-visual-view-test PRIVATE wild-terrain)
  target_sources(wild-live-test PRIVATE defense-sound.cpp water-sound.cpp)
  target_link_libraries(wild-live-test PRIVATE wild-opusfile)
  add_dependencies(wild-live-test convert-defense)
  set_tests_properties(wild-live-test PROPERTIES ENVIRONMENT "SDL_AUDIO_DRIVER=dummy")
  target_sources(wild-live-thread-control-test PRIVATE defense-sound.cpp water-sound.cpp)
  target_link_libraries(wild-live-thread-control-test PRIVATE wild-opusfile)
  target_link_libraries(wild-live-thread-control-test PRIVATE wild-terrain)
  add_dependencies(wild-live-thread-control-test convert-defense)
  set_tests_properties(wild-live-thread-control-test PROPERTIES ENVIRONMENT "SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=1;WG_NATIVE_THREAD_PAUSED=1")
  target_sources(wild-live-control-test PRIVATE defense-sound.cpp water-sound.cpp)
  target_link_libraries(wild-live-control-test PRIVATE wild-opusfile)
  target_link_libraries(wild-live-control-test PRIVATE wild-terrain)
  add_dependencies(wild-live-control-test convert-defense)
  set_tests_properties(wild-live-control-test PROPERTIES ENVIRONMENT "SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=0")
  # Decompress once at build time. CTest invokes the SDL executable directly,
  # including on systems where Node is absent from the test environment.
  function(wild_live_field_test mode fixture timeout)
    set(file "live-${mode}.json")
    set(snapshot "${CMAKE_CURRENT_BINARY_DIR}/${file}")
    wild_unpack_fixture("${WILD_ASSET_ROOT}/tests/fixtures/${fixture}.json.gz" "${snapshot}")
    target_sources(wild-live-control-test PRIVATE "${snapshot}")
    add_test(NAME wild-live-${mode}-test COMMAND wild-live-control-test "--${mode}" "${file}")
    set_tests_properties(wild-live-${mode}-test PROPERTIES
      ENVIRONMENT "SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=0" TIMEOUT ${timeout})
  endfunction()
  wild_live_field_test(water manglares712-mid-water 60)
  wild_live_field_test(harvest sabana714-d3-before-paid-harvest 75)
  wild_live_field_test(late-harvest sabana714-mid-harvest 75)
  add_test(NAME wild-water-audio-projection-test COMMAND "${NODE_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/water-audio-test.cjs" "${WILD_ASSET_ROOT}")
  add_test(NAME wild-sow-audio-projection-test COMMAND "${NODE_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/water-audio-test.cjs" "${WILD_ASSET_ROOT}" sow)
  add_test(NAME wild-harvest-audio-projection-test COMMAND "${NODE_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/water-audio-test.cjs" "${WILD_ASSET_ROOT}" harvest)
  set_tests_properties(wild-water-audio-projection-test wild-sow-audio-projection-test
    wild-harvest-audio-projection-test PROPERTIES TIMEOUT 60)
  add_test(NAME wild-defense-test COMMAND "${host}/node.exe"
    "${CMAKE_CURRENT_SOURCE_DIR}/defense-test.cjs" "${host}"
    "${WILD_ASSET_ROOT}/tests/fixtures/sabana714-d5-center-moving-approach.json.gz")
  set_tests_properties(wild-defense-test PROPERTIES TIMEOUT 75)
endif()

# Use the same music package for the normal executable and the isolated clock tests.
set(music_dir "${CMAKE_CURRENT_BINARY_DIR}/gameplay-opus")
set(cue_dir "${CMAKE_CURRENT_SOURCE_DIR}/art/gameplay-events")
file(GLOB cue_files CONFIGURE_DEPENDS "${cue_dir}/audio/A/*.wav" "${cue_dir}/audio/B/*.wav")
list(LENGTH cue_files cue_count)
if(NOT cue_count EQUAL 44)
  message(FATAL_ERROR "Expected 22 gameplay cues in each bank")
endif()
execute_process(COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-gameplay-music.cjs"
  --inputs "${WILD_ASSET_ROOT}" OUTPUT_VARIABLE score_sources COMMAND_ERROR_IS_FATAL ANY)
string(JSON score_count LENGTH "${score_sources}")
math(EXPR score_last "${score_count}-1")
set(score_inputs)
foreach(i RANGE 0 ${score_last})
  string(JSON name GET "${score_sources}" ${i})
  list(APPEND score_inputs "${name}")
endforeach()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
  convert-gameplay-music.cjs "${WILD_ASSET_ROOT}/public/content/music-a.json"
  "${WILD_ASSET_ROOT}/public/content/music-b.json")
set(score_files "${music_dir}/a.wrs" "${music_dir}/b.wrs" "${music_dir}/index.json")
add_custom_command(OUTPUT ${score_files}
  COMMAND ${CMAKE_COMMAND} -E env "WG_FFMPEG=${WILD_FFMPEG}" "${NODE_EXECUTABLE}"
          "${CMAKE_CURRENT_SOURCE_DIR}/convert-gameplay-music.cjs" "${WILD_ASSET_ROOT}" "${music_dir}"
  DEPENDS ${score_inputs} audio/music-bank.cjs resources/pack.cjs audio/opus.cjs "${WILD_FFMPEG}" VERBATIM)
set(converted_cues "${music_dir}/cortes.json")
foreach(cue IN LISTS cue_files)
  file(RELATIVE_PATH rel "${cue_dir}" "${cue}")
  string(REPLACE ".wav" ".opus" rel "${rel}")
  list(APPEND converted_cues "${music_dir}/${rel}")
endforeach()
add_custom_command(OUTPUT ${converted_cues}
  COMMAND ${CMAKE_COMMAND} -E env "WG_FFMPEG=${WILD_FFMPEG}" "${NODE_EXECUTABLE}"
          "${CMAKE_CURRENT_SOURCE_DIR}/audio/convert-cues.cjs" "${cue_dir}" "${music_dir}"
  DEPENDS ${cue_files} "${cue_dir}/cortes.json" audio/convert-cues.cjs audio/encode.cjs audio/opus.cjs
          "${WILD_FFMPEG}" VERBATIM)
add_custom_target(wild-gameplay-music
  COMMAND "${CMAKE_COMMAND}" -E copy_directory_if_different "${music_dir}" "${WILD_RUNTIME_DIR}/gameplay-music"
  DEPENDS ${score_files} ${converted_cues} VERBATIM)
function(enable_gameplay_music target)
  target_compile_definitions(${target} PRIVATE WILD_GAMEPLAY_MUSIC=1)
  target_link_libraries(${target} PRIVATE Threads::Threads wild-opusfile)
  add_dependencies(${target} wild-gameplay-music)
endfunction()
enable_gameplay_music(wild-native)
if(BUILD_TESTING)
  foreach(kind IN ITEMS cues real)
    add_executable(wild-gameplay-music-${kind}-test gameplay-music-${kind}-test.cpp)
    enable_gameplay_music(wild-gameplay-music-${kind}-test)
    target_compile_features(wild-gameplay-music-${kind}-test PRIVATE cxx_std_17)
    target_include_directories(wild-gameplay-music-${kind}-test PRIVATE "${WILD_JSON_DIR}")
    target_link_libraries(wild-gameplay-music-${kind}-test PRIVATE SDL3::SDL3-shared)
    add_dependencies(wild-gameplay-music-${kind}-test wild-sdl)
    set_target_properties(wild-gameplay-music-${kind}-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    if(MINGW)
      target_link_options(wild-gameplay-music-${kind}-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
    add_test(NAME wild-gameplay-music-${kind}-test COMMAND wild-gameplay-music-${kind}-test "${WILD_RUNTIME_DIR}/gameplay-music")
    set_tests_properties(wild-gameplay-music-${kind}-test PROPERTIES TIMEOUT 180 ENVIRONMENT "SDL_AUDIO_DRIVER=dummy")
  endforeach()
endif()
if(BUILD_TESTING)
  add_test(NAME wild-music-facts-test
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/check-music-facts.cjs" "${WILD_ASSET_ROOT}")
  add_test(NAME wild-gameplay-music-package-test
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/gameplay-music-package-test.cjs" "${WILD_ASSET_ROOT}")
endif()

if(BUILD_TESTING AND WIN32)
  set_tests_properties(wild-gameplay-music-package-test PROPERTIES ENVIRONMENT "WG_FFMPEG=${WILD_FFMPEG}" TIMEOUT 240)
  add_executable(wild-music-window-test EXCLUDE_FROM_ALL music-window-test.cpp)
  target_compile_features(wild-music-window-test PRIVATE cxx_std_17)
  target_include_directories(wild-music-window-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-music-window-test PRIVATE Threads::Threads wild-opusfile)
  set_target_properties(wild-music-window-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/music-test/$<CONFIG>")
  if(MINGW)
    target_link_options(wild-music-window-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_executable(wild-wrap-blend-test EXCLUDE_FROM_ALL wrap-blend-test.cpp)
  target_compile_features(wild-wrap-blend-test PRIVATE cxx_std_17)
  target_include_directories(wild-wrap-blend-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-wrap-blend-test PRIVATE Threads::Threads SDL3::SDL3-shared
    wild-opusfile)
  set_target_properties(wild-wrap-blend-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-wrap-blend-test wild-sdl)
  if(MINGW)
    target_link_options(wild-wrap-blend-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_custom_target(wild-music-window-validation
    COMMAND ${CMAKE_COMMAND} -E env "WG_FFMPEG=${WILD_FFMPEG}" "${NODE_EXECUTABLE}"
      "${CMAKE_CURRENT_SOURCE_DIR}/music-window-test.cjs"
      "$<TARGET_FILE:wild-music-window-test>" "${CMAKE_CURRENT_BINARY_DIR}/gameplay-opus"
    COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy "$<TARGET_FILE:wild-gameplay-music-player-test>" "${CMAKE_CURRENT_BINARY_DIR}/gameplay-opus"
    COMMAND ${CMAKE_COMMAND} -E env SDL_AUDIO_DRIVER=dummy "$<TARGET_FILE:wild-wrap-blend-test>" "${CMAKE_CURRENT_BINARY_DIR}/gameplay-opus"
    DEPENDS wild-gameplay-music wild-music-window-test wild-gameplay-music-player-test wild-wrap-blend-test VERBATIM)
endif()
