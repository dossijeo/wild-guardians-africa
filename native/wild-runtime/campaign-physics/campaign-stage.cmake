set(WILD_CAMPAIGN_WASM_DIR "" CACHE PATH "Directory containing campaign physics WASM")
set(WILD_CAMPAIGN_APP_DIR "" CACHE PATH "Fresh private directory for the native C++ SDL campaign")
set(WILD_V8_COMPARISON_DIR "" CACHE PATH "Fresh private output for an explicit V8 comparison only")
set(WILD_NODE_COMPARISON_DIR "" CACHE PATH "Fresh private output for an explicit Node comparison only")
set(WILD_V8_ROOT "" CACHE PATH "Private validation only: extracted MiniRacer 0.14.1 wheel for Windows x64")
if(WILD_V8_COMPARISON_DIR AND NOT WILD_V8_ROOT)
  message(FATAL_ERROR "WILD_V8_COMPARISON_DIR requires WILD_V8_ROOT.")
endif()
if(WILD_NODE_COMPARISON_DIR AND WILD_V8_ROOT)
  message(FATAL_ERROR "WILD_NODE_COMPARISON_DIR requires a separate build without WILD_V8_ROOT.")
endif()
if((WILD_NODE_COMPARISON_DIR OR WILD_V8_ROOT) AND NOT WILD_CAMPAIGN_WASM_DIR)
  message(FATAL_ERROR "Campaign comparisons require WILD_CAMPAIGN_WASM_DIR.")
