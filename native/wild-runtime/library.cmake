# Header-only JSON with pinned bytes, also supports prepopulating for offline builds.
set(WILD_JSON_DIR "${CMAKE_CURRENT_BINARY_DIR}/vendor" CACHE PATH "JSON headers and license")
file(MAKE_DIRECTORY "${WILD_JSON_DIR}")
function(wild_json_file file url sha)
  if(NOT EXISTS "${WILD_JSON_DIR}/${file}")
    file(DOWNLOAD "https://raw.githubusercontent.com/nlohmann/json/v3.12.0/${url}"
      "${WILD_JSON_DIR}/${file}" TLS_VERIFY ON EXPECTED_HASH SHA256=${sha})
  endif()
  file(SHA256 "${WILD_JSON_DIR}/${file}" actual)
  if(NOT actual STREQUAL sha)
    message(FATAL_ERROR "Unexpected hash for ${file}")
  endif()
endfunction()
wild_json_file(json.hpp single_include/nlohmann/json.hpp aaf127c04cb31c406e5b04a63f1ae89369fccde6d8fa7cdda1ed4f32dfc5de63)
wild_json_file(json-license.txt LICENSE.MIT 46a65cffd1ea955132d95a8dd921640714a8d6b537d2e4e482d31145ae95b603)

include(campaign/data.cmake)
add_library(wild-profile STATIC profile.cpp "${TEMPLATES}")
target_include_directories(wild-profile PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/generated")
target_compile_features(wild-profile PUBLIC cxx_std_17)
target_link_libraries(wild-profile PUBLIC ole32)
target_link_libraries(wild-native PRIVATE wild-profile uuid comdlg32)
add_library(wild-viewers STATIC labs.cpp media.cpp ui-renderer.cpp)
include(lab-rules.cmake)
wild_lab_rules(wild-viewers)
target_compile_features(wild-viewers PUBLIC cxx_std_17)
target_include_directories(wild-viewers PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/generated")
target_link_libraries(wild-viewers PUBLIC SDL3::SDL3-shared wild-dxbc uuid ole32)
if(MSVC)
  target_compile_options(wild-viewers PRIVATE /utf-8)
endif()
target_link_libraries(wild-native PRIVATE wild-viewers)
if(BUILD_TESTING)
  add_executable(wild-library-test library-test.cpp)
  set_target_properties(wild-library-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  target_link_libraries(wild-library-test PRIVATE wild-viewers)
  if(MSVC)
    target_compile_options(wild-library-test PRIVATE /utf-8)
  endif()
  if(MINGW)
    target_link_options(wild-library-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-library-test COMMAND wild-library-test)
  set_tests_properties(wild-library-test PROPERTIES RESOURCE_LOCK wild-native-gpu TIMEOUT 120 ENVIRONMENT "SDL_AUDIO_DRIVER=dummy")
endif()

# Runtime data is generated directly beside the executable for single-config
# Ninja as well as multi-config builds. Timeline is written last by the encoder.
set(PUBLIC_DIR "${WILD_ASSET_ROOT}/public")
file(GLOB_RECURSE CINEMA CONFIGURE_DEPENDS "${PUBLIC_DIR}/cinematics/*")
find_program(WILD_FFMPEG NAMES ffmpeg HINTS ENV WG_FFMPEG)
if(DEFINED ENV{WG_FFMPEG})
  set(WILD_FFMPEG "$ENV{WG_FFMPEG}")
endif()
if(NOT EXISTS "${WILD_FFMPEG}")
  message(FATAL_ERROR "Set WG_FFMPEG to an ffmpeg executable for offline conversion")
endif()
add_custom_command(OUTPUT "${WILD_RUNTIME_DIR}/media/timeline.wgm"
  COMMAND ${CMAKE_COMMAND} -E env "WG_FFMPEG=${WILD_FFMPEG}" "${NODE_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/convert-media.cjs" "${WILD_ASSET_ROOT}" "${WILD_RUNTIME_DIR}/media"
  DEPENDS convert-media.cjs audio/opus.cjs audio/encode.cjs "${PUBLIC_DIR}/content/menu.json" "${PUBLIC_DIR}/content/sfx.json"
    ${CINEMA} "${WILD_FFMPEG}" VERBATIM)
file(READ "${PUBLIC_DIR}/content/crop-bridges.json" crop_catalogue)
string(JSON crop_bridges GET "${crop_catalogue}" bakedAsset)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${PUBLIC_DIR}/content/crop-bridges.json")
add_custom_command(OUTPUT "${WILD_RUNTIME_DIR}/wild-labs.wgl"
  COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-labs.cjs" "${WILD_ASSET_ROOT}" "${WILD_RUNTIME_DIR}/wild-labs.wgl"
  DEPENDS convert-labs.cjs crop-bridges.cjs shaders/world.hlsl "${PUBLIC_DIR}${crop_bridges}"
    "${PUBLIC_DIR}/content/crop-bridges.json" "${WILD_ASSET_ROOT}/content/balance/balance_confirmado.json"
    "${WILD_ASSET_ROOT}/content/manifests/gate-leaf-calibration.json" "${PUBLIC_DIR}/content/destruction.json" "${PUBLIC_DIR}/content/models.json"
    "${PUBLIC_DIR}/library/walls/bastion-assets.json" "${PUBLIC_DIR}/menu/art/sanctuary-valley-v1.png" VERBATIM)
add_custom_target(wild-library
  COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}/licenses"
  COMMAND ${CMAKE_COMMAND} -E copy_if_different "${PUBLIC_DIR}/licenses/ga.txt"
    "${PUBLIC_DIR}/licenses/banga.txt" "${PUBLIC_DIR}/licenses/bangaAuthors.txt"
    "${WILD_JSON_DIR}/json-license.txt" "${WILD_RUNTIME_DIR}/licenses"
  DEPENDS "${WILD_RUNTIME_DIR}/media/timeline.wgm" "${WILD_RUNTIME_DIR}/wild-labs.wgl" VERBATIM)
add_dependencies(wild-native wild-library)
if(BUILD_TESTING)
  add_dependencies(wild-library-test wild-library wild-sdl wild-assets)
endif()

if(BUILD_TESTING)
  add_executable(wild-profile-test profile-test.cpp)
  target_include_directories(wild-profile-test PRIVATE "${WILD_JSON_DIR}")
  target_link_libraries(wild-profile-test PRIVATE wild-profile)
  if(MSVC)
    target_compile_options(wild-profile-test PRIVATE /utf-8)
  endif()
  if(MINGW)
    target_link_options(wild-profile-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-profile-test COMMAND wild-profile-test)
endif()

target_include_directories(wild-native PRIVATE "${WILD_JSON_DIR}")
if(BUILD_TESTING)
  add_executable(wild-media-input-test media-input-test.cpp)
  target_compile_features(wild-media-input-test PRIVATE cxx_std_17)
  target_link_libraries(wild-media-input-test PRIVATE SDL3::SDL3-shared)
  set_target_properties(wild-media-input-test PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${WILD_RUNTIME_DIR}")
  add_dependencies(wild-media-input-test wild-sdl)
  if(MINGW)
    target_link_options(wild-media-input-test PRIVATE -static-libgcc -static-libstdc++)
  endif()
  add_test(NAME wild-media-input-test COMMAND wild-media-input-test)
endif()
