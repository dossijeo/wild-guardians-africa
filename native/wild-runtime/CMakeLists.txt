cmake_minimum_required(VERSION 3.21)
set(WILD_ASSET_ROOT "" CACHE PATH "Wild Guardians repository containing public and node_modules/sharp")
option(WILD_CAMPAIGN_DATA_ONLY "Prepare campaign headers without a game toolchain" OFF)
if(WILD_CAMPAIGN_DATA_ONLY)
  project(WildCampaignData LANGUAGES NONE)
  include(campaign/data.cmake)
  return()
endif()
project(WildNative LANGUAGES C CXX)

if(NOT WIN32)
  message(FATAL_ERROR "Wild Native requires Windows and Direct3D 12")
endif()

find_package(SDL3 3.4 CONFIG REQUIRED COMPONENTS SDL3-shared)
include(CTest)
option(WILD_OFFLINE_SHADERS "Generate Wild Renderer shader artifacts" OFF)
add_subdirectory(shaders)

if(NOT EXISTS "${WILD_ASSET_ROOT}/public/content/menu.json")
  message(FATAL_ERROR "Set WILD_ASSET_ROOT to the Wild Guardians repository")
endif()
find_program(NODE_EXECUTABLE NAMES node REQUIRED)
file(READ "${WILD_ASSET_ROOT}/public/content/menu.json" WILD_MENU_MANIFEST)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${WILD_ASSET_ROOT}/public/content/menu.json")
string(JSON WILD_TOTEM GET "${WILD_MENU_MANIFEST}" totem)
if(NOT WILD_TOTEM MATCHES "^/assets/[a-zA-Z0-9._-]+[.]glb$")
  message(FATAL_ERROR "Invalid totem path in menu manifest")
endif()
set(WILD_PACKAGE "${CMAKE_CURRENT_BINARY_DIR}/generated/wild-menu.wgn")
set(WILD_UI_PACKAGE "${CMAKE_CURRENT_BINARY_DIR}/generated/wild-ui.wgu")
set(WILD_UI_CONVERTER "${CMAKE_CURRENT_SOURCE_DIR}/convert-ui.cjs")
set(WILD_UI_LOCK "${CMAKE_CURRENT_SOURCE_DIR}/package-lock.json")
if(NOT EXISTS "${WILD_UI_CONVERTER}")
  message(FATAL_ERROR "Falta convert-ui.cjs del módulo de atlas")
endif()
execute_process(COMMAND "${NODE_EXECUTABLE}" "${WILD_UI_CONVERTER}" --inputs "${WILD_ASSET_ROOT}"
  RESULT_VARIABLE WILD_UI_INPUTS_STATUS OUTPUT_VARIABLE WILD_UI_INPUTS_JSON ERROR_VARIABLE WILD_UI_INPUTS_ERROR)
if(NOT WILD_UI_INPUTS_STATUS EQUAL 0)
  message(FATAL_ERROR "No se pudieron obtener dependencias del atlas: ${WILD_UI_INPUTS_ERROR}")
endif()
string(JSON WILD_UI_INPUTS_COUNT LENGTH "${WILD_UI_INPUTS_JSON}")
set(WILD_UI_INPUTS)
if(WILD_UI_INPUTS_COUNT GREATER 0)
  math(EXPR WILD_UI_INPUTS_LAST "${WILD_UI_INPUTS_COUNT}-1")
  foreach(I RANGE 0 ${WILD_UI_INPUTS_LAST})
    string(JSON WILD_UI_INPUT GET "${WILD_UI_INPUTS_JSON}" ${I})
    file(TO_CMAKE_PATH "${WILD_UI_INPUT}" WILD_UI_INPUT_CMAKE)
    list(APPEND WILD_UI_INPUTS "${WILD_UI_INPUT_CMAKE}")
  endforeach()
endif()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${WILD_UI_CONVERTER}" "${WILD_UI_LOCK}" ${WILD_UI_INPUTS})
add_custom_command(OUTPUT "${WILD_UI_PACKAGE}"
  COMMAND ${CMAKE_COMMAND} -E make_directory "${CMAKE_CURRENT_BINARY_DIR}/generated"
  COMMAND "${NODE_EXECUTABLE}" "${WILD_UI_CONVERTER}" "${WILD_ASSET_ROOT}" "${WILD_UI_PACKAGE}"
  DEPENDS "${WILD_UI_CONVERTER}" "${WILD_UI_LOCK}" ${WILD_UI_INPUTS} VERBATIM)
add_custom_command(OUTPUT "${WILD_PACKAGE}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-assets.cjs" "${WILD_ASSET_ROOT}" "${WILD_PACKAGE}"
  DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/convert-assets.cjs" atlas-codec.cjs
    "${WILD_ASSET_ROOT}/public/content/menu.json" "${WILD_ASSET_ROOT}/public${WILD_TOTEM}"
    "${WILD_ASSET_ROOT}/public/menu/art/sanctuary-ground-v1.webp"
    "${WILD_ASSET_ROOT}/public/menu/art/sanctuary-valley-v1.png"
    "${WILD_ASSET_ROOT}/public/menu/art/sanctuary-foreground-v1.png"
  VERBATIM)
