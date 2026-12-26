set(WILD_CAMPAIGN_WASM_DIR "" CACHE PATH "Directory containing campaign physics WASM")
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
              "${WILD_SHELL_CAMPAIGN_DIR}" "${CMAKE_COMMAND}" "${WILD_SHELL_TOOLS}"
      DEPENDS wild-motion-packs VERBATIM)
  endif()
  # Reuse the complete native application and the same art, but never inherit
  # the legacy campaign or the local playback of a second physics simulation.
  get_target_property(app_sources wild-native SOURCES)
  get_target_property(app_defines wild-native COMPILE_DEFINITIONS)
  get_target_property(app_deps wild-native MANUALLY_ADDED_DEPENDENCIES)
  list(REMOVE_ITEM app_defines WILD_NATIVE_IMPACTS=1)
  list(REMOVE_ITEM app_deps wild-live wild-live-receipt-check)
  add_executable(wild-campaign-app EXCLUDE_FROM_ALL ${app_sources})
  set_target_properties(wild-campaign-app PROPERTIES
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/campaign-bin/$<CONFIG>")
  target_compile_features(wild-campaign-app PRIVATE cxx_std_17)
  target_include_directories(wild-campaign-app PRIVATE "$<TARGET_PROPERTY:wild-native,INCLUDE_DIRECTORIES>")
  target_compile_definitions(wild-campaign-app PRIVATE ${app_defines} WILD_CAMPAIGN_FRAMES=1 WILD_SESSION_THREAD_CLOCK=1)
  target_compile_options(wild-campaign-app PRIVATE "$<TARGET_PROPERTY:wild-native,COMPILE_OPTIONS>")
  target_link_options(wild-campaign-app PRIVATE "$<TARGET_PROPERTY:wild-native,LINK_OPTIONS>")
  target_link_libraries(wild-campaign-app PRIVATE "$<TARGET_PROPERTY:wild-native,LINK_LIBRARIES>")
  add_dependencies(wild-campaign-app ${app_deps} wild-campaign-stage)
  set(WILD_CAMPAIGN_APP_DIR "" CACHE PATH "Fresh private output directory for the full SDL campaign")
  if(WILD_CAMPAIGN_APP_DIR)
    add_custom_target(wild-campaign-package
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-app.cjs"
              "$<TARGET_FILE:wild-campaign-app>" "${WILD_RUNTIME_DIR}" "${CMAKE_BINARY_DIR}/campaign-stage"
              "${WILD_NODE_RUNTIME}" "${WILD_NODE_LICENSE}" "${WILD_CAMPAIGN_APP_DIR}"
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
  foreach(name IN ITEMS campaign-core world-camera ui-pipeline native-solver hud-header world-scene)
    set_target_properties(wild-${name}-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
    if(MINGW)
      target_link_options(wild-${name}-test PRIVATE -static-libgcc -static-libstdc++)
    endif()
  endforeach()
  add_test(NAME wild-campaign-core-test COMMAND wild-campaign-core-test "${WILD_MOTION_DIR}")
  add_test(NAME wild-native-solver-test COMMAND wild-native-solver-test "${WILD_MOTION_DIR}")
  add_test(NAME wild-world-scene-test COMMAND wild-world-scene-test)
  add_test(NAME wild-hud-header-test COMMAND wild-hud-header-test)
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
