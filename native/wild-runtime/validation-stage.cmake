# Explicit, non-distributed SDL executable for testing the autonomous clock.
set(WILD_CLOCK_STAGE_DIR "" CACHE PATH "Fresh isolated SDL clock test directory (opt-in)")
if(WILD_CLOCK_STAGE_DIR)
  if(NOT WILD_LIVE_VALIDATION_SOURCE_ROOT)
    message(FATAL_ERROR "WILD_CLOCK_STAGE_DIR requires WILD_LIVE_VALIDATION_SOURCE_ROOT")
  endif()
  file(READ "${WILD_LIVE_VALIDATION_SOURCE_ROOT}/revision.txt" _validation_revision)
  string(STRIP "${_validation_revision}" _validation_revision)
  file(SHA256 "${WILD_LIVE_VALIDATION_SOURCE_ROOT}/src/world/wild-engine/spatial-savanna.wasm" _validation_wasm_hash)
  file(SHA256 "${WILD_ASSET_ROOT}/src/world/wild-engine/spatial-savanna.wasm" _asset_wasm_hash)
  if(NOT _asset_wasm_hash STREQUAL _validation_wasm_hash)
    message(FATAL_ERROR "Asset-root and validation WASM differ")
  endif()
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
    "${WILD_LIVE_VALIDATION_SOURCE_ROOT}/revision.txt"
    "${WILD_LIVE_VALIDATION_SOURCE_ROOT}/src/world/wild-engine/spatial-savanna.wasm"
    "${WILD_ASSET_ROOT}/src/world/wild-engine/spatial-savanna.wasm")
  # This must be configured in a dedicated build directory, not the source tree.
  if(CMAKE_BINARY_DIR STREQUAL CMAKE_SOURCE_DIR OR CMAKE_BINARY_DIR STREQUAL WILD_ASSET_ROOT)
    message(FATAL_ERROR "Clock validation requires a separate build directory")
  endif()
  get_target_property(_validation_sources wild-native SOURCES)
  # The instrumented renderer belongs only to the validation executable.
  add_executable(wild-sdl-clock-bin EXCLUDE_FROM_ALL ${_validation_sources} world-renderer.cpp)
  set_target_properties(wild-sdl-clock-bin PROPERTIES
    OUTPUT_NAME wild-clock-validation
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/clock-bin/$<CONFIG>")
  target_compile_features(wild-sdl-clock-bin PRIVATE cxx_std_17)
  target_include_directories(wild-sdl-clock-bin PRIVATE "$<TARGET_PROPERTY:wild-native,INCLUDE_DIRECTORIES>")
  target_compile_definitions(wild-sdl-clock-bin PRIVATE "$<TARGET_PROPERTY:wild-native,COMPILE_DEFINITIONS>"
    WILD_VALIDATE_THREAD_CLOCK=1 WILD_VALIDATION_PROFILE_ONLY=1)
  target_compile_options(wild-sdl-clock-bin PRIVATE "$<TARGET_PROPERTY:wild-native,COMPILE_OPTIONS>")
  target_link_options(wild-sdl-clock-bin PRIVATE "$<TARGET_PROPERTY:wild-native,LINK_OPTIONS>")
  target_link_libraries(wild-sdl-clock-bin PRIVATE "$<TARGET_PROPERTY:wild-native,LINK_LIBRARIES>"
    mfreadwrite mfplat mfuuid shlwapi ole32)
  # Reuse the normal target's resource dependencies without building its executable.
  get_target_property(_validation_dependencies wild-native MANUALLY_ADDED_DEPENDENCIES)
  if(_validation_dependencies)
    add_dependencies(wild-sdl-clock-bin ${_validation_dependencies})
  endif()
  add_dependencies(wild-sdl-clock-bin wild-live-validation)
  add_custom_target(wild-sdl-clock-stage
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/stage-clock-validation.cjs"
      "$<TARGET_FILE:wild-sdl-clock-bin>" "${WILD_RUNTIME_DIR}" "${validationHost}"
      "${WILD_CLOCK_STAGE_DIR}" "${WILD_LIVE_VALIDATION_SOURCE_ROOT}" "${_validation_revision}"
      "${CMAKE_CURRENT_BINARY_DIR}/gameplay-music"
    DEPENDS wild-sdl-clock-bin wild-live-validation wild-gameplay-music
    VERBATIM)
endif()
