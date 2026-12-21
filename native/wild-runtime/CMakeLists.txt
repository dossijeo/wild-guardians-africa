cmake_minimum_required(VERSION 3.21)
project(WildNative LANGUAGES CXX)

if(NOT WIN32)
  message(FATAL_ERROR "Wild Native phase 1 requires Windows and Direct3D 12")
endif()

find_package(SDL3 3.4 CONFIG REQUIRED COMPONENTS SDL3-shared)
include(CTest)

add_executable(wild-native main.cpp landscape.h)
target_compile_features(wild-native PRIVATE cxx_std_17)
target_link_libraries(wild-native PRIVATE SDL3::SDL3-shared d3dcompiler)
if(MINGW)
  target_link_options(wild-native PRIVATE -static-libgcc -static-libstdc++)
endif()
add_custom_command(TARGET wild-native POST_BUILD
  COMMAND ${CMAKE_COMMAND} -E copy_if_different
    $<TARGET_FILE:SDL3::SDL3-shared> $<TARGET_FILE_DIR:wild-native>
  VERBATIM)
if(BUILD_TESTING)
  add_test(NAME wild-native-smoke COMMAND wild-native --smoke)
  set_tests_properties(wild-native-smoke PROPERTIES TIMEOUT 30)
endif()