endif()
function(wild_campaign_executable target directory authority)
  # Reuse the complete native application and the same art, but never inherit
  # the legacy campaign or the local playback of a second physics simulation.
  get_target_property(app_sources wild-native SOURCES)
  get_target_property(app_defines wild-native COMPILE_DEFINITIONS)
  get_target_property(app_deps wild-native MANUALLY_ADDED_DEPENDENCIES)
  list(REMOVE_ITEM app_defines WILD_NATIVE_IMPACTS=1)
  list(REMOVE_ITEM app_deps wild-live wild-live-receipt-check)
  add_executable(${target} EXCLUDE_FROM_ALL ${app_sources})
  set_target_properties(${target} PROPERTIES
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/${directory}/$<CONFIG>")
  target_compile_features(${target} PRIVATE cxx_std_17)
  target_include_directories(${target} PRIVATE "$<TARGET_PROPERTY:wild-native,INCLUDE_DIRECTORIES>")
  target_compile_definitions(${target} PRIVATE ${app_defines} WILD_CAMPAIGN_FRAMES=1 WILD_SESSION_THREAD_CLOCK=1)
  target_compile_options(${target} PRIVATE "$<TARGET_PROPERTY:wild-native,COMPILE_OPTIONS>")
  target_link_options(${target} PRIVATE "$<TARGET_PROPERTY:wild-native,LINK_OPTIONS>")
  get_target_property(app_libs wild-native LINK_LIBRARIES)
  if(app_deps)
    add_dependencies(${target} ${app_deps})
  endif()
  if(authority STREQUAL "native")
    # Compile the slot reader for this authority only. It also resolves random sites.
    list(REMOVE_ITEM app_libs wild-profile)
    target_sources(${target} PRIVATE profile.cpp "${TEMPLATES}" "${sites}")
    target_include_directories(${target} PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
    target_compile_definitions(${target} PRIVATE WILD_CPP_HOST=1)
    target_link_libraries(${target} PRIVATE wild-campaign-rules ole32)
  endif()
  target_link_libraries(${target} PRIVATE ${app_libs})
endfunction()

wild_campaign_executable(wild-campaign-cpp campaign-cpp native)
option(WILD_WINDOWS_BETA "Use the SDL preference directory for the standalone Windows campaign" OFF)
if(WILD_WINDOWS_BETA)
  target_compile_definitions(wild-campaign-cpp PRIVATE WILD_WINDOWS_BETA=1)
  if(WIN32)
    enable_language(RC)
    set_property(TARGET wild-campaign-cpp PROPERTY WIN32_EXECUTABLE TRUE)
    if(MSVC)
      target_link_options(wild-campaign-cpp PRIVATE /ENTRY:mainCRTStartup)
    endif()
    set(icon_dir "${CMAKE_CURRENT_LIST_DIR}/../windows")
    set_source_files_properties("${icon_dir}/guardians.rc" PROPERTIES
      INCLUDE_DIRECTORIES "${icon_dir}" OBJECT_DEPENDS "${icon_dir}/guardians.ico")
    target_sources(wild-campaign-cpp PRIVATE "${icon_dir}/guardians.rc")
  endif()
endif()

# The shipping path never depends on a staged comparison engine, even when
# the same build tree has an opt-in validation host.
set(native_stage "${CMAKE_CURRENT_LIST_DIR}/stage-native.cjs")
add_custom_target(wild-campaign-preflight
  COMMAND "${NODE_EXECUTABLE}" "${native_stage}" "$<TARGET_FILE:wild-campaign-cpp>"
          "${WILD_RUNTIME_DIR}" --preflight
  DEPENDS wild-campaign-cpp VERBATIM)
if(WILD_CAMPAIGN_APP_DIR)
  add_custom_target(wild-campaign-package
    COMMAND "${NODE_EXECUTABLE}" "${native_stage}" "$<TARGET_FILE:wild-campaign-cpp>"
            "${WILD_RUNTIME_DIR}" "${WILD_CAMPAIGN_APP_DIR}"
    DEPENDS wild-campaign-cpp VERBATIM)
endif()

if(WILD_CAMPAIGN_WASM_DIR)
  # This is a private build target. Rebuild the graph on request to pick
  # up changes to modules outside this source tree, without touching engine/.
  add_custom_target(wild-campaign-stage
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-build.cjs"
            "${WILD_ASSET_ROOT}" "${WILD_CAMPAIGN_WASM_DIR}" "${CMAKE_BINARY_DIR}" "${CMAKE_COMMAND}"
    VERBATIM)

  set(WILD_WEB_CAMPAIGN_DIR "" CACHE PATH "Fresh output directory for the standalone browser worker")
  if(WILD_WEB_CAMPAIGN_DIR)
    add_custom_target(wild-web-campaign
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-web.cjs"
              "${WILD_ASSET_ROOT}" "${WILD_CAMPAIGN_WASM_DIR}/worker" "${WILD_MOTION_DIR}"
              "${WILD_WEB_CAMPAIGN_DIR}" "${CMAKE_COMMAND}"
      DEPENDS wild-motion-packs VERBATIM)
  endif()

  set(WILD_SHELL_CAMPAIGN_DIR "" CACHE PATH "Fresh output directory for the standalone V8 control")
  set(WILD_SHELL_TOOLS "" CACHE PATH "External installation of campaign-physics/shell test dependencies")
  if(WILD_SHELL_CAMPAIGN_DIR)
    if(NOT IS_DIRECTORY "${WILD_SHELL_TOOLS}/node_modules/@noble/hashes")
      message(FATAL_ERROR "Install shell test dependencies in WILD_SHELL_TOOLS")
    endif()
    add_custom_target(wild-shell-campaign
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-web.cjs"
              "${WILD_ASSET_ROOT}" "${WILD_CAMPAIGN_WASM_DIR}/shell" "${WILD_MOTION_DIR}"
              "${WILD_SHELL_CAMPAIGN_DIR}" "${CMAKE_COMMAND}" "${WILD_SHELL_TOOLS}" --reuse-identical
      DEPENDS wild-motion-packs VERBATIM)
  endif()
  wild_campaign_executable(wild-campaign-app campaign-bin external)
  if(WILD_V8_ROOT)
    if(NOT MINGW OR NOT TARGET wild-shell-campaign)
      message(FATAL_ERROR "The V8 validation host needs LLVM MinGW and the shell staging paths")
    endif()
    set(v8lib "${WILD_V8_ROOT}/mini_racer-0.14.1.data/purelib/py_mini_racer")
    file(SHA256 "${v8lib}/mini_racer.dll" v8sha)
    file(SHA256 "${v8lib}/icudtl.dat" icusha)
    if(NOT v8sha STREQUAL "9a63534671beffc351e025b8a53b4cfd95c172841b1b8b1cc99b40c9dc706b37" OR
       NOT icusha STREQUAL "1cf67874b5a87a8363a86fb3f81e3cbbed54d389062dab8fb52308d5cf8c8612")
      message(FATAL_ERROR "Unexpected MiniRacer runtime")
    endif()
    add_library(wild-v8-session STATIC EXCLUDE_FROM_ALL campaign-physics/shell/v8-session.cpp)
    target_compile_features(wild-v8-session PUBLIC cxx_std_17)
    target_link_libraries(wild-v8-session PRIVATE "${v8lib}/mini_racer.dll" ole32)
    target_link_libraries(wild-campaign-app PRIVATE wild-v8-session)
    set_target_properties(wild-campaign-app PROPERTIES EXCLUDE_FROM_ALL FALSE)
    # Standalone protocol oracle, never shipped with the application.
    add_executable(wild-v8 EXCLUDE_FROM_ALL campaign-physics/shell/v8-runner.cpp)
    target_link_libraries(wild-v8 PRIVATE wild-v8-session)
    if(BUILD_TESTING)
      # Same layout and transport as the embedded app, without duplicating
      # unrelated graphics, music or movies in the test directory.
      set(control_root "${CMAKE_BINARY_DIR}/campaign-controls/$<CONFIG>")
      set(shell_root "${WILD_SHELL_CAMPAIGN_DIR}")
      add_custom_target(wild-v8-control-assets
        COMMAND "${CMAKE_COMMAND}" -E make_directory "${control_root}/engine/content"
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different
                "$<TARGET_FILE:SDL3::SDL3-shared>" "${v8lib}/mini_racer.dll" "${control_root}/"
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different
                "${shell_root}/wild-rules.js" "${shell_root}/wild-embedded.js" "${shell_root}/icudtl.dat"
                "${shell_root}/wild-campaign-physics.js" "${shell_root}/wild-campaign-physics.wasm"
                "${shell_root}/spatial-savanna.wasm" "${shell_root}/spatial-simd.wasm" "${control_root}/engine/"
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different
                "${shell_root}/content/destruction.json" "${shell_root}/content/worker-center-templates.json"
                "${control_root}/engine/content/"
        COMMAND "${CMAKE_COMMAND}" -E copy_directory "${shell_root}/motion-packs" "${control_root}/motion-packs"
        COMMAND "${CMAKE_COMMAND}" -E copy_directory "${WILD_RUNTIME_DIR}/defense" "${control_root}/defense"
        DEPENDS wild-shell-campaign convert-defense VERBATIM)
      foreach(control IN LISTS embedded_controls)
        set_target_properties(${control} PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${control_root}")
        target_compile_definitions(${control} PRIVATE WILD_V8_HOST=1 WILD_CAMPAIGN_FRAMES=1 WILD_SESSION_THREAD_CLOCK=1)
        target_include_directories(${control} PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}")
        target_link_libraries(${control} PRIVATE wild-v8-session)
        target_link_options(${control} PRIVATE -static)
        add_dependencies(${control} wild-v8-control-assets)
      endforeach()
      enable_native_animals(wild-live-control-test)
      add_executable(wild-v8-session-test EXCLUDE_FROM_ALL campaign-physics/shell/v8-session-test.cpp)
      target_link_libraries(wild-v8-session-test PRIVATE wild-v8-session)
      target_link_options(wild-v8-session-test PRIVATE -municode -static)
      add_custom_command(TARGET wild-v8-session-test POST_BUILD
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different "${v8lib}/mini_racer.dll" "$<TARGET_FILE_DIR:wild-v8-session-test>")
      add_test(NAME wild-v8-session-test COMMAND wild-v8-session-test "${WILD_SHELL_CAMPAIGN_DIR}")
      add_dependencies(wild-v8-session-test wild-shell-campaign)
      add_executable(wild-v8-shift-test EXCLUDE_FROM_ALL campaign/v8-shift-test.cpp "${WILD_HIRING_DATA}" "${sites}")
      target_include_directories(wild-v8-shift-test PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/generated")
      target_link_libraries(wild-v8-shift-test PRIVATE wild-v8-session wild-profile wild-campaign-rules)
      target_link_options(wild-v8-shift-test PRIVATE -static)
      add_dependencies(wild-v8-shift-test wild-shell-campaign wild-native-session-test)
      add_test(NAME wild-v8-shift-test COMMAND wild-v8-shift-test "${WILD_SHELL_CAMPAIGN_DIR}")
      add_executable(wild-v8-campaign-test EXCLUDE_FROM_ALL campaign-physics/shell/v8-campaign-test.cpp "${raid_snapshot}")
      target_include_directories(wild-v8-campaign-test PRIVATE "${WILD_JSON_DIR}")
      target_link_libraries(wild-v8-campaign-test PRIVATE wild-v8-session wild-profile psapi Threads::Threads)
      target_link_options(wild-v8-campaign-test PRIVATE -municode -static)
      add_dependencies(wild-v8-campaign-test wild-v8-session-test wild-v8-shift-test)
      add_test(NAME wild-v8-campaign-test COMMAND wild-v8-campaign-test "${WILD_SHELL_CAMPAIGN_DIR}" "${raid_snapshot}")
      add_test(NAME wild-v8-threaded-test COMMAND wild-v8-campaign-test "${WILD_SHELL_CAMPAIGN_DIR}" "${raid_snapshot}" --threaded)
      add_test(NAME wild-v8-profile-test COMMAND wild-v8-campaign-test "${WILD_SHELL_CAMPAIGN_DIR}" --profile)
      if(CMAKE_GENERATOR STREQUAL "Ninja")
        add_test(NAME wild-v8-graph-test COMMAND "${CMAKE_COMMAND}"
                 "-DNINJA=${CMAKE_MAKE_PROGRAM}" "-DBUILD_DIR=${CMAKE_BINARY_DIR}"
                 -P "${CMAKE_CURRENT_SOURCE_DIR}/campaign-physics/check-host-graph.cmake")
      endif()
      set_tests_properties(wild-v8-campaign-test wild-v8-threaded-test wild-v8-profile-test PROPERTIES TIMEOUT 120)
      add_executable(wild-v8-repeat-test EXCLUDE_FROM_ALL campaign-physics/shell/v8-repeat-test.cpp "${raid_snapshot}")
      target_include_directories(wild-v8-repeat-test PRIVATE "${WILD_JSON_DIR}")
      target_link_libraries(wild-v8-repeat-test PRIVATE wild-v8-session psapi Threads::Threads)
      target_link_options(wild-v8-repeat-test PRIVATE -municode -static)
      add_dependencies(wild-v8-repeat-test wild-v8-session-test)
      add_test(NAME wild-v8-repeat-test COMMAND wild-v8-repeat-test "${WILD_SHELL_CAMPAIGN_DIR}" "${raid_snapshot}" 8)
      set_tests_properties(wild-v8-repeat-test PROPERTIES TIMEOUT 180)
      add_custom_command(TARGET wild-shell-campaign POST_BUILD
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different "${v8lib}/icudtl.dat" "${WILD_SHELL_CAMPAIGN_DIR}")
    endif()
    target_link_options(wild-v8 PRIVATE -municode -static)
    target_compile_definitions(wild-campaign-app PRIVATE WILD_V8_HOST=1)
    add_dependencies(wild-campaign-app wild-shell-campaign)
    set(campaign_host "${WILD_SHELL_CAMPAIGN_DIR}" "${v8lib}/mini_racer.dll" "${WILD_V8_ROOT}" --embedded)
  else()
    add_dependencies(wild-campaign-app wild-campaign-stage)
    if(WILD_NODE_COMPARISON_DIR)
      add_custom_target(wild-campaign-node-comparison
        COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-app.cjs"
                "$<TARGET_FILE:wild-campaign-app>" "${WILD_RUNTIME_DIR}" "${CMAKE_BINARY_DIR}/campaign-stage"
                "${WILD_NODE_RUNTIME}" "${WILD_NODE_LICENSE}" --node-comparison "${WILD_NODE_COMPARISON_DIR}"
        DEPENDS wild-campaign-app VERBATIM)
    endif()
  endif()
  if(WILD_V8_ROOT)
    add_custom_target(wild-v8-preflight
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-app.cjs"
              "$<TARGET_FILE:wild-campaign-app>" "${WILD_RUNTIME_DIR}" ${campaign_host} --preflight
      DEPENDS wild-campaign-app VERBATIM)
  endif()
  if(WILD_V8_COMPARISON_DIR AND WILD_V8_ROOT)
    add_custom_target(wild-campaign-v8-comparison
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-app.cjs"
              "$<TARGET_FILE:wild-campaign-app>" "${WILD_RUNTIME_DIR}" ${campaign_host} "${WILD_V8_COMPARISON_DIR}"
      DEPENDS wild-campaign-app
      VERBATIM)
  endif()
endif()

add_library(wild-campaign-core STATIC EXCLUDE_FROM_ALL campaign-impact-module.cpp campaign-physics/camera-module.cpp)
target_compile_features(wild-campaign-core PUBLIC cxx_std_17)
target_link_libraries(wild-campaign-core PRIVATE wild-animation wild-physics)
target_include_directories(wild-campaign-core PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}"
  animation physics campaign-physics)
add_dependencies(wild-campaign-core wild-motion-packs)

if(BUILD_TESTING)
  add_executable(wild-campaign-core-test campaign-physics/campaign-core-test.cpp)
  target_include_directories(wild-campaign-core-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-campaign-core-test PRIVATE wild-campaign-core)
  add_executable(wild-native-solver-test campaign-physics/native-solver-test.cpp)
  target_include_directories(wild-native-solver-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-native-solver-test PRIVATE wild-campaign-core)
  add_executable(wild-solver-replay EXCLUDE_FROM_ALL campaign-physics/solver-replay.cpp)
  target_include_directories(wild-solver-replay PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-solver-replay PRIVATE wild-campaign-core)
  set_target_properties(wild-solver-replay PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  if(MINGW)
    target_link_options(wild-solver-replay PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_executable(wild-world-scene-test world-scene-test.cpp)
  target_compile_features(wild-world-scene-test PRIVATE cxx_std_17)
  add_executable(wild-hud-header-test hud-header-test.cpp)
  target_compile_features(wild-hud-header-test PRIVATE cxx_std_17)
  add_executable(wild-ui-pipeline-test ui-pipeline-test.cpp)
  target_compile_features(wild-ui-pipeline-test PRIVATE cxx_std_17)
  target_link_libraries(wild-ui-pipeline-test PRIVATE SDL3::SDL3-shared)
  add_dependencies(wild-ui-pipeline-test wild-sdl)
  add_executable(wild-world-camera-test world-camera-test.cpp)
  target_compile_features(wild-world-camera-test PRIVATE cxx_std_17)
  target_link_libraries(wild-world-camera-test PRIVATE SDL3::SDL3-shared)
  add_dependencies(wild-world-camera-test wild-sdl)
  add_executable(wild-prop-pack-test webgpu/prop-pack-test.cpp)
  target_compile_features(wild-prop-pack-test PRIVATE cxx_std_17)
  add_dependencies(wild-prop-pack-test convert-world)
  target_sources(wild-prop-pack-test PRIVATE "${WILD_RUNTIME_DIR}/wild-labs.wgl")
  add_test(NAME wild-prop-pack-test COMMAND wild-prop-pack-test "${WILD_RUNTIME_DIR}/world")
  add_executable(wild-local-transport-test campaign-physics/local-transport-test.cpp)
  target_include_directories(wild-local-transport-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-local-transport-test PRIVATE Threads::Threads)
  add_executable(wild-host-assets-test campaign-physics/host-assets-test.cpp)
  add_executable(wild-water-bed-test water-bed-test.cpp)
  add_executable(wild-placement-test world-placement-test.cpp)
  target_include_directories(wild-placement-test PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/generated")
  target_compile_definitions(wild-placement-test PRIVATE JSON_NOEXCEPTION)
  if(NOT MSVC)
    target_compile_options(wild-placement-test PRIVATE -fno-exceptions)
  endif()
  foreach(name IN ITEMS host-assets water-bed placement local-transport)
    target_compile_features(wild-${name}-test PRIVATE cxx_std_17)
    add_test(NAME wild-${name}-test COMMAND wild-${name}-test)
  endforeach()
  foreach(name IN ITEMS prop-pack host-assets water-bed placement local-transport campaign-core world-camera ui-pipeline native-solver hud-header world-scene)
    set_target_properties(wild-${name}-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    if(MINGW)
      target_link_options(wild-${name}-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
  endforeach()
  add_test(NAME wild-campaign-core-test COMMAND wild-campaign-core-test "${WILD_MOTION_DIR}")
  add_test(NAME wild-native-solver-test COMMAND wild-native-solver-test "${WILD_MOTION_DIR}")
  add_test(NAME wild-world-scene-test COMMAND wild-world-scene-test)
  add_test(NAME wild-hud-header-test COMMAND wild-hud-header-test)
  add_test(NAME wild-audit-host-sources-test COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/../tools/audit-host-sources-test.cjs")
  add_test(NAME wild-package-host-test COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/package-host-test.cjs" "${CMAKE_COMMAND}")
  add_test(NAME wild-audit-embedded-test COMMAND "${NODE_EXECUTABLE}" --test "${CMAKE_CURRENT_LIST_DIR}/audit-embedded-test.cjs")
  add_test(NAME wild-text-codec-test COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/text-codec-test.mjs")
  add_test(NAME wild-record-solver-test COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/record-test.mjs")
  add_test(NAME wild-wasm-solver-test COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/solver-test.mjs")
  add_test(NAME wild-world-camera-test COMMAND wild-world-camera-test)
  add_test(NAME wild-ui-pipeline-test COMMAND wild-ui-pipeline-test)
  foreach(name IN ITEMS campaign-exits animal-draw wgp-animal queue-limits)
    add_executable(wild-${name}-test ${name}-test.cpp)
    enable_native_animals(wild-${name}-test)
    target_compile_features(wild-${name}-test PRIVATE cxx_std_17)
    target_compile_definitions(wild-${name}-test PRIVATE WILD_CAMPAIGN_FRAMES=1)
    target_include_directories(wild-${name}-test PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_SOURCE_DIR}/motion" "${CMAKE_CURRENT_SOURCE_DIR}")
    target_link_libraries(wild-${name}-test PRIVATE SDL3::SDL3-shared Threads::Threads)
    set_target_properties(wild-${name}-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    add_dependencies(wild-${name}-test wild-motion-packs wild-sdl)
    if(MINGW)
      target_link_options(wild-${name}-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
    add_test(NAME wild-${name}-test COMMAND wild-${name}-test "${WILD_RUNTIME_DIR}/motion-packs")
  endforeach()
endif()
