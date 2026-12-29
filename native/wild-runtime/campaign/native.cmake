# Portable authority. Only the V8 oracle test needs an embedded JS library.
add_library(wild-campaign-rules STATIC EXCLUDE_FROM_ALL
    "${CMAKE_CURRENT_LIST_DIR}/native-session.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/placement.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/initial-site.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/work-routes.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/raid-entry.cpp")
target_compile_features(wild-campaign-rules PUBLIC cxx_std_17)
include("${CMAKE_CURRENT_LIST_DIR}/balance.cmake")
include("${CMAKE_CURRENT_LIST_DIR}/expansion.cmake")
include("${CMAKE_CURRENT_LIST_DIR}/encounter.cmake")
target_link_libraries(wild-campaign-rules PUBLIC wild-spatial Threads::Threads)
target_include_directories(wild-campaign-rules PRIVATE "${WILD_JSON_DIR}")
if(WILD_ENGINE_DATA)
  target_include_directories(wild-campaign-rules PRIVATE "${WILD_ENGINE_DATA}")
else()
  target_include_directories(wild-campaign-rules PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
  target_sources(wild-campaign-rules PRIVATE "${WILD_HIRING_DATA}")
endif()

# Standalone cross builds also request this driver explicitly with prebuilt data.
if(EMSCRIPTEN OR (NOT BUILD_TESTING AND NOT WILD_ENGINE_DATA))
  return()
endif()

# Opt-in WGP1 client for long campaign tests. Never linked into the game.
add_executable(wild-virtual-player EXCLUDE_FROM_ALL campaign/qa/virtual-player.cpp)
target_include_directories(wild-virtual-player PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_SOURCE_DIR}")
target_link_libraries(wild-virtual-player PRIVATE wild-campaign-rules)
if(WILD_ENGINE_DATA)
  target_include_directories(wild-virtual-player PRIVATE "${WILD_ENGINE_DATA}")
else()
  target_include_directories(wild-virtual-player PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
  target_sources(wild-virtual-player PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated/world-sites.h")
endif()
if(MINGW)
  target_link_options(wild-virtual-player PRIVATE -static)
endif()

add_executable(wild-native-session-test EXCLUDE_FROM_ALL campaign/native-session-test.cpp)
target_include_directories(wild-native-session-test PRIVATE "${WILD_JSON_DIR}")
target_link_libraries(wild-native-session-test PRIVATE wild-campaign-rules)
if(WILD_ENGINE_DATA)
  target_include_directories(wild-native-session-test PRIVATE "${WILD_ENGINE_DATA}")
else()
  target_include_directories(wild-native-session-test PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
  target_sources(wild-native-session-test PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated/world-sites.h" "${CMAKE_CURRENT_BINARY_DIR}/generated/campaign-templates.h")
  add_test(NAME wild-native-session-test COMMAND wild-native-session-test)
endif()
if(MINGW)
  target_link_options(wild-native-session-test PRIVATE -static)
endif()

if(NOT WILD_ENGINE_DATA)
  add_executable(wild-raid-plan-test EXCLUDE_FROM_ALL campaign/raid-test.cpp "${WILD_HIRING_DATA}")
  target_compile_features(wild-raid-plan-test PRIVATE cxx_std_17)
  target_include_directories(wild-raid-plan-test PRIVATE "${WILD_JSON_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/generated")
  if(MINGW)
    target_link_options(wild-raid-plan-test PRIVATE -static)
  endif()
  add_dependencies(wild-native-session-test wild-raid-plan-test)
  add_test(NAME wild-raid-plan-test COMMAND "${NODE_EXECUTABLE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/campaign/raid-test.mjs" "${WILD_ASSET_ROOT}" "$<TARGET_FILE:wild-raid-plan-test>")
endif()
