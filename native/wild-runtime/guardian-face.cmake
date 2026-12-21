# Include after live.cmake, which defines convert-actors and WILD_RUNTIME_DIR.
option(WILD_GUARDIAN_FACE_BANK "Build optional guardian face bank" OFF)
if(WILD_GUARDIAN_FACE_BANK)
  set(_guardian_wga "${WILD_RUNTIME_DIR}/world/actors/guardian.wga")
  set(_guardian_wgf "${WILD_RUNTIME_DIR}/world/actors/guardian.wgf")
  file(GLOB _guardian_cues CONFIGURE_DEPENDS "${WILD_ASSET_ROOT}/public/content/guardian/lipsync/*.json")
  add_custom_command(OUTPUT "${_guardian_wgf}"
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-guardian-face.cjs" "${WILD_ASSET_ROOT}" "${_guardian_wga}" "${_guardian_wgf}"
    DEPENDS convert-actors "${_guardian_wga}" "${CMAKE_CURRENT_SOURCE_DIR}/convert-guardian-face.cjs"
      "${WILD_ASSET_ROOT}/public/content/guardian/guardian.glb"
      "${WILD_ASSET_ROOT}/public/content/guardian/voices.json" ${_guardian_cues}
    VERBATIM)
  add_custom_target(wild-guardian-face DEPENDS "${_guardian_wgf}")
  add_dependencies(wild-native wild-guardian-face)
  if(BUILD_TESTING)
    set(_face_ref "${CMAKE_CURRENT_BINARY_DIR}/guardian-face-reference.json")
    add_custom_command(OUTPUT "${_face_ref}"
      COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/face-reference.cjs" "${WILD_ASSET_ROOT}" "${_face_ref}"
      DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/face-reference.cjs" "${WILD_ASSET_ROOT}/src/ui/guardian-face.js" ${_guardian_cues} VERBATIM)
    add_custom_target(wild-guardian-face-reference DEPENDS "${_face_ref}")
    add_executable(wild-guardian-face-test guardian-face-test.cpp)
    target_compile_features(wild-guardian-face-test PRIVATE cxx_std_17)
    target_include_directories(wild-guardian-face-test PRIVATE "${WILD_JSON_DIR}")
    target_link_libraries(wild-guardian-face-test PRIVATE bcrypt)
    if(MINGW)
      target_link_options(wild-guardian-face-test PRIVATE -static-libgcc -static-libstdc++)
    elseif(MSVC)
      target_compile_options(wild-guardian-face-test PRIVATE /utf-8)
    endif()
    add_dependencies(wild-guardian-face-test wild-guardian-face wild-guardian-face-reference)
    add_test(NAME wild-guardian-face-test COMMAND wild-guardian-face-test "${_guardian_wga}" "${_guardian_wgf}" "${_face_ref}")
  endif()
endif()
