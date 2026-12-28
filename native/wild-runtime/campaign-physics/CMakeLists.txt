cmake_minimum_required(VERSION 3.20)
project(wild-campaign-physics LANGUAGES CXX)
if(NOT EMSCRIPTEN)
  message(FATAL_ERROR "Configure with the Emscripten toolchain")
endif()
foreach(dir WILD_JSON_DIR WILD_GENERATED_DIR)
  if(NOT IS_ABSOLUTE "${${dir}}" OR NOT IS_DIRECTORY "${${dir}}")
    message(FATAL_ERROR "${dir} must be an absolute existing directory")
  endif()
endforeach()
if(NOT EXISTS "${WILD_JSON_DIR}/json.hpp")
  message(FATAL_ERROR "WILD_JSON_DIR must contain json.hpp")
endif()
foreach(header actions-data.h impact-data.h ragdoll-data.h walk-data.h)
  if(NOT EXISTS "${WILD_GENERATED_DIR}/${header}")
    message(FATAL_ERROR "Build the native motion headers first. Missing ${header}")
  endif()
endforeach()
include("${CMAKE_CURRENT_LIST_DIR}/../motion-libraries.cmake")
target_compile_options(wild-physics PRIVATE -fexceptions)
target_compile_options(wild-animation PRIVATE -fexceptions)
function(campaign_driver target environment)
  add_executable(${target} "${CMAKE_CURRENT_LIST_DIR}/../campaign-impact-module.cpp" camera-module.cpp)
  target_compile_features(${target} PRIVATE cxx_std_17)
  target_include_directories(${target} PRIVATE "${CMAKE_CURRENT_LIST_DIR}/../animation" "${CMAKE_CURRENT_LIST_DIR}/../physics" "${WILD_JSON_DIR}" "${WILD_GENERATED_DIR}")
  target_compile_options(${target} PRIVATE -fexceptions)
  target_link_libraries(${target} PRIVATE wild-animation wild-physics)
  set(es6 1)
  if(environment STREQUAL "shell")
    set(es6 0)
  endif()
  target_link_options(${target} PRIVATE --no-entry -fexceptions
    "-sMODULARIZE=1" "-sEXPORT_ES6=${es6}" "-sEXPORT_NAME=createPhysics" "-sENVIRONMENT=${environment}"
    "-sALLOW_MEMORY_GROWTH=1" "-sFORCE_FILESYSTEM=1" "-sEXPORTED_RUNTIME_METHODS=FS,HEAPU8")
  set_target_properties(${target} PROPERTIES OUTPUT_NAME "wild-campaign-physics" SUFFIX ".mjs")
