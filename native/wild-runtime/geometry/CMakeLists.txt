cmake_minimum_required(VERSION 3.21)
project(WildVirtualGeometry LANGUAGES CXX)
include(CTest)
include(FetchContent)
if(POLICY CMP0135)
  cmake_policy(SET CMP0135 NEW)
endif()
set(MESHOPT_INSTALL OFF)
FetchContent_Declare(meshoptimizer
  URL https://codeload.github.com/zeux/meshoptimizer/tar.gz/refs/tags/v1.3
  URL_HASH SHA256=ca4f47d451201593904b9e3067fa54b65db94bc34ab5173864950862b748a145)
FetchContent_MakeAvailable(meshoptimizer)

add_library(wild-geometry STATIC hierarchy.cpp)
target_compile_features(wild-geometry PUBLIC cxx_std_17)
target_link_libraries(wild-geometry PRIVATE meshoptimizer)
target_include_directories(wild-geometry PRIVATE "${meshoptimizer_SOURCE_DIR}/demo")
target_include_directories(wild-geometry PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
if(TARGET wild-library)
  add_custom_command(TARGET wild-geometry POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E make_directory "${WILD_RUNTIME_DIR}/licenses"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${meshoptimizer_SOURCE_DIR}/LICENSE.md"
      "${WILD_RUNTIME_DIR}/licenses/meshoptimizer.txt" VERBATIM)
endif()

if(BUILD_TESTING)
  add_executable(wild-geometry-test hierarchy-test.cpp)
  target_link_libraries(wild-geometry-test PRIVATE wild-geometry)
  if(MINGW)
    target_link_options(wild-geometry-test PRIVATE -static)
  endif()
  add_test(NAME wild-geometry-test COMMAND wild-geometry-test)
endif()
