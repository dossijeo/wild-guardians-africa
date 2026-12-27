# Keep the delivered H.264 stream intact. The same source supplies the SDL mixer.
set(opening_movie "${CMAKE_CURRENT_SOURCE_DIR}/opening/Wild_Guardians_Africa_Opening_v3.mp4")
set(opening_dir "${WILD_RUNTIME_DIR}/opening")
add_custom_command(OUTPUT "${opening_dir}/intro.mp4" "${opening_dir}/intro.opus"
  COMMAND ${CMAKE_COMMAND} -E make_directory "${opening_dir}"
  COMMAND "${WILD_FFMPEG}" -v error -nostdin -y -i "${opening_movie}" -map 0:a:0 -vn
          -map_metadata -1 -c:a libopus -vbr on -b:a 96k -fflags +bitexact -ac 2 -ar 48000 "${opening_dir}/intro.next.opus"
  COMMAND "${WILD_FFMPEG}" -v error -nostdin -y -i "${opening_movie}" -map 0:v:0 -an
          -c:v copy "${opening_dir}/intro.next.mp4"
  COMMAND ${CMAKE_COMMAND} -E rename "${opening_dir}/intro.next.opus" "${opening_dir}/intro.opus"
  COMMAND ${CMAKE_COMMAND} -E rename "${opening_dir}/intro.next.mp4" "${opening_dir}/intro.mp4"
  DEPENDS "${opening_movie}" "${WILD_FFMPEG}" VERBATIM)
add_custom_target(wild-opening-assets DEPENDS "${opening_dir}/intro.mp4" "${opening_dir}/intro.opus")
add_dependencies(wild-native wild-opening-assets)
target_sources(wild-native PRIVATE opening-decoder.cpp)
target_link_libraries(wild-native PRIVATE ole32 mfuuid)
if(BUILD_TESTING)
  foreach(mode IN ITEMS opening opening-skip)
    add_test(NAME wild-native-smoke-${mode} COMMAND wild-native --smoke-${mode})
    set_tests_properties(wild-native-smoke-${mode} PROPERTIES
      TIMEOUT 90 RESOURCE_LOCK wild-native-gpu ENVIRONMENT "SDL_AUDIO_DRIVER=dummy")
  endforeach()
endif()
