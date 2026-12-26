set(WILD_CAMPAIGN_WASM_DIR "" CACHE PATH "Directory containing campaign physics WASM")
if(WILD_CAMPAIGN_WASM_DIR)
  # This is a private build target. Rebuild the graph on request to pick
  # up changes to modules outside this source tree, without touching engine/.
  add_custom_target(wild-campaign-stage
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_LIST_DIR}/stage-build.cjs"
            "${WILD_ASSET_ROOT}" "${WILD_CAMPAIGN_WASM_DIR}" "${CMAKE_BINARY_DIR}" "${CMAKE_COMMAND}"
    VERBATIM)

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

if(BUILD_TESTING)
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