endfunction()
# The rules validation host loads this factory as a plain script.
campaign_driver(wild-campaign-shell "shell")
set_target_properties(wild-campaign-shell PROPERTIES EXCLUDE_FROM_ALL TRUE
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/shell" SUFFIX ".js")
campaign_driver(wild-campaign-physics "node,web,worker")
campaign_driver(wild-campaign-worker "worker")
set_target_properties(wild-campaign-worker PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/worker")

# The worker selects this companion before its first download. Keep the
# generic module for browsers and desktop processors without SIMD support.
set(spatial "${CMAKE_CURRENT_LIST_DIR}/../../../src/world/wild-engine")
set(exports "${CMAKE_CURRENT_BINARY_DIR}/spatial-exports.json")
find_program(WILD_NODE node REQUIRED)
add_custom_command(OUTPUT "${exports}"
  COMMAND "${WILD_NODE}" "${CMAKE_CURRENT_LIST_DIR}/spatial-exports.cjs"
          "${spatial}/spatial-savanna.wasm" "${exports}"
  DEPENDS spatial-exports.cjs "${spatial}/spatial-savanna.wasm" VERBATIM)
set(spatial_sources
  "${spatial}/spatial-savanna.cpp" "${spatial}/lazy-sectors.cpp"
  "${spatial}/spatial-route-planner.cpp" "${spatial}/spatial-action-planner.cpp"
  "${spatial}/spatial-intent-state.cpp" "${spatial}/spatial-dynamic-bodies.cpp")
add_executable(wild-spatial-simd "${exports}" ${spatial_sources})
target_compile_features(wild-spatial-simd PRIVATE cxx_std_17)
target_compile_options(wild-spatial-simd PRIVATE -msimd128 -ffp-contract=off)
target_link_options(wild-spatial-simd PRIVATE --no-entry -msimd128
  -sSTANDALONE_WASM=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=16777216
  "-sEXPORTED_FUNCTIONS=@${exports}")
set_target_properties(wild-spatial-simd PROPERTIES OUTPUT_NAME "spatial-simd" SUFFIX ".wasm"
  LINK_DEPENDS "${exports}" RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/worker")
add_dependencies(wild-campaign-worker wild-spatial-simd)
add_dependencies(wild-campaign-shell wild-spatial-simd)

add_executable(wild-route-simd-test EXCLUDE_FROM_ALL route-simd-test.cpp)
target_compile_features(wild-route-simd-test PRIVATE cxx_std_17)
target_compile_options(wild-route-simd-test PRIVATE -msimd128 -ffp-contract=off -fno-math-errno)
target_link_options(wild-route-simd-test PRIVATE --no-entry -msimd128
  -sSTANDALONE_WASM=1 -sEXPORTED_FUNCTIONS=_check_routes)
set_target_properties(wild-route-simd-test PROPERTIES SUFFIX ".wasm")
add_custom_target(check-route-simd
  COMMAND "${WILD_NODE}" "${CMAKE_CURRENT_LIST_DIR}/route-simd-test.cjs"
          "$<TARGET_FILE:wild-route-simd-test>"
  DEPENDS wild-route-simd-test VERBATIM)

# Separate from the JS rules worker until the browser's full campaign is verified.
option(WILD_CPP_WORKER "Build the portable rules worker with the desktop data" OFF)
if(WILD_CPP_WORKER)
  set(WILD_ENGINE_DATA "${WILD_GENERATED_DIR}/generated")
  foreach(file campaign-templates.h hiring-data.inc world-center-geometry.h crop-rules.inc)
    if(NOT EXISTS "${WILD_ENGINE_DATA}/${file}")
      message(FATAL_ERROR "Build wild-engine-data and wild-spatial first: missing ${file}")
    endif()
  endforeach()
  find_package(Threads REQUIRED)
  add_library(wild-spatial STATIC EXCLUDE_FROM_ALL ${spatial_sources} ../world-terrain-state.cpp)
  include("../campaign/native.cmake")
  add_executable(wild-native-worker EXCLUDE_FROM_ALL native-worker.cpp ../world-terrain.cpp)
  target_link_libraries(wild-native-worker PRIVATE wild-campaign-rules)
  foreach(target wild-spatial wild-campaign-rules wild-native-worker)
    target_compile_features(${target} PRIVATE cxx_std_17)
    target_include_directories(${target} PRIVATE "${WILD_JSON_DIR}" "${WILD_ENGINE_DATA}")
    target_compile_options(${target} PRIVATE -fexceptions -msimd128 -ffp-contract=off)
  endforeach()
  target_link_options(wild-native-worker PRIVATE --no-entry -fexceptions -msimd128
    -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker -sALLOW_MEMORY_GROWTH=1
    -sSTACK_SIZE=4194304 -sINITIAL_MEMORY=67108864 -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString)
  set_target_properties(wild-native-worker PROPERTIES SUFFIX ".mjs"
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/native-worker")
  add_custom_command(TARGET wild-native-worker POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${CMAKE_CURRENT_LIST_DIR}/native-worker.mjs"
            "$<TARGET_FILE_DIR:wild-native-worker>/campaign-worker.mjs" VERBATIM)
  set_property(TARGET wild-native-worker APPEND PROPERTY LINK_DEPENDS "${CMAKE_CURRENT_LIST_DIR}/native-worker.mjs")
endif()
