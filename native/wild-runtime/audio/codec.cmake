# Static, local-file-only Ogg Opus decoder. No HTTP, TLS or playback backend.
include(FetchContent)
if(POLICY CMP0135)
  cmake_policy(SET CMP0135 NEW)
endif()
FetchContent_Declare(opus
  URL https://downloads.xiph.org/releases/opus/opus-1.6.1.tar.gz
  URL_HASH SHA256=6ffcb593207be92584df15b32466ed64bbec99109f007c82205f0194572411a1)
FetchContent_Declare(ogg
  URL https://downloads.xiph.org/releases/ogg/libogg-1.3.6.tar.gz
  URL_HASH SHA256=83e6704730683d004d20e21b8f7f55dcb3383cdf84c0daedf30bde175f774638)
FetchContent_Declare(opusfile
  URL https://downloads.xiph.org/releases/opus/opusfile-0.12.tar.gz
  URL_HASH SHA256=118d8601c12dd6a44f52423e68ca9083cc9f2bfe72da7a8c1acb22a80ae3550b
  SOURCE_SUBDIR offline-only)
function(wild_audio_libraries)
  set(BUILD_TESTING OFF)
  set(BUILD_SHARED_LIBS OFF)
  set(OPUS_BUILD_TESTING OFF)
  set(INSTALL_DOCS OFF)
  FetchContent_MakeAvailable(ogg opus opusfile)
  add_library(wild-opusfile STATIC audio/clip.cpp
    "${opusfile_SOURCE_DIR}/src/info.c" "${opusfile_SOURCE_DIR}/src/internal.c"
    "${opusfile_SOURCE_DIR}/src/opusfile.c" "${opusfile_SOURCE_DIR}/src/stream.c")
  target_compile_features(wild-opusfile PRIVATE cxx_std_17)
  target_include_directories(wild-opusfile PRIVATE "${opusfile_SOURCE_DIR}/include" "${opus_SOURCE_DIR}/include")
  target_link_libraries(wild-opusfile PRIVATE ogg opus)
  add_custom_target(wild-audio-licenses
    COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}/licenses"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${opus_SOURCE_DIR}/COPYING" "${WILD_RUNTIME_DIR}/licenses/opus.txt"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${ogg_SOURCE_DIR}/COPYING" "${WILD_RUNTIME_DIR}/licenses/ogg.txt"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${opusfile_SOURCE_DIR}/COPYING" "${WILD_RUNTIME_DIR}/licenses/opusfile.txt"
    VERBATIM)
  add_dependencies(wild-opusfile wild-audio-licenses)
endfunction()
wild_audio_libraries()