set(WILD_RUNTIME_DIR "${CMAKE_CURRENT_BINARY_DIR}/bin/$<CONFIG>")
add_custom_target(wild-assets
  COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WILD_PACKAGE}" "${WILD_RUNTIME_DIR}/wild-menu.wgn"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WILD_UI_PACKAGE}" "${WILD_RUNTIME_DIR}/wild-ui.wgu"
  DEPENDS "${WILD_PACKAGE}" "${WILD_UI_PACKAGE}" VERBATIM)
add_executable(wild-native main.cpp assets.h menu-renderer.h wild-ui.h wild-menu.h ui-renderer.h)
set_target_properties(wild-native PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
add_dependencies(wild-native wild-assets)
target_compile_features(wild-native PRIVATE cxx_std_17)
if(MSVC)
  target_compile_options(wild-native PRIVATE /utf-8)
endif()
target_link_libraries(wild-native PRIVATE SDL3::SDL3-shared wild-dxbc)
if(MINGW)
  target_link_options(wild-native PRIVATE -static-libgcc -static-libstdc++)
endif()
add_custom_target(wild-sdl
  COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different
    $<TARGET_FILE:SDL3::SDL3-shared> "${WILD_RUNTIME_DIR}"
  VERBATIM)
add_dependencies(wild-native wild-sdl)
if(BUILD_TESTING)
  add_executable(wild-atmosphere-test atmosphere-test.cpp)
  set_target_properties(wild-atmosphere-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  target_compile_features(wild-atmosphere-test PRIVATE cxx_std_17)
  target_link_libraries(wild-atmosphere-test PRIVATE SDL3::SDL3-shared wild-dxbc)
  add_dependencies(wild-atmosphere-test wild-assets wild-sdl)
  if(MSVC)
    target_compile_options(wild-atmosphere-test PRIVATE /utf-8)
  endif()
  if(MINGW)
    target_link_options(wild-atmosphere-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-atmosphere-test COMMAND wild-atmosphere-test)
  set_tests_properties(wild-atmosphere-test PROPERTIES TIMEOUT 30 RESOURCE_LOCK wild-native-gpu)
  add_executable(wild-frame-trace-test frame-trace-test.cpp)
  target_compile_features(wild-frame-trace-test PRIVATE cxx_std_17)
  if(MINGW)
    target_link_options(wild-frame-trace-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-frame-trace-test COMMAND wild-frame-trace-test
           "${CMAKE_CURRENT_BINARY_DIR}/trace-test.csv")
  add_executable(wild-resource-test resources/archive-test.cpp)
  target_compile_features(wild-resource-test PRIVATE cxx_std_17)
  if(MINGW)
    target_link_options(wild-resource-test PRIVATE -static)
  endif()
  add_test(NAME wild-resource-test COMMAND "${NODE_EXECUTABLE}"
           "${CMAKE_CURRENT_SOURCE_DIR}/resources/archive-test.cjs" "$<TARGET_FILE:wild-resource-test>")
  add_test(NAME wild-menu-fence-correlation-test COMMAND "${NODE_EXECUTABLE}" --test
           "${CMAKE_CURRENT_SOURCE_DIR}/menu-fence-correlate.test.cjs")
  add_test(NAME wild-trace-summary-test COMMAND "${NODE_EXECUTABLE}" --test
           "${CMAKE_CURRENT_SOURCE_DIR}/trace-summary.test.cjs")
  add_test(NAME wild-tutorial-voices-test COMMAND "${NODE_EXECUTABLE}"
           "${CMAKE_CURRENT_SOURCE_DIR}/tutorial-audio-audit.cjs" "${WILD_ASSET_ROOT}")
  add_executable(wild-journey-test journey-test.cpp)
  target_compile_features(wild-journey-test PRIVATE cxx_std_17)
  if(MINGW)
    target_link_options(wild-journey-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-journey-test COMMAND wild-journey-test)
  add_executable(wild-slot-photo-test slot-photo-test.cpp)
  set_target_properties(wild-slot-photo-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  target_compile_features(wild-slot-photo-test PRIVATE cxx_std_17)
  target_link_libraries(wild-slot-photo-test PRIVATE SDL3::SDL3-shared)
  if(MINGW)
    target_link_options(wild-slot-photo-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_dependencies(wild-slot-photo-test wild-sdl)
  add_test(NAME wild-slot-photo-test COMMAND wild-slot-photo-test)
  set_tests_properties(wild-slot-photo-test PROPERTIES TIMEOUT 30 RESOURCE_LOCK wild-native-gpu)
  add_executable(wild-menu-test wild-menu-test.cpp)
  set_target_properties(wild-menu-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  target_compile_features(wild-menu-test PRIVATE cxx_std_17)
  target_link_libraries(wild-menu-test PRIVATE SDL3::SDL3-shared)
  if(MSVC)
    target_compile_options(wild-menu-test PRIVATE /utf-8)
  endif()
  if(MINGW)
    target_link_options(wild-menu-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_dependencies(wild-menu-test wild-sdl)
  add_test(NAME wild-menu-test COMMAND wild-menu-test)
  set_tests_properties(wild-menu-test PROPERTIES TIMEOUT 30)
  add_test(NAME wild-native-smoke COMMAND wild-native --smoke)
  set_tests_properties(wild-native-smoke PROPERTIES TIMEOUT 30 RESOURCE_LOCK wild-native-gpu)
  add_test(NAME wild-native-smoke-input COMMAND wild-native --smoke-input)
  set_tests_properties(wild-native-smoke-input PROPERTIES TIMEOUT 30 RESOURCE_LOCK wild-native-gpu)
endif()
include(audio/codec.cmake)
include(library.cmake)
target_link_libraries(wild-viewers PRIVATE wild-opusfile)
include(loading.cmake)
include(opening.cmake)
include(ambient.cmake)
include(world.cmake)
function(wild_unpack_fixture compressed snapshot)
  add_custom_command(OUTPUT "${snapshot}"
    COMMAND "${NODE_EXECUTABLE}" -e
      "const fs=require('node:fs');fs.writeFileSync(process.argv[2],require('node:zlib').gunzipSync(fs.readFileSync(process.argv[1])))"
      "${compressed}" "${snapshot}"
    DEPENDS "${compressed}"
    VERBATIM)
endfunction()
include(live.cmake)
include(session-tests.cmake)
include(guardian-face.cmake)
include(tutorial.cmake)
if(BUILD_TESTING)
  add_executable(wild-voice-codec-test audio/clip-test.cpp)
  target_compile_features(wild-voice-codec-test PRIVATE cxx_std_17)
  target_include_directories(wild-voice-codec-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-voice-codec-test PRIVATE wild-opusfile)
  add_dependencies(wild-voice-codec-test wild-library wild-tutorial-assets)
  if(MINGW)
    target_link_options(wild-voice-codec-test PRIVATE -static)
  endif()
  add_test(NAME wild-voice-codec-test COMMAND wild-voice-codec-test "${WILD_RUNTIME_DIR}")
endif()
include(validation-stage.cmake)

file(GLOB WILD_ACTOR_SOURCES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/actors/*.mjs")

# Offline animation resources for native validation. Keep them out of the game
# until the runtime consumes them instead of receiving individual bone matrices.
set(WILD_MOTION_DIR "${CMAKE_CURRENT_BINARY_DIR}/motion-packs/$<CONFIG>")
set(WILD_MOTION_PACKS)
set(WILD_MOTION_INPUTS "${WILD_ASSET_ROOT}/package-lock.json")
foreach(species warthog hyena buffalo lion rhino)
  list(APPEND WILD_MOTION_PACKS "${WILD_MOTION_DIR}/${species}.wgm2" "${WILD_MOTION_DIR}/${species}.wgs1" "${WILD_MOTION_DIR}/${species}.wgc1"
    "${WILD_MOTION_DIR}/${species}.recovery.wgs1" "${WILD_MOTION_DIR}/${species}.contact.wgs1")
  list(APPEND WILD_MOTION_INPUTS
    "${WILD_ASSET_ROOT}/public/content/character-preview/${species}/preview.glb")
endforeach()
add_custom_command(OUTPUT ${WILD_MOTION_PACKS}
  COMMAND "${CMAKE_COMMAND}" -E make_directory "${WILD_MOTION_DIR}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-motion.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_MOTION_DIR}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-support.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_MOTION_DIR}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-colliders.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_MOTION_DIR}"
  DEPENDS animation/export-motion.mjs animation/export-support.mjs animation/export-colliders.mjs
    "${WILD_ASSET_ROOT}/src/simulation/beast-ragdoll.js"
    "${WILD_ASSET_ROOT}/public/content/animal-actions.json" "${WILD_ASSET_ROOT}/src/rendering/actor-contact-masks.js"
    ${WILD_MOTION_INPUTS} ${WILD_ACTOR_SOURCES}
  VERBATIM)
set(WILD_ACTIONS_HEADER "${CMAKE_CURRENT_BINARY_DIR}/actions-data.h")
add_custom_command(OUTPUT "${WILD_ACTIONS_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-actions.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_ACTIONS_HEADER}"
  DEPENDS animation/export-actions.mjs "${WILD_ASSET_ROOT}/public/content/animal-actions.json"
  VERBATIM)
set(WILD_IMPACT_HEADER "${CMAKE_CURRENT_BINARY_DIR}/impact-data.h")
add_custom_command(OUTPUT "${WILD_IMPACT_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-impact.mjs"
    "${WILD_BALANCE_JSON}" "${WILD_IMPACT_HEADER}"
  DEPENDS animation/export-impact.mjs "${WILD_BALANCE_JSON}"
  VERBATIM)
set(WILD_RAGDOLL_HEADER "${CMAKE_CURRENT_BINARY_DIR}/ragdoll-data.h")
add_custom_command(OUTPUT "${WILD_RAGDOLL_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-ragdoll.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_RAGDOLL_HEADER}"
  DEPENDS animation/export-ragdoll.mjs "${WILD_ASSET_ROOT}/src/simulation/beast-ragdoll.js"
  VERBATIM)
set(WILD_RECOVERY_SOURCE "${WILD_ASSET_ROOT}/public/content/guardian/recovery")
foreach(file recovery.json recovery.bin)
  add_custom_command(OUTPUT "${WILD_MOTION_DIR}/${file}"
    COMMAND "${CMAKE_COMMAND}" -E make_directory "${WILD_MOTION_DIR}"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different "${WILD_RECOVERY_SOURCE}/${file}" "${WILD_MOTION_DIR}/${file}"
    DEPENDS "${WILD_RECOVERY_SOURCE}/${file}" VERBATIM)
  list(APPEND WILD_MOTION_PACKS "${WILD_MOTION_DIR}/${file}")
endforeach()
add_custom_target(wild-motion-packs DEPENDS ${WILD_MOTION_PACKS} "${WILD_ACTIONS_HEADER}"
  "${WILD_IMPACT_HEADER}" "${WILD_RAGDOLL_HEADER}")

# Platform-independent native motion. No SDL, renderer or scripting dependency.
include(motion-libraries.cmake)

set(WILD_WALK_HEADER "${CMAKE_CURRENT_BINARY_DIR}/walk-data.h")
add_custom_command(OUTPUT "${WILD_WALK_HEADER}"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/export-walk.mjs"
    "${WILD_ASSET_ROOT}" "${WILD_WALK_HEADER}"
  DEPENDS animation/export-walk.mjs ${WILD_ACTOR_SOURCES} ${WILD_MOTION_INPUTS}
  VERBATIM)
function(enable_native_animals target)
  target_compile_definitions(${target} PRIVATE WILD_NATIVE_ANIMALS=1)
  target_sources(${target} PRIVATE "${WILD_WALK_HEADER}" "${WILD_ACTIONS_HEADER}" "${WILD_IMPACT_HEADER}")
  target_include_directories(${target} PRIVATE "${CMAKE_CURRENT_BINARY_DIR}"
    "${CMAKE_CURRENT_SOURCE_DIR}/animation" "${CMAKE_CURRENT_SOURCE_DIR}/physics")
  target_link_libraries(${target} PRIVATE wild-animation wild-physics)
endfunction()
enable_native_animals(wild-native)
target_compile_definitions(wild-native PRIVATE WILD_NATIVE_IMPACTS=1)
# Runtime impact playback needs recovery support, but not the offline contact fixtures.
add_custom_target(wild-runtime-ordinary-motion
  COMMAND "${CMAKE_COMMAND}" -E make_directory "${WILD_RUNTIME_DIR}/motion-packs"
  DEPENDS wild-motion-packs VERBATIM)
foreach(species warthog hyena buffalo lion rhino)
  foreach(ext wgm2 wgs1 wgc1 recovery.wgs1)
    add_custom_command(TARGET wild-runtime-ordinary-motion POST_BUILD
      COMMAND "${CMAKE_COMMAND}" -E copy_if_different
        "${WILD_MOTION_DIR}/${species}.${ext}" "${WILD_RUNTIME_DIR}/motion-packs/${species}.${ext}"
      VERBATIM)
  endforeach()
endforeach()
add_custom_command(TARGET wild-runtime-ordinary-motion POST_BUILD
  COMMAND "${CMAKE_COMMAND}" -E copy_if_different "${WILD_MOTION_DIR}/recovery.bin"
    "${WILD_MOTION_DIR}/recovery.json" "${WILD_RUNTIME_DIR}/motion-packs/"
  VERBATIM)
add_dependencies(wild-native wild-runtime-ordinary-motion)

if(BUILD_TESTING)
  target_link_libraries(wild-world-render-test PRIVATE wild-animation wild-physics)
  find_package(Threads REQUIRED)
  set(motion_tests motion-test campaign-animal-test project-palette-test render-palette-test exchange-test palette-stream-test palette-exchange-test playback-test palette-upload-test animal-state-test grounded-playback-test impact-pose-test rise-ground-test rise-cloth-test rise-contacts-test)
  set(physics_tests pair-test roll-clock-test roll-drive-test fall-rest-test roll-orientation-test impact-test ragdoll-test body-test launch-test collider-shape-test collider-asset-test fitted-launch-test body-mass-test rigid-body-test hinge-test plane-contact-test terrain-contact-test fall-test contact-offset-test)
  foreach(test IN ITEMS animation-test clip-test recovery-test motion-asset-test walk-test support-test ${physics_tests} ${motion_tests})
    if(test IN_LIST physics_tests)
      add_executable(wild-${test} physics/${test}.cpp)
      target_link_libraries(wild-${test} PRIVATE wild-physics)
    elseif(test IN_LIST motion_tests)
      add_executable(wild-${test} motion/${test}.cpp)
    else()
      add_executable(wild-${test} animation/tests/${test}.cpp)
    endif()
    if(NOT test IN_LIST physics_tests)
      target_link_libraries(wild-${test} PRIVATE wild-animation)
    endif()
    if(MINGW)
      target_link_options(wild-${test} PRIVATE -static-libgcc -static-libstdc++)
    endif()
    add_test(NAME wild-${test} COMMAND wild-${test})
    set_tests_properties(wild-${test} PROPERTIES TIMEOUT 20)
  endforeach()
  target_link_libraries(wild-rise-contacts-test PRIVATE wild-physics)
  target_link_libraries(wild-body-test PRIVATE wild-animation)
  target_sources(wild-world-render-test PRIVATE "${WILD_WALK_HEADER}" "${WILD_ACTIONS_HEADER}"
    "${WILD_IMPACT_HEADER}" "${WILD_RAGDOLL_HEADER}")
  target_include_directories(wild-world-render-test PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/physics")
  target_include_directories(wild-world-render-test PRIVATE "${CMAKE_CURRENT_BINARY_DIR}"
    "${CMAKE_CURRENT_SOURCE_DIR}/animation")
  add_executable(wild-defense-view-test defense-view-test.cpp)
  target_compile_features(wild-defense-view-test PRIVATE cxx_std_17)
  target_include_directories(wild-defense-view-test PRIVATE "${WILD_JSON_DIR}")
  if(MINGW)
    target_link_options(wild-defense-view-test PRIVATE -static)
  endif()
  add_test(NAME wild-defense-view-test COMMAND wild-defense-view-test)
  add_executable(wild-guardian-summon-test guardian-summon-test.cpp)
  target_compile_features(wild-guardian-summon-test PRIVATE cxx_std_17)
  target_include_directories(wild-guardian-summon-test PRIVATE "${WILD_JSON_DIR}")
  if(MINGW)
    target_link_options(wild-guardian-summon-test PRIVATE -static)
  endif()
  add_test(NAME wild-guardian-summon-test COMMAND wild-guardian-summon-test)
  add_executable(wild-web-actor-view-test webgpu/actor-view-test.cpp "${WILD_ACTIONS_HEADER}")
  target_compile_features(wild-web-actor-view-test PRIVATE cxx_std_17)
  target_include_directories(wild-web-actor-view-test PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/generated" "${CMAKE_CURRENT_SOURCE_DIR}")
  if(MINGW)
    target_link_options(wild-web-actor-view-test PRIVATE -static)
  endif()
  add_test(NAME wild-web-actor-view-test COMMAND wild-web-actor-view-test)
  target_sources(wild-animation-test PRIVATE "${WILD_WALK_HEADER}" "${WILD_ACTIONS_HEADER}"
    "${WILD_IMPACT_HEADER}" "${WILD_RAGDOLL_HEADER}")
  target_link_libraries(wild-animation-test PRIVATE wild-physics wild-terrain)
  target_include_directories(wild-animation-test PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/physics")
  target_include_directories(wild-animation-test PRIVATE "${CMAKE_CURRENT_BINARY_DIR}"
    "${CMAKE_CURRENT_SOURCE_DIR}/animation")
  target_include_directories(wild-animation-test PRIVATE "${WILD_JSON_DIR}")
  target_include_directories(wild-campaign-animal-test PRIVATE "${WILD_JSON_DIR}")
  set(raid_source "${WILD_ASSET_ROOT}/tests/fixtures/sabana712-blessed-millet.json.gz")
  set(raid_snapshot "${CMAKE_CURRENT_BINARY_DIR}/raid-motion.json")
  wild_unpack_fixture("${raid_source}" "${raid_snapshot}")
  target_sources(wild-world-render-test PRIVATE "${raid_snapshot}")
  add_dependencies(wild-world-render-test wild-motion-packs)
  add_test(NAME wild-raid-motion-test COMMAND wild-world-render-test --raid-motion
    "${WILD_MOTION_DIR}" "${raid_snapshot}")
  set_tests_properties(wild-raid-motion-test PROPERTIES RESOURCE_LOCK wild-native-gpu TIMEOUT 60)
  add_executable(wild-worker-bank-test worker-bank-test.cpp)
  enable_native_animals(wild-worker-bank-test)
  target_include_directories(wild-worker-bank-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-worker-bank-test PRIVATE SDL3::SDL3-shared Threads::Threads)
  add_dependencies(wild-worker-bank-test convert-actors wild-sdl)
  set_target_properties(wild-worker-bank-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  if(MSVC)
    target_compile_options(wild-worker-bank-test PRIVATE /utf-8)
  elseif(MINGW)
    target_link_options(wild-worker-bank-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-worker-bank-test COMMAND wild-worker-bank-test "${WILD_RUNTIME_DIR}/world/actors")
  add_executable(wild-acting-test acting-test.cpp)
  enable_native_animals(wild-acting-test)
  target_include_directories(wild-acting-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-acting-test PRIVATE SDL3::SDL3-shared Threads::Threads)
  add_dependencies(wild-acting-test wild-motion-packs wild-tutorial-assets convert-actors wild-sdl)
  set_target_properties(wild-acting-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  if(MSVC)
    target_compile_options(wild-acting-test PRIVATE /utf-8)
  elseif(MINGW)
    target_link_options(wild-acting-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-acting-test COMMAND wild-acting-test "${guardianTracks}" "${WILD_MOTION_DIR}"
    "${WILD_RUNTIME_DIR}/world/actors/youngFemale.wga")
  set_tests_properties(wild-acting-test PROPERTIES TIMEOUT 30)
  add_executable(wild-live-hit-test motion/live-hit-test.cpp)
  target_include_directories(wild-live-hit-test PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_SOURCE_DIR}/physics")
  add_executable(wild-shared-impact-test animation/tests/shared-impact-test.cpp)
  enable_native_animals(wild-shared-impact-test)
  add_dependencies(wild-shared-impact-test wild-motion-packs)
  add_executable(wild-campaign-frame-test campaign-physics/frame-reader-test.cpp)
  target_include_directories(wild-campaign-frame-test PRIVATE "${WILD_JSON_DIR}")
  add_test(NAME wild-campaign-frame-test COMMAND wild-campaign-frame-test)
  add_executable(wild-campaign-body-test campaign-physics/frame-body-test.cpp)
  target_include_directories(wild-campaign-body-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-campaign-body-test PRIVATE Threads::Threads)
  add_test(NAME wild-campaign-body-test COMMAND wild-campaign-body-test)
  foreach(target wild-live-hit-test wild-shared-impact-test wild-campaign-frame-test wild-campaign-body-test)
    if(MSVC)
      target_compile_options(${target} PRIVATE /utf-8)
    elseif(MINGW)
      target_link_options(${target} PRIVATE -static-libgcc -static-libstdc++)
    endif()
  endforeach()
  add_test(NAME wild-live-hit-test COMMAND wild-live-hit-test)
  add_test(NAME wild-shared-impact-test COMMAND wild-shared-impact-test "${WILD_MOTION_DIR}")
  add_executable(wild-live-animal-test live-animal-test.cpp "${WILD_ACTIONS_HEADER}" "${raid_snapshot}")
  target_include_directories(wild-live-animal-test PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}")
  enable_native_animals(wild-live-animal-test)
  target_link_libraries(wild-live-animal-test PRIVATE wild-terrain SDL3::SDL3-shared Threads::Threads)
  add_dependencies(wild-live-animal-test wild-motion-packs)
  set_target_properties(wild-live-animal-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-live-animal-test wild-sdl wild-live)
  if(MSVC)
    target_compile_options(wild-live-animal-test PRIVATE /utf-8)
  elseif(MINGW)
    target_link_options(wild-live-animal-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-live-animal-test COMMAND wild-live-animal-test "${raid_snapshot}" "${WILD_MOTION_DIR}")
  set_tests_properties(wild-live-animal-test PROPERTIES TIMEOUT 90)
  add_executable(wild-impact-launch-test animation/tests/impact-launch-test.cpp "${WILD_RAGDOLL_HEADER}")
  enable_native_animals(wild-impact-launch-test)
  add_dependencies(wild-impact-launch-test wild-motion-packs)
  if(MSVC)
    target_compile_options(wild-impact-launch-test PRIVATE /utf-8)
  elseif(MINGW)
    target_link_options(wild-impact-launch-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-impact-launch-test COMMAND wild-impact-launch-test "${WILD_MOTION_DIR}")
  add_executable(wild-live-guardian-test live-guardian-test.cpp "${raid_snapshot}" "${WILD_RAGDOLL_HEADER}")
  enable_native_animals(wild-live-guardian-test)
  target_include_directories(wild-live-guardian-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-live-guardian-test PRIVATE wild-terrain SDL3::SDL3-shared)
  set_target_properties(wild-live-guardian-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-live-guardian-test wild-sdl wild-live wild-motion-packs)
  if(MSVC)
    target_compile_options(wild-live-guardian-test PRIVATE /utf-8)
  elseif(MINGW)
    target_link_options(wild-live-guardian-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-live-guardian-test COMMAND wild-live-guardian-test "${raid_snapshot}" "${WILD_MOTION_DIR}")
  set_tests_properties(wild-live-guardian-test PROPERTIES TIMEOUT 90)
  add_executable(wild-impact-save-test impact-save-resume-test.cpp "${raid_snapshot}")
  enable_native_animals(wild-impact-save-test)
  target_include_directories(wild-impact-save-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-impact-save-test PRIVATE wild-terrain SDL3::SDL3-shared)
  set_target_properties(wild-impact-save-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-impact-save-test wild-sdl wild-live wild-motion-packs)
  if(MSVC)
    target_compile_options(wild-impact-save-test PRIVATE /utf-8)
  elseif(MINGW)
    target_link_options(wild-impact-save-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-impact-save-test COMMAND wild-impact-save-test "${raid_snapshot}" "${WILD_MOTION_DIR}")
  set_tests_properties(wild-impact-save-test PROPERTIES TIMEOUT 90)
  add_executable(wild-raid-view-test wild-raid-view-test.cpp defense-sound.cpp water-sound.cpp
    world-ambient.cpp "${raid_snapshot}")
  enable_native_animals(wild-raid-view-test)
  enable_gameplay_music(wild-raid-view-test)
  if(WIN32)
    target_link_libraries(wild-raid-view-test PRIVATE wild-opusfile psapi)
  endif()
  target_compile_definitions(wild-raid-view-test PRIVATE WILD_RAID_VIEW_TEST=1 WILD_NATIVE_IMPACTS=1 WILD_VALIDATE_THREAD_CLOCK=1)
  add_executable(wild-impact-packs-test impact-packs-test.cpp)
  target_compile_features(wild-impact-packs-test PRIVATE cxx_std_17)
  add_dependencies(wild-impact-packs-test wild-runtime-ordinary-motion)
  if(MINGW)
    target_link_options(wild-impact-packs-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-impact-packs-test COMMAND wild-impact-packs-test "${WILD_RUNTIME_DIR}/motion-packs")
  foreach(mode reference native restore unreadable)
    add_test(NAME wild-raid-compare-${mode}-test COMMAND wild-raid-view-test "${raid_snapshot}")
    set_tests_properties(wild-raid-compare-${mode}-test PROPERTIES RESOURCE_LOCK wild-native-gpu TIMEOUT 180
      ENVIRONMENT "WG_RAID_IMPACT_COMPARE=1;WG_NATIVE_MOTION_DIR=;WG_NATIVE_IMPACTS=$<IF:$<STREQUAL:${mode},reference>,0,1>;WG_RAID_RESTORE=$<IF:$<STREQUAL:${mode},restore>,1,0>;WG_RAID_UNREADABLE=$<IF:$<STREQUAL:${mode},unreadable>,1,0>;SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=0;WG_NATIVE_THREAD_PAUSED=0")
  endforeach()
  target_include_directories(wild-raid-view-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-raid-view-test PRIVATE wild-viewers wild-terrain wild-profile
    wild-narration SDL3::SDL3-shared Threads::Threads)
  set_target_properties(wild-raid-view-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-raid-view-test wild-motion-packs wild-sdl wild-assets wild-runtime-ordinary-motion wild-live wild-library
    convert-world convert-villages convert-sky wild-tutorial-assets)
  if(MSVC)
    target_compile_options(wild-raid-view-test PRIVATE /utf-8 /bigobj)
  elseif(MINGW)
    target_link_options(wild-raid-view-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-raid-view-test COMMAND wild-raid-view-test "${raid_snapshot}")
  set_tests_properties(wild-raid-view-test PROPERTIES RESOURCE_LOCK wild-native-gpu TIMEOUT 90
    ENVIRONMENT "WG_NATIVE_MOTION_DIR=;SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=0;WG_NATIVE_THREAD_PAUSED=0")
  add_test(NAME wild-raid-impact-test COMMAND wild-raid-view-test "${raid_snapshot}")
  add_test(NAME wild-raid-impact-pending-test COMMAND wild-raid-view-test "${raid_snapshot}")
  add_test(NAME wild-raid-impact-missing-test COMMAND wild-raid-view-test "${raid_snapshot}")
  set_tests_properties(wild-raid-impact-missing-test PROPERTIES RESOURCE_LOCK wild-native-gpu TIMEOUT 180
    ENVIRONMENT "WG_RAID_IMPACT_TEST=1;WG_RAID_IMPACT_MISSING=1;WG_RAID_IMPACT_ASSETS=${WILD_MOTION_DIR}/missing;WG_NATIVE_MOTION_DIR=;SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=0;WG_NATIVE_THREAD_PAUSED=0")
  add_test(NAME wild-raid-impact-pair-test COMMAND wild-raid-view-test "${raid_snapshot}")
  set_tests_properties(wild-raid-impact-test wild-raid-impact-pending-test wild-raid-impact-pair-test PROPERTIES RESOURCE_LOCK wild-native-gpu TIMEOUT 180
    ENVIRONMENT "WG_RAID_IMPACT_TEST=1;WG_RAID_IMPACT_ASSETS=${WILD_MOTION_DIR};WG_NATIVE_MOTION_DIR=;SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=0;WG_NATIVE_THREAD_PAUSED=0")
  set_property(TEST wild-raid-impact-pair-test APPEND PROPERTY ENVIRONMENT "WG_RAID_IMPACT_PAIR=1")
  set_property(TEST wild-raid-impact-pending-test APPEND PROPERTY ENVIRONMENT "WG_IMPACT_DELAY=1")
  add_test(NAME wild-raid-music-test COMMAND wild-raid-view-test "${raid_snapshot}")
  set_tests_properties(wild-raid-music-test PROPERTIES RESOURCE_LOCK wild-native-gpu TIMEOUT 210
    ENVIRONMENT "WG_RAID_MUSIC_TEST=1;WG_NATIVE_MOTION_DIR=;SDL_AUDIO_DRIVER=dummy;WG_NATIVE_TUTORIAL=0;WG_NATIVE_THREAD_PAUSED=0")
  set(campaign_data "${CMAKE_CURRENT_BINARY_DIR}/campaign-reference.json")
  add_custom_command(OUTPUT "${campaign_data}"
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/tests/campaign-reference.cjs"
      "${WILD_ASSET_ROOT}" "${campaign_data}"
    DEPENDS animation/tests/campaign-reference.cjs
    DEPFILE "${campaign_data}.d"
    VERBATIM)
  target_sources(wild-animation-test PRIVATE "${campaign_data}")
  add_dependencies(wild-animation-test wild-motion-packs)
  add_test(NAME wild-campaign-reference-test COMMAND wild-animation-test --campaign
    "${campaign_data}" "${WILD_MOTION_DIR}")
  set(contact_data "${CMAKE_CURRENT_BINARY_DIR}/contact-reference.json")
  add_custom_command(OUTPUT "${contact_data}"
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/animation/tests/contact-reference.mjs" "${contact_data}"
    DEPENDS animation/tests/contact-reference.mjs actors/physics-contact-offset.mjs
    VERBATIM)
  target_sources(wild-animation-test PRIVATE "${contact_data}")
  add_test(NAME wild-contact-reference-test COMMAND wild-animation-test --contacts "${contact_data}")
  target_link_libraries(wild-exchange-test PRIVATE Threads::Threads)
  target_link_libraries(wild-palette-stream-test PRIVATE Threads::Threads)
endif()

# Derive the isolated campaign app after all runtime features are configured.
add_library(wild-atlas STATIC atlas-decode.cpp)
target_link_libraries(wild-atlas PRIVATE meshoptimizer)
target_link_libraries(wild-viewers PUBLIC wild-atlas)
if(BUILD_TESTING)
  foreach(reader IN ITEMS atmosphere garden magic-label world-controls hiring-instruction)
    if(TARGET wild-${reader}-test)
      target_link_libraries(wild-${reader}-test PRIVATE wild-atlas)
    endif()
  endforeach()
endif()
include(campaign-physics/campaign-stage.cmake)

# With the embedded host, the older executable is an explicit comparison
# target. A focused test of the embedded host must not stage the Node app.
if(WILD_V8_ROOT AND TARGET wild-campaign-app)
  set(_wild_legacy_targets wild-native)
  get_property(_wild_targets DIRECTORY PROPERTY BUILDSYSTEM_TARGETS)
  foreach(_target IN LISTS _wild_targets)
    get_target_property(_kind "${_target}" TYPE)
    get_target_property(_deps "${_target}" MANUALLY_ADDED_DEPENDENCIES)
    if(_kind STREQUAL "EXECUTABLE" AND _deps AND
       ("wild-live" IN_LIST _deps OR "wild-live-receipt-check" IN_LIST _deps))
      list(APPEND _wild_legacy_targets "${_target}")
    endif()
  endforeach()
  list(REMOVE_DUPLICATES _wild_legacy_targets)
  set_target_properties(${_wild_legacy_targets} PROPERTIES EXCLUDE_FROM_ALL TRUE)
  add_custom_target(wild-legacy-control DEPENDS ${_wild_legacy_targets})
  if(BUILD_TESTING)
    get_property(_wild_tests DIRECTORY PROPERTY TESTS)
    add_test(NAME wild-legacy-build-fixture COMMAND "${CMAKE_COMMAND}" --build "${CMAKE_BINARY_DIR}"
             --config $<CONFIG> --parallel 3 --target wild-legacy-control)
    set_tests_properties(wild-legacy-build-fixture PROPERTIES FIXTURES_SETUP wild_legacy_build TIMEOUT 900)
    # Most tests are named after the executable. Include additional entry
    # points and scripts which run a control or its private engine directly.
    foreach(_test IN LISTS _wild_tests)
      if(_test IN_LIST _wild_legacy_targets OR
         _test MATCHES "^wild-(native-smoke|raid-(compare|impact|motion|music)|world-reveal-render)" OR
         _test MATCHES "^wild-(advance-receipt|farm-cues|defense-cues|village-contacts|defense)-test$")
        set_property(TEST "${_test}" APPEND PROPERTY FIXTURES_REQUIRED wild_legacy_build)
      endif()
    endforeach()
  endif()
endif()
